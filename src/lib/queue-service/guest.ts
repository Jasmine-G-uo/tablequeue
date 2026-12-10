import "server-only";
import { DatabaseError } from "pg";
import { withTransaction, type Database, type Queryable } from "@/lib/db/pool";
import {
  activeQueue,
  canJoin,
  partiesAhead,
  transition,
  validatePartySize,
  type QueueEntry,
  type QueueStatus,
} from "@/lib/queue/queue";
import { compareAndSetStatus, loadQueue, QUEUE_ENTRY_COLUMNS } from "./entries";
import type { ServiceResult } from "./errors";
import { RESTAURANT_ID } from "./restaurant";

export interface JoinInput {
  /** Always the session's user id, never a value from the request (plan §2.3). */
  guestId: string;
  partySize: unknown;
  now: Date;
  serviceDay: string;
}

/** What the guest's status page shows: their own entry only, never anyone else's. */
export interface GuestStatus {
  entry: QueueEntry | null;
  /** Waiting entries ahead (PRD §4.3); null unless the entry is waiting. */
  partiesAhead: number | null;
}

/** The partial unique index that allows one waiting/called entry per guest and day (plan §2.3). */
const ONE_ACTIVE_PER_GUEST = "queue_entries_one_active_per_guest";

/** The guest's own entries of one service day, any status. */
async function ownEntries(db: Queryable, guestId: string, serviceDay: string) {
  const { rows } = await db.query<QueueEntry>(
    `SELECT ${QUEUE_ENTRY_COLUMNS}
       FROM queue_entries
      WHERE restaurant_id = $1 AND guest_id = $2 AND service_day = $3`,
    [RESTAURANT_ID, guestId, serviceDay],
  );
  return rows;
}

/**
 * Adds the guest to today's queue as `waiting` (PRD US-02). The number comes from the day's
 * counter row (plan §2.3, AD-4): the upsert's row lock serializes joins of the same day, the
 * first one included.
 */
export async function joinQueue(
  db: Database,
  input: JoinInput,
): Promise<ServiceResult<QueueEntry>> {
  const partySize = validatePartySize(input.partySize);
  if (!partySize.ok) return partySize;
  try {
    return await withTransaction(db, async (tx): Promise<ServiceResult<QueueEntry>> => {
      // Fast path: the domain rule on the guest's own entries of the day (PRD §4.1).
      const allowed = canJoin(
        await ownEntries(tx, input.guestId, input.serviceDay),
        input.guestId,
        input.serviceDay,
      );
      if (!allowed.ok) return allowed;

      const counter = await tx.query<{ last_number: number }>(
        `INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES ($1, $2, 1)
         ON CONFLICT (restaurant_id, service_day)
         DO UPDATE SET last_number = queue_counters.last_number + 1
         RETURNING last_number`,
        [RESTAURANT_ID, input.serviceDay],
      );
      const inserted = await tx.query<QueueEntry>(
        `INSERT INTO queue_entries
           (restaurant_id, guest_id, party_size, service_day, number, status, joined_at,
            status_changed_at)
         VALUES ($1, $2, $3, $4, $5, 'waiting', $6, $6)
         RETURNING ${QUEUE_ENTRY_COLUMNS}`,
        [
          RESTAURANT_ID,
          input.guestId,
          partySize.value,
          input.serviceDay,
          counter.rows[0].last_number,
          input.now,
        ],
      );
      return { ok: true, value: inserted.rows[0] };
    });
  } catch (error) {
    // A same-guest request that passed the fast path at the same moment won the race. Caught
    // outside the transaction, which is aborted by now (any query in it would fail with 25P02);
    // the rollback also undid this request's counter increment. Any other error is a real bug.
    if (
      !(error instanceof DatabaseError) ||
      error.code !== "23505" ||
      error.constraint !== ONE_ACTIVE_PER_GUEST
    ) {
      throw error;
    }
    const winner = canJoin(
      await ownEntries(db, input.guestId, input.serviceDay),
      input.guestId,
      input.serviceDay,
    );
    if (!winner.ok) return winner;
    // The winning entry already left the active states (e.g. cancelled) before we looked.
    return { ok: false, error: { code: "conflict" } };
  }
}

/**
 * The guest's own entry today and the parties ahead of it (PRD US-03): the active entry, else the
 * highest-numbered one, so the page can show a final entry's outcome. Parties ahead come from the
 * whole day's list, the same one staff see, so the two views cannot disagree (AD-1); only the
 * guest's own entry leaves this function.
 */
export async function guestStatus(
  db: Queryable,
  input: { guestId: string; serviceDay: string },
): Promise<GuestStatus> {
  const day = await loadQueue(db, RESTAURANT_ID, input.serviceDay);
  const entry =
    activeQueue(day, input.serviceDay).find((e) => e.guestId === input.guestId) ??
    day.findLast((e) => e.guestId === input.guestId); // loadQueue orders by number
  if (!entry) return { entry: null, partiesAhead: null };
  return { entry, partiesAhead: partiesAhead(day, entry.id, input.serviceDay) };
}

export interface CancelInput {
  /** Always the session's user id, never a value from the request (plan §2.3). */
  guestId: string;
  /** From the form: only selects among the guest's own entries. */
  entryId: unknown;
  /** From the form: the status the guest was shown (optimistic-concurrency token). */
  expectedStatus?: unknown;
  now: Date;
  serviceDay: string;
}

const STATUSES: ReadonlySet<unknown> = new Set<QueueStatus>([
  "waiting",
  "called",
  "seated",
  "skipped",
  "cancelled",
]);

function isStatus(value: unknown): value is QueueStatus {
  return STATUSES.has(value);
}

/** Any UUID in its canonical text form; anything else must not reach a `uuid` column (22P02). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The guest leaves the waitlist (PRD US-04): the entry becomes `cancelled`. */
export async function cancelEntry(
  db: Queryable,
  input: CancelInput,
): Promise<ServiceResult<QueueEntry>> {
  if (typeof input.entryId !== "string" || !UUID.test(input.entryId)) {
    return { ok: false, error: { code: "not_found" } };
  }
  // Only the session guest's own rows in this restaurant are looked at: another guest's id finds
  // nothing (plan §2.3, AD-2).
  const { rows } = await db.query<QueueEntry>(
    `SELECT ${QUEUE_ENTRY_COLUMNS}
       FROM queue_entries
      WHERE id = $1 AND guest_id = $2 AND restaurant_id = $3`,
    [input.entryId, input.guestId, RESTAURANT_ID],
  );
  const entry = rows[0];
  if (!entry) return { ok: false, error: { code: "not_found" } };
  // The status the guest was shown. If it changed since, another request won (PRD §4.2), in
  // whichever order the two arrived. Not a status at all counts as not sent. It can only turn a
  // would-be success into conflict; the rules below still decide everything else.
  const shown = isStatus(input.expectedStatus) ? input.expectedStatus : undefined;
  if (shown !== undefined && shown !== entry.status) {
    return { ok: false, error: { code: "conflict" } };
  }
  // The domain rules: role, ownership (not_found), then expiry and the status table.
  const allowed = transition(
    entry,
    "cancelled",
    { role: "guest", userId: input.guestId },
    input.now,
    input.serviceDay,
  );
  if (!allowed.ok) return allowed;
  return compareAndSetStatus(db, {
    id: entry.id,
    from: entry.status,
    to: "cancelled",
    now: input.now,
  });
}
