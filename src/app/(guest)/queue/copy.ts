/** Every guest-facing string on /queue (#14 final design), so tests and views share one source. */
export const copy = {
  joinHeading: "How many people are with you?",
  partySizeLabel: "Party size",
  partySizeHint: "Count everyone, from 1 to 20.",
  joinButton: "Join the waitlist",
  partySizeError: "Enter a party size from 1 to 20.",

  partiesAhead(ahead: number): string {
    if (ahead === 0) return "You're next.";
    if (ahead === 1) return "1 party is ahead of you.";
    return `${ahead} parties are ahead of you.`;
  },
  waitingFacts: (number: number, partySize: number) =>
    `Waiting, number ${number}, party of ${partySize}`,
  updatesNote: "Updates on its own.",

  leaveButton: "Leave the waitlist",
  /** Shown above the Leave button when the cancel is refused, by the result's code. */
  cancelRefused: {
    conflict: "Your place just changed. Here's where it stands now.",
    not_found: "That place in line isn't yours or no longer exists. Here's your status.",
    // A fallback: the shown-status token normally turns this case into conflict.
    invalid_transition: "Your visit has already ended, so there's nothing to leave.",
  },

  calledSentence: "Your table is ready.",
  calledFacts: (number: number) => `Come to the host stand and say number ${number}.`,
  calledParty: (partySize: number) => `Party of ${partySize}`,
  /** Spoken by the live region when the status changes to called. */
  calledAnnouncement: (number: number) =>
    `Your table is ready. Come to the host stand and say number ${number}.`,

  /** Shown above the join form once the guest's entry of today is final. */
  outcome: {
    seated: "You've been seated. Enjoy your meal.",
    cancelled: "You left the waitlist.",
    skipped: "Your number was called and passed.",
  },

  /** When an action finds the session gone (401); an 8 h session can end while a guest waits. */
  signedOut: "You've been signed out. Sign in again to see your place.",
  signInLink: "Sign in",

  ringAhead: "ahead",
  ringNext: "Next",
} as const;
