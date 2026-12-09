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
  seat,
  skip,
}: {
  entries: QueueEntry[];
  /** The restaurant's zone, so "Joined" shows the host stand's clock, not the device's. */
  timeZone: string;
  callNext: StaffAction;
  seat: StaffAction;
  skip: StaffAction;
}) {
  const [, callNextFormAction] = useActionState(callNext, undefined);
  const [, seatFormAction] = useActionState(seat, undefined);
  const [, skipFormAction] = useActionState(skip, undefined);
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
        <QueueTable entries={entries} time={time} seat={seatFormAction} skip={skipFormAction} />
      )}
    </main>
  );
}

function QueueTable({
  entries,
  time,
  seat,
  skip,
}: {
  entries: QueueEntry[];
  time: Intl.DateTimeFormat;
  seat: (formData: FormData) => void;
  skip: (formData: FormData) => void;
}) {
  return (
    <table className="w-full text-left text-lg">
      <thead>
        <tr>
          <th scope="col">Number</th>
          <th scope="col">Party size</th>
          <th scope="col">Status</th>
          <th scope="col">Joined</th>
          <th scope="col">Actions</th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id}>
            <td>{entry.number}</td>
            <td>{entry.partySize}</td>
            <td>{STATUS_LABEL[entry.status]}</td>
            <td>{time.format(entry.joinedAt)}</td>
            <td>
              {entry.status === "called" ? (
                <div className="flex gap-3">
                  <EntryButton action={seat} entryId={entry.id} label="Seat" />
                  <EntryButton action={skip} entryId={entry.id} label="Skip" />
                </div>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One entry's Seat or Skip: a form of its own, so it sends only that entry's id. */
function EntryButton({
  action,
  entryId,
  label,
}: {
  action: (formData: FormData) => void;
  entryId: string;
  label: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="entryId" value={entryId} />
      <button
        type="submit"
        className="min-h-12 rounded-[10px] border-2 border-current px-4 text-base font-semibold"
      >
        {label}
      </button>
    </form>
  );
}
