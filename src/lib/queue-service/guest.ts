import "server-only";
import { withTransaction, type Database } from "@/lib/db/pool";
import { canJoin, validatePartySize, type QueueEntry } from "@/lib/queue/queue";
import { QUEUE_ENTRY_COLUMNS } from "./entries";
import type { ServiceResult } from "./errors";
import { RESTAURANT_ID } from "./restaurant";

export interface JoinInput {
  /** Always the session's user id, never a value from the request (plan §2.3). */
  guestId: string;
  partySize: unknown;
  now: Date;
  serviceDay: string;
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
  return withTransaction(db, async (tx): Promise<ServiceResult<QueueEntry>> => {
    // Fast path: the domain rule on the guest's own entries of the day (PRD §4.1).
    const own = await tx.query<QueueEntry>(
      `SELECT ${QUEUE_ENTRY_COLUMNS}
         FROM queue_entries
        WHERE restaurant_id = $1 AND guest_id = $2 AND service_day = $3`,
      [RESTAURANT_ID, input.guestId, input.serviceDay],
    );
    const allowed = canJoin(own.rows, input.guestId, input.serviceDay);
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
}
