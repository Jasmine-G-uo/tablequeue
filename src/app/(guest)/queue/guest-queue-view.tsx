"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { PhoneShell, type Surface } from "@/components/phone-shell";
import { StatusAnnouncer } from "@/components/status-announcer";
import { ui } from "@/components/ui";
import type { QueueEntry } from "@/lib/queue/queue";
import type { GuestStatus } from "@/lib/queue-service/guest";
import type { CancelState, JoinState } from "./actions";
import { copy } from "./copy";
import { QueueRing } from "./queue-ring";

type JoinAction = (state: JoinState, formData: FormData) => Promise<JoinState>;
type CancelAction = (state: CancelState, formData: FormData) => Promise<CancelState>;

/** The guest's /queue screen: the join form, or their own entry (PRD US-03, US-04). */
export function GuestQueueView({
  status,
  join,
  cancel,
  signOut,
  greeting = null,
}: {
  status: GuestStatus;
  join: JoinAction;
  cancel: CancelAction;
  signOut: () => Promise<void>;
  /** The guest's name for "Hi, <name>" (src/lib/guest-ui/greeting.ts), or null for none. */
  greeting?: string | null;
}) {
  const { entry } = status;
  const current = entry?.status ?? null;
  // The called moment (R2) plays only when this view sees waiting -> called live, not when the
  // page opens already called.
  const [previous, setPrevious] = useState(current);
  const [calledLive, setCalledLive] = useState(false);
  // After a join the form unmounts; focus moves to the new heading so a screen reader says where
  // the guest is. Only on a live change from "no active entry", never when the page opens.
  const [joinedLive, setJoinedLive] = useState(false);
  if (current !== previous) {
    setPrevious(current);
    setCalledLive(previous === "waiting" && current === "called");
    setJoinedLive(previous !== "waiting" && previous !== "called" && current === "waiting");
  }

  return (
    <PhoneShell signOut={signOut} surface={surfaceFor(current)} greeting={greeting}>
      {/* One region at a fixed position outside the branches, so it is never remounted. */}
      <StatusAnnouncer
        status={current}
        calledMessage={entry ? copy.calledAnnouncement(entry.number) : ""}
        outcomeMessage={outcomeOf(entry)}
      />
      {calledLive ? <div aria-hidden="true" className="called-cover" /> : null}
      {entry === null ? (
        <JoinForm join={join} />
      ) : entry.status === "waiting" || entry.status === "called" ? (
        // Keyed by the entry: a new entry starts without the old one's Leave result.
        <ActiveEntry
          key={entry.id}
          entry={entry}
          ahead={status.partiesAhead ?? 0}
          cancel={cancel}
          focusHeading={joinedLive}
        />
      ) : (
        <JoinForm join={join} outcome={copy.outcome[entry.status]} />
      )}
    </PhoneShell>
  );
}

/** The outcome line of a final entry (the same words the page shows), or "" for none. */
function outcomeOf(entry: QueueEntry | null): string {
  if (entry === null || entry.status === "waiting" || entry.status === "called") return "";
  return copy.outcome[entry.status];
}

/** The colour tokens follow the server-rendered status, so a poll changes them through props. */
function surfaceFor(status: string | null): Surface {
  if (status === "waiting" || status === "called") return status;
  return "page";
}

/** The join screen; after a final entry, its outcome as a line with a left bar above the form. */
function JoinForm({ join, outcome }: { join: JoinAction; outcome?: string }) {
  const [state, formAction, pending] = useActionState(join, undefined);
  const invalid = state?.body.fields?.partySize === "invalid_party_size";
  return (
    <div className="flex w-full max-w-[540px] flex-col gap-5">
      {outcome ? <p className={ui.notice}>{outcome}</p> : null}
      <h1 className={ui.sentence}>{copy.joinHeading}</h1>
      <form action={formAction} className={ui.form} noValidate>
        <div>
          <label htmlFor="party-size" className={ui.label}>
            {copy.partySizeLabel}
          </label>
          <input
            id="party-size"
            name="partySize"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            // React resets the form after the action; give back what the guest typed.
            defaultValue={state?.values?.partySize}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "party-size-error" : "party-size-hint"}
            className={ui.field}
          />
          {/* The error replaces the hint (final design). */}
          {invalid ? (
            <p id="party-size-error" className={ui.error}>
              {copy.partySizeError}
            </p>
          ) : (
            <p id="party-size-hint" className={ui.hint}>
              {copy.partySizeHint}
            </p>
          )}
        </div>
        {state?.status === 401 ? <SignedOut /> : null}
        <button type="submit" disabled={pending} className={ui.buttonPrimary}>
          {copy.joinButton}
        </button>
      </form>
    </div>
  );
}

