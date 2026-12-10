"use server";

import { refresh } from "next/cache";
import { auth } from "@/auth";
import { requireGuest, type GuardResult } from "@/lib/auth/guards";
import { getPool } from "@/lib/db/pool";
import { cancelEntry, joinQueue } from "@/lib/queue-service/guest";
import { toHttpError, type HttpError } from "@/lib/queue-service/http";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";
import { partySizeFromForm } from "./party-size";

/** 401 for no session, 403 for staff (PRD §6.2); nothing else runs. */
function denied(guard: Extract<GuardResult, { ok: false }>): HttpError {
  return { status: guard.status, body: { code: guard.code } };
}

/** `values` gives the form back what the guest typed, since React resets it after the action. */
export type JoinState = (HttpError & { values?: { partySize: string } }) | undefined;

export async function joinAction(_prev: JoinState, formData: FormData): Promise<JoinState> {
  // Role and session on the server, before anything else runs (PRD §6.2, AD-7).
  const guard = await requireGuest(() => auth());
  if (!guard.ok) return denied(guard);
  // Before any query, so a missing setting stops the request instead of using the server's zone.
  const timeZone = restaurantTimeZone();
  const guestId = guard.user.id;
  const now = new Date();
  const typed = formData.get("partySize");
  const result = await joinQueue(getPool(), {
    guestId,
    partySize: partySizeFromForm(typed),
    now,
    serviceDay: serviceDayFor(now, timeZone),
  });
  // After every service call, so a refused join also re-renders the page with the guest's entry.
  refresh();
  if (result.ok) return undefined;
  const state: JoinState = toHttpError(result.error);
  if (result.error.code === "invalid_party_size") {
    state.values = { partySize: typeof typed === "string" ? typed : "" };
  }
  return state;
}

export type CancelState = HttpError | undefined;

export async function cancelAction(_prev: CancelState, formData: FormData): Promise<CancelState> {
  const guard = await requireGuest(() => auth());
  if (!guard.ok) return denied(guard);
  // Before any query, so a missing setting stops the request instead of using the server's zone.
  const timeZone = restaurantTimeZone();
  const guestId = guard.user.id;
  const now = new Date();
  const result = await cancelEntry(getPool(), {
    guestId,
    entryId: formData.get("entryId"),
    expectedStatus: formData.get("expectedStatus"),
    now,
    serviceDay: serviceDayFor(now, timeZone),
  });
  // After every service call, so a refused cancel also re-renders the page with the entry's state.
  refresh();
  return result.ok ? undefined : toHttpError(result.error);
}
