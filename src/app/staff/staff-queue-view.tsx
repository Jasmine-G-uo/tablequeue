"use client";

import { useActionState } from "react";
import type { QueueStatus } from "@/lib/queue/queue";
import type { HttpError } from "@/lib/queue-service/http";
import type { StaffActionState } from "./actions";
import type { StaffEntry } from "./staff-entry";

type StaffAction = (state: StaffActionState, formData: FormData) => Promise<StaffActionState>;

const STATUS_LABEL: Record<QueueStatus, string> = {
  waiting: "Waiting",
  called: "Called",
  seated: "Seated",
  skipped: "Skipped",
  cancelled: "Cancelled",
};

/**
 * What the status region says when an action is refused (PRD §6.2). A `Record`, so a new code
 * fails typecheck until it has a message.
 */
const REFUSAL: Record<HttpError["body"]["code"], string> = {
  queue_empty: "No parties are waiting.",
  unauthenticated: "Your session has ended. Sign in again.",
  forbidden: "Only staff can run the queue.",
  conflict: "Someone else changed that party first. The list is up to date.",
  invalid_transition: "That party can no longer be seated or skipped. The list is up to date.",
  not_found: "That party is not in today's queue.",
  // Guest-side codes: no staff action returns them.
  already_in_queue: "That did not work. Try again.",
  invalid_party_size: "That did not work. Try again.",
};

function announcement(state: StaffActionState): string {
  if (state === undefined) return "";
  if ("entry" in state) {
    return `Number ${state.entry.number} ${STATUS_LABEL[state.entry.status].toLowerCase()}.`;
  }
  return REFUSAL[state.body.code];
}

/** The staff /staff screen, tablet-first: today's queue (PRD US-05, US-06). */
export function StaffQueueView({
  entries,
  timeZone,
  callNext,
  seat,
  skip,
  signOut,
}: {
  entries: StaffEntry[];
  /** The restaurant's zone, so "Joined" shows the host stand's clock, not the device's. */
  timeZone: string;
  callNext: StaffAction;
  seat: StaffAction;
  skip: StaffAction;
  signOut: () => Promise<void>;
}) {
  // One action state for every button, so the one status region holds the latest result.
  const [state, dispatch] = useActionState<StaffActionState, [StaffAction, FormData]>(
    (previous, [run, formData]) => run(previous, formData),
    undefined,
  );
  const submitTo = (run: StaffAction) => (formData: FormData) => dispatch([run, formData]);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return (
    <main
      data-surface="page"
      className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-6 bg-surface p-6 text-ink"
    >
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Queue</h1>
        <form action={signOut}>
          <button
            type="submit"
            className="min-h-12 rounded-[10px] border-2 border-current px-4 text-base font-semibold"
          >
            Sign out
          </button>
        </form>
      </div>
      <form action={submitTo(callNext)}>
        <button
          type="submit"
          className="min-h-14 rounded-[10px] bg-accent px-6 text-lg font-semibold text-on-accent"
        >
          Call next
        </button>
      </form>
      {/* Always in the page, outside the list, so screen readers hear each result once. */}
      <p role="status" aria-live="polite" aria-atomic="true" className="min-h-7 text-lg">
        {announcement(state)}
      </p>
      {entries.length === 0 ? (
        <p className="text-xl text-ink-muted">No parties waiting.</p>
      ) : (
        <QueueTable entries={entries} time={time} seat={submitTo(seat)} skip={submitTo(skip)} />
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
  entries: StaffEntry[];
  time: Intl.DateTimeFormat;
  seat: (formData: FormData) => void;
  skip: (formData: FormData) => void;
}) {
  return (
    // Every cell is padded, so the called band has room around its text and buttons and the
    // columns still line up with the headers.
    <table className="w-full text-left text-lg [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
      <caption className="sr-only">Today&apos;s queue</caption>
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
        {entries.map((entry) => {
          const called = entry.status === "called";
          // A called row takes the called surface's tokens (plan §2.5), so it stands out at a glance.
          return (
            <tr
              key={entry.id}
              data-surface={called ? "called" : undefined}
              className={called ? "bg-surface text-ink" : undefined}
            >
              <td>{entry.number}</td>
              <td>{entry.partySize}</td>
              <td>{STATUS_LABEL[entry.status]}</td>
              <td>{time.format(entry.joinedAt)}</td>
              <td>
                {called ? (
                  <div className="flex gap-3">
                    <EntryButton action={seat} entry={entry} label="Seat" />
                    <EntryButton action={skip} entry={entry} label="Skip" />
                  </div>
                ) : null}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * One entry's Seat or Skip: a form of its own, so it sends only that entry's id. The number in
 * its name tells the rows' buttons apart for screen readers ("Seat number 12").
 */
function EntryButton({
  action,
  entry,
  label,
}: {
  action: (formData: FormData) => void;
  entry: StaffEntry;
  label: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="entryId" value={entry.id} />
      <button
        type="submit"
        className="min-h-12 rounded-[10px] border-2 border-current px-4 text-base font-semibold"
      >
        {label} <span className="sr-only">number {entry.number}</span>
      </button>
    </form>
  );
}
