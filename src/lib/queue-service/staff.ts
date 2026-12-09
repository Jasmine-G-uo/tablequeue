import "server-only";
import type { Queryable } from "@/lib/db/pool";
import { activeQueue, type QueueEntry } from "@/lib/queue/queue";
import { loadQueue } from "./entries";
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
