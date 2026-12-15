import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { signOutAction } from "@/app/(auth)/actions";
import { auth } from "@/auth";
import { guardPage, requireStaff } from "@/lib/auth/guards";
import { getPool } from "@/lib/db/pool";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { staffQueue } from "@/lib/queue-service/staff";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";
import { callNextAction, seatAction, skipAction } from "./actions";
import { toStaffEntry } from "./staff-entry";
import { StaffQueueView } from "./staff-queue-view";

export const metadata = { title: "Queue · TableQueue" };

export default function StaffPage() {
  // The session and today's queue are request-time data, so they sit behind Suspense (Next 16).
  return (
    <Suspense fallback={<p className="p-6">Loading the queue…</p>}>
      <StaffQueue />
    </Suspense>
  );
}

async function StaffQueue() {
  // Request time only, never a prerender: reading the session makes Auth.js mint a CSRF token with
  // crypto.getRandomValues(), which Next 16 rejects while prerendering (as on #23's guest page).
  await connection();
  // Visitors go to sign-in, guests to /forbidden, before any queue data is read (PRD §6.2).
  await guardPage(await requireStaff(() => auth()), redirect);
  // Before any query, so a missing setting stops the request instead of using the server's zone.
  const timeZone = restaurantTimeZone();
  const entries = await staffQueue(getPool(), {
    serviceDay: serviceDayFor(new Date(), timeZone),
  });
  return (
    <StaffQueueView
      entries={entries.map(toStaffEntry)}
      timeZone={timeZone}
      callNext={callNextAction}
      seat={seatAction}
      skip={skipAction}
      signOut={signOutAction}
    />
  );
}
