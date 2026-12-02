import { Suspense } from "react";
import { signOutAction } from "@/app/(auth)/actions";
import { auth } from "@/auth";
import { PhoneShell } from "@/components/phone-shell";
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
  const guestId = (await auth())?.user?.id;
  if (!guestId) throw new Error("Not signed in");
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
      />
    </>
  );
}
