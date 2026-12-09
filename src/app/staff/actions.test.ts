import { describe, it } from "vitest";

// Acceptance criteria from issue #15 (PRD §6.2, AD-7).
describe("staff queue actions", () => {
  it.todo(
    "**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and guests get 403 on the staff page and staff actions.",
  );
});
