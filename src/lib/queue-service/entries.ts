import "server-only";
import type { Queryable } from "@/lib/db/pool";
import type { QueueEntry, QueueStatus } from "@/lib/queue/queue";
import type { ServiceResult } from "./errors";

/**
 * Select list that makes a `queue_entries` row `QueueEntry`-shaped: camelCase aliases and the
 * service day as an ISO string (pg would otherwise return a `date` as a local-midnight `Date`).
 * A constant fragment, never built from input. Bare column names: single-table queries only.
 */
export const QUEUE_ENTRY_COLUMNS = `id,
  restaurant_id AS "restaurantId",
  guest_id AS "guestId",
  party_size AS "partySize",
  to_char(service_day, 'YYYY-MM-DD') AS "serviceDay",
  number,
  status,
  joined_at AS "joinedAt",
  status_changed_at AS "statusChangedAt"`;

/**
 * Changes an entry's status only if it still has `from` (plan §2.3, AD-4). Zero rows, because
 * another request changed it first (or the id does not exist), returns `conflict`. Callers check
 * the rules with the domain `transition` first. Takes a `Queryable`, so it can run in a transaction.
 */
export async function compareAndSetStatus(
  db: Queryable,
  change: { id: string; from: QueueStatus; to: QueueStatus; now: Date },
): Promise<ServiceResult<QueueEntry>> {
  const { rows } = await db.query<QueueEntry>(
    `UPDATE queue_entries
        SET status = $3, status_changed_at = $4
      WHERE id = $1 AND status = $2
      RETURNING ${QUEUE_ENTRY_COLUMNS}`,
    [change.id, change.from, change.to, change.now],
  );
  const entry = rows[0];
  if (!entry) return { ok: false, error: { code: "conflict" } };
  return { ok: true, value: entry };
}

/**
 * Every entry (any status) of one restaurant and service day, ordered by number (AD-3). All
 * statuses, because `nextQueueNumber` counts the whole day and the guest page shows outcomes.
 */
export async function loadQueue(
  db: Queryable,
  restaurantId: string,
  serviceDay: string,
): Promise<QueueEntry[]> {
  const { rows } = await db.query<QueueEntry>(
    `SELECT ${QUEUE_ENTRY_COLUMNS}
       FROM queue_entries
      WHERE restaurant_id = $1 AND service_day = $2
      ORDER BY number`,
    [restaurantId, serviceDay],
  );
  return rows;
}
