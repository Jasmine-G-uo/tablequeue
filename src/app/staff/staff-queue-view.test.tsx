// @vitest-environment jsdom
import { describe, it } from "vitest";

// Acceptance criteria from issue #15 (US-05, US-06, PRD §6.4).
describe("StaffQueueView", () => {
  it.todo(
    "**Empty queue:** With no `waiting` or `called` entries, the page shows an empty-queue state.",
  );
  it.todo(
    "**Labels:** Every control on the staff page has a label and can be used with the keyboard, and status changes are announced to screen readers.",
  );
});
