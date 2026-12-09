import "server-only";
import { withTransaction, type Database, type Queryable } from "@/lib/db/pool";
import { activeQueue, callNext, type QueueEntry } from "@/lib/queue/queue";
import { compareAndSetStatus, loadQueue, QUEUE_ENTRY_COLUMNS } from "./entries";
import type { ServiceResult } from "./errors";
import { RESTAURANT_ID } from "./restaurant";

/**
 * The staff list (PRD US-05): today's waiting and called entries in queue-number order. The same
 * domain `activeQueue` feeds the guest's parties-ahead count, so the two views cannot disagree.
 */
export async function staffQueue(
  db: Queryable,
  { serviceDay }: { serviceDay: string },
): Promise<QueueEntry[]> {
  return activeQueue(await loadQueue(db, RESTAURANT_ID, serviceDay), serviceDay);
}

/**
 * "Call next" (PRD US-05): today's lowest-numbered waiting entry becomes called, or `queue_empty`
 * when nobody is waiting. One transaction locks that row with `FOR UPDATE SKIP LOCKED` (plan §2.3,
 * AD-4): a second press at the same moment skips the locked row and takes the next waiting one, or
 * finds none, so two presses never call the same entry and neither waits for the other. The domain
 * `callNext` checks the role and the transition; the compare-and-set applies it under the lock.
 */
export async function callNextEntry(
  db: Database,
  { staffId, now, serviceDay }: { staffId: string; now: Date; serviceDay: string },
): Promise<ServiceResult<QueueEntry>> {
  return withTransaction(db, async (tx): Promise<ServiceResult<QueueEntry>> => {
    const { rows } = await tx.query<QueueEntry>(
      `SELECT ${QUEUE_ENTRY_COLUMNS}
         FROM queue_entries
        WHERE restaurant_id = $1 AND service_day = $2 AND status = 'waiting'
        ORDER BY number
        LIMIT 1
          FOR UPDATE SKIP LOCKED`,
      [RESTAURANT_ID, serviceDay],
    );
    const next = callNext(rows, { role: "staff", userId: staffId }, now, serviceDay);
    if (!next.ok) return next;
    // Cannot lose while this transaction holds the row; a `conflict` would pass through unchanged.
    return compareAndSetStatus(tx, { id: next.value.id, from: "waiting", to: "called", now });
  });
}
