"use server";

import { refresh } from "next/cache";
import { auth } from "@/auth";
import { requireStaff, type GuardResult } from "@/lib/auth/guards";
import { getPool } from "@/lib/db/pool";
import type { QueueEntry } from "@/lib/queue/queue";
import type { ServiceResult } from "@/lib/queue-service/errors";
import { toHttpError, type HttpError } from "@/lib/queue-service/http";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { callNextEntry, markEntry } from "@/lib/queue-service/staff";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";
import { type StaffEntry, toStaffEntry } from "./staff-entry";

/** The latest staff action's result for the view: the changed entry, or the refusal. */
export type StaffActionState = { entry: StaffEntry } | HttpError | undefined;

/** Who acts and when: the session's staff member, now, and today's service day. */
interface StaffRequest {
  staffId: string;
  now: Date;
  serviceDay: string;
}

/** 401 for no session, 403 for a guest (PRD §6.2); nothing else runs. */
function denied(guard: Extract<GuardResult, { ok: false }>): HttpError {
  return { status: guard.status, body: { code: guard.code } };
}

/**
 * The steps every staff action shares, in this order: the guard, the time zone, the service call,
 * then a refresh. Keeping them in one place keeps the guard in front of everything else.
 */
async function asStaff(
  run: (request: StaffRequest) => Promise<ServiceResult<QueueEntry>>,
): Promise<StaffActionState> {
  // Role and session on the server, before anything else runs (PRD §6.2, AD-7).
  const guard = await requireStaff(() => auth());
  if (!guard.ok) return denied(guard);
  // Before any query, so a missing setting stops the request instead of using the server's zone.
  const timeZone = restaurantTimeZone();
  const now = new Date();
  const result = await run({
    staffId: guard.user.id,
    now,
    serviceDay: serviceDayFor(now, timeZone),
  });
  // After every service call, so the list shows the queue as it is now, also after a refusal.
  refresh();
  return result.ok ? { entry: toStaffEntry(result.value) } : toHttpError(result.error);
}

export async function callNextAction(
  /* eslint-disable @typescript-eslint/no-unused-vars -- useActionState passes both; Call next
     needs neither: the entry is chosen on the server, never by the client. */
  _prev: StaffActionState,
  _formData: FormData,
  /* eslint-enable @typescript-eslint/no-unused-vars */
): Promise<StaffActionState> {
  return asStaff((request) => callNextEntry(getPool(), request));
}

// Seat and skip each fix their own target status: it is never read from the form.

export async function seatAction(
  _prev: StaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  return asStaff((request) =>
    markEntry(getPool(), { ...request, entryId: formData.get("entryId"), to: "seated" }),
  );
}

export async function skipAction(
  _prev: StaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  return asStaff((request) =>
    markEntry(getPool(), { ...request, entryId: formData.get("entryId"), to: "skipped" }),
  );
}
