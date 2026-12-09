"use client";

import { useActionState } from "react";
import type { QueueEntry, QueueStatus } from "@/lib/queue/queue";
import type { StaffActionState } from "./actions";

type StaffAction = (state: StaffActionState, formData: FormData) => Promise<StaffActionState>;

const STATUS_LABEL: Record<QueueStatus, string> = {
  waiting: "Waiting",
  called: "Called",
  seated: "Seated",
  skipped: "Skipped",
  cancelled: "Cancelled",
};

/** The staff /staff screen, tablet-first: today's queue (PRD US-05, US-06). */
export function StaffQueueView({
  entries,
  timeZone,
  callNext,
}: {
  entries: QueueEntry[];
  /** The restaurant's zone, so "Joined" shows the host stand's clock, not the device's. */
  timeZone: string;
  callNext: StaffAction;
}) {
  const [, callNextFormAction] = useActionState(callNext, undefined);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return (
    <main
      data-surface="page"
      className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-6 bg-surface p-6 text-ink"
    >
      <h1 className="text-3xl font-bold">Queue</h1>
      <form action={callNextFormAction}>
        <button
          type="submit"
          className="min-h-14 rounded-[10px] bg-accent px-6 text-lg font-semibold text-on-accent"
        >
          Call next
        </button>
      </form>
      {entries.length === 0 ? (
        <p className="text-xl text-ink-muted">No parties waiting.</p>
      ) : (
        <QueueTable entries={entries} time={time} />
      )}
    </main>
  );
}

function QueueTable({ entries, time }: { entries: QueueEntry[]; time: Intl.DateTimeFormat }) {
  return (
    <table className="w-full text-left text-lg">
      <thead>
        <tr>
          <th scope="col">Number</th>
          <th scope="col">Party size</th>
          <th scope="col">Status</th>
          <th scope="col">Joined</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id}>
            <td>{entry.number}</td>
            <td>{entry.partySize}</td>
            <td>{STATUS_LABEL[entry.status]}</td>
            <td>{time.format(entry.joinedAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
