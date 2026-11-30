"use server";

import { refresh } from "next/cache";
import { auth } from "@/auth";
import { getPool } from "@/lib/db/pool";
import { joinQueue } from "@/lib/queue-service/guest";
import type { HttpError } from "@/lib/queue-service/http";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";

export type JoinState = HttpError | undefined;

export async function joinAction(_prev: JoinState, formData: FormData): Promise<JoinState> {
  // First, so a missing setting stops the request instead of using the server's zone.
  const timeZone = restaurantTimeZone();
  const guestId = (await auth())?.user?.id;
  if (!guestId) throw new Error("Not signed in");
  const now = new Date();
  const result = await joinQueue(getPool(), {
    guestId,
    partySize: formData.get("partySize"),
    now,
    serviceDay: serviceDayFor(now, timeZone),
  });
  if (result.ok) refresh();
  return undefined;
}
