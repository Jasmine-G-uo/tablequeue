import { describe, it } from "vitest";

// Acceptance criteria from issue #14 (US-03, PRD §6.4).
describe("StatusAnnouncer", () => {
  it.todo(
    "**Called:** When staff call the guest, the page shows it without any action from the guest (it re-fetches at least every 10 seconds) and announces the change to screen readers.",
  );
});
