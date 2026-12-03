import { describe, it } from "vitest";

// Acceptance criteria from issue #13.
describe("stop hook", () => {
  it.todo(
    "A Stop hook runs `npm test` when Claude finishes a turn and sends failures back so Claude fixes them before stopping — except when the latest commit is a `[red]` commit, where a failing test is expected: then it only reports the failure and lets Claude stop.",
  );

  it.todo(
    "The Stop hook checks `stop_hook_active` and never blocks twice in a row, so it cannot loop.",
  );
});
