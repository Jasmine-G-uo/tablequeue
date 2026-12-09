import "server-only";
import type { Database, Queryable } from "@/lib/db/pool";
import { activeQueue, callNext, type QueueEntry } from "@/lib/queue/queue";
import { compareAndSetStatus, loadQueue } from "./entries";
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
 * when nobody is waiting. The domain `callNext` picks the entry and checks the role and the
 * transition; the compare-and-set applies it only if the entry is still waiting.
 */
export async function callNextEntry(
  db: Database,
  { staffId, now, serviceDay }: { staffId: string; now: Date; serviceDay: string },
): Promise<ServiceResult<QueueEntry>> {
  const entries = await loadQueue(db, RESTAURANT_ID, serviceDay);
  const next = callNext(entries, { role: "staff", userId: staffId }, now, serviceDay);
  if (!next.ok) return next;
  return compareAndSetStatus(db, { id: next.value.id, from: "waiting", to: "called", now });
}
