import type { QueueError } from "@/lib/queue/queue";

/** Domain errors plus the two that only the service layer can produce (issue #9). */
export type ServiceError = QueueError | { code: "conflict" } | { code: "unauthenticated" };

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: ServiceError };
