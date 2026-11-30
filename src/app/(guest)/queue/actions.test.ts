import { describe, it } from "vitest";

// Acceptance criteria from issue #14 (PRD §6.2, AD-7).
describe("guest queue actions", () => {
  it.todo(
    "**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and staff get 403 on guest pages and actions.",
  );
});
