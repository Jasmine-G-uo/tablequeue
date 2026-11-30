import type { QueueEntry } from "@/lib/queue/queue";
import type { ServiceError } from "./errors";

type ErrorCode = ServiceError["code"];
type HttpStatus = 400 | 401 | 403 | 404 | 409;

export interface HttpError {
  status: HttpStatus;
  body: { code: ErrorCode; fields?: Record<string, string>; entry?: QueueEntry };
}

/**
 * One status per code (PRD §6.2). `already_in_queue` and `queue_empty` are not in §6.2; both are
 * 409 because the request is valid but conflicts with the queue's current state (plan §2.3).
 * A `Record`, so a new code fails typecheck until it is mapped here.
 */
const STATUS: Record<ErrorCode, HttpStatus> = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid_transition: 409,
  conflict: 409,
  already_in_queue: 409,
  queue_empty: 409,
  invalid_party_size: 400,
};

/** Validation codes and the request field each one belongs to (400 with field codes). */
const VALIDATION_FIELDS: Partial<Record<ErrorCode, string>> = {
  invalid_party_size: "partySize",
};

export function toHttpError(error: ServiceError): HttpError {
  const body: HttpError["body"] = { code: error.code };
  const field = VALIDATION_FIELDS[error.code];
  if (field) body.fields = { [field]: error.code };
  // The caller's own active entry, found through the session, so it reveals no one else's.
  if (error.code === "already_in_queue") body.entry = error.entry;
  return { status: STATUS[error.code], body };
}
