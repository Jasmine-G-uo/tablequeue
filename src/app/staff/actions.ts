"use server";

import { refresh } from "next/cache";
import { auth } from "@/auth";
import { getPool } from "@/lib/db/pool";
import type { QueueEntry } from "@/lib/queue/queue";
import { toHttpError, type HttpError } from "@/lib/queue-service/http";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { callNextEntry, markEntry } from "@/lib/queue-service/staff";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";

/** The latest staff action's result for the view: the changed entry, or the refusal. */
export type StaffActionState = { entry: QueueEntry } | HttpError | undefined;

export async function callNextAction(
  /* eslint-disable @typescript-eslint/no-unused-vars -- useActionState passes both; Call next
     needs neither: the entry is chosen on the server, never by the client. */
  _prev: StaffActionState,
  _formData: FormData,
  /* eslint-enable @typescript-eslint/no-unused-vars */
): Promise<StaffActionState> {
  const session = await auth();
  const timeZone = restaurantTimeZone();
  const now = new Date();
  const result = await callNextEntry(getPool(), {
    staffId: session?.user?.id ?? "",
    now,
    serviceDay: serviceDayFor(now, timeZone),
  });
  // After every service call, so the list shows the queue as it is now, also after a refusal.
  refresh();
  return result.ok ? { entry: result.value } : toHttpError(result.error);
}

export async function seatAction(
  _prev: StaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  return mark("seated", formData);
}

export async function skipAction(
  _prev: StaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  return mark("skipped", formData);
}

/** Seat or skip the form's entry. The target status is fixed by the action, never by the form. */
async function mark(to: "seated" | "skipped", formData: FormData): Promise<StaffActionState> {
  const session = await auth();
  const timeZone = restaurantTimeZone();
  const now = new Date();
  const result = await markEntry(getPool(), {
    staffId: session?.user?.id ?? "",
    entryId: formData.get("entryId"),
    to,
    now,
    serviceDay: serviceDayFor(now, timeZone),
  });
  refresh();
  return result.ok ? { entry: result.value } : toHttpError(result.error);
}
