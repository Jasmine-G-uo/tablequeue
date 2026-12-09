import { Suspense } from "react";
import { getPool } from "@/lib/db/pool";
import { serviceDayFor } from "@/lib/queue-service/service-day";
import { staffQueue } from "@/lib/queue-service/staff";
import { restaurantTimeZone } from "@/lib/queue-service/time-zone";
import { callNextAction, seatAction, skipAction } from "./actions";
import { StaffQueueView } from "./staff-queue-view";

export const metadata = { title: "Queue · TableQueue" };

export default function StaffPage() {
  // Today's queue is request-time data, so it must sit behind Suspense (Next 16).
  return (
    <Suspense fallback={<p className="p-6">Loading the queue…</p>}>
      <StaffQueue />
    </Suspense>
  );
}

async function StaffQueue() {
  const timeZone = restaurantTimeZone();
  const entries = await staffQueue(getPool(), {
    serviceDay: serviceDayFor(new Date(), timeZone),
  });
  return (
    <StaffQueueView
      entries={entries}
      timeZone={timeZone}
      callNext={callNextAction}
      seat={seatAction}
      skip={skipAction}
    />
  );
}