/** Phone: sentence, ring, details in one column. Desktop: text left, ring right (540 / 1fr / 360). */
function StatusLayout({
  sentence,
  ring,
  children,
}: {
  sentence: ReactNode;
  ring: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[540px_1fr_360px] lg:grid-rows-[auto_1fr] lg:content-start">
      <div className="lg:col-start-1 lg:row-start-1">{sentence}</div>
      <div className="flex justify-center lg:col-start-3 lg:row-span-2 lg:row-start-1">{ring}</div>
      <div className="flex flex-col gap-2 lg:col-start-1 lg:row-start-2">{children}</div>
    </div>
  );
}

/** The session ended while the guest was on the page (401 from an action). */
function SignedOut() {
  return (
    <p role="alert" className={ui.notice}>
      <span>{copy.signedOut}</span>{" "}
      <Link href="/sign-in" className={ui.link}>
        {copy.signInLink}
      </Link>
    </p>
  );
}

function cancelRefusedMessage(state: CancelState): string | null {
  const code = state?.body.code;
  if (code === "conflict" || code === "not_found" || code === "invalid_transition") {
    return copy.cancelRefused[code];
  }
  return null;
}

/**
 * The waiting or called screen. It owns the Leave action's result, so a refused cancel's message
 * survives the refresh that swaps waiting for called (a `conflict` always comes with one).
 */
function ActiveEntry({
  entry,
  ahead,
  cancel,
  focusHeading,
}: {
  entry: QueueEntry;
  ahead: number;
  cancel: CancelAction;
  focusHeading: boolean;
}) {
  const [state, formAction, pending] = useActionState(cancel, undefined);
  const leave = <LeaveForm entry={entry} state={state} formAction={formAction} pending={pending} />;
  return entry.status === "called" ? (
    <CalledEntry entry={entry} leave={leave} />
  ) : (
    <WaitingEntry entry={entry} ahead={ahead} leave={leave} focusHeading={focusHeading} />
  );
}

/**
 * "Leave the waitlist". The hidden fields name the entry (the server only accepts the session
 * guest's own) and the status the guest was shown, so a change in between becomes `conflict`.
 */
function LeaveForm({
  entry,
  state,
  formAction,
  pending,
}: {
  entry: QueueEntry;
  state: CancelState;
  formAction: (formData: FormData) => void;
  pending: boolean;
}) {
  const refused = cancelRefusedMessage(state);
  return (
    <form action={formAction} className="mt-4 flex flex-col gap-3">
      <input type="hidden" name="entryId" value={entry.id} />
      <input type="hidden" name="expectedStatus" value={entry.status} />
      {state?.status === 401 ? <SignedOut /> : null}
      {refused ? (
        <p role="alert" className={ui.notice}>
          {refused}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={ui.buttonQuiet}>
        {copy.leaveButton}
      </button>
    </form>
  );
}

function WaitingEntry({
  entry,
  ahead,
  leave,
  focusHeading,
}: {
  entry: QueueEntry;
  ahead: number;
  leave: ReactNode;
  focusHeading: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);
  return (
    <StatusLayout
      sentence={
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-2xl focus:outline-none leading-tight font-semibold text-balance lg:text-[52px] lg:leading-[1.1] lg:font-bold lg:tracking-[-0.02em]"
        >
          {copy.partiesAhead(ahead)}
        </h1>
      }
      ring={<QueueRing status="waiting" ahead={ahead} number={entry.number} />}
    >
      <p className={ui.facts}>{copy.waitingFacts(entry.number, entry.partySize)}</p>
      <p className={ui.note}>{copy.updatesNote}</p>
      {leave}
    </StatusLayout>
  );
}

function CalledEntry({ entry, leave }: { entry: QueueEntry; leave: ReactNode }) {
  return (
    <StatusLayout
      sentence={
        <h1 className="text-[40px] leading-[1.05] font-bold tracking-[-0.02em] text-balance lg:text-[52px]">
          {copy.calledSentence}
        </h1>
      }
      ring={<QueueRing status="called" ahead={0} number={entry.number} />}
    >
      <p className={ui.facts}>{copy.calledFacts(entry.number)}</p>
      <p className={ui.note}>{copy.calledParty(entry.partySize)}</p>
      {leave}
    </StatusLayout>
  );
}
