import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signOutAction } from "@/app/(auth)/actions";
import { auth } from "@/auth";
import { PhoneShell } from "@/components/phone-shell";
import { guardPage, requireGuest } from "@/lib/auth/guards";
import { greetingName } from "@/lib/guest-ui/greeting";
import { getPool } from "@/lib/db/pool";
import { guestStatus } from "@/lib/queue-service/guest";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";
import { cancelAction, joinAction } from "./actions";
import { GuestQueueView } from "./guest-queue-view";
import { StatusPoller } from "./status-poller";

export default function QueuePage() {
  // Reading the session is request-time data, so it must sit behind Suspense (Next 16).
  return (
    <Suspense fallback={<PhoneShell>{null}</PhoneShell>}>
      <GuestQueue />
    </Suspense>
  );
}

async function GuestQueue() {
  // First, so a missing setting stops the request instead of using the server's zone.
  const timeZone = restaurantTimeZone();
  // Visitors go to sign-in, staff to /forbidden, before any queue data is read (PRD §6.2).
  // The session is read once: the guard checks it, and the greeting uses its email.
  const session = await auth();
  const { id: guestId } = await guardPage(await requireGuest(async () => session), redirect);
  const status = await guestStatus(getPool(), {
    guestId,
    serviceDay: serviceDayFor(new Date(), timeZone),
  });
  return (
    <>
      <StatusPoller />
      <GuestQueueView
        status={status}
        join={joinAction}
        cancel={cancelAction}
        signOut={signOutAction}
        greeting={greetingName(session?.user?.email)}
      />
    </>
  );
}
