import type { QueueEntry } from "@/lib/queue/queue";

/**
 * What the staff screen shows of a queue entry. Only these fields reach the browser, so a guest's
 * account id and the restaurant id stay on the server (security-reviewer on PR #41).
 */
export type StaffEntry = Pick<QueueEntry, "id" | "number" | "partySize" | "status" | "joinedAt">;

export function toStaffEntry({ id, number, partySize, status, joinedAt }: QueueEntry): StaffEntry {
  return { id, number, partySize, status, joinedAt };
}
