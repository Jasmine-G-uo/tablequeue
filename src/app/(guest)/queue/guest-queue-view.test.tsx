import { describe, it } from "vitest";

// Acceptance criteria from issue #14 (US-03, PRD §6.4).
describe("GuestQueueView", () => {
  it.todo(
    "**Status page:** With no active entry, the page shows the join form; with one, it shows the queue number, party size, status, and (while `waiting`) parties ahead.",
  );
  it.todo(
    "**Outcome:** After the entry reaches a final state, the page shows the outcome and the join form.",
  );
  it.todo(
    "**Labels:** Every form control on the guest pages has a label and can be used with the keyboard.",
  );
});
