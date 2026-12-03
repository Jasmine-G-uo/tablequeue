import { describe, it } from "vitest";

// Acceptance criteria from issue #13.
describe("format hook", () => {
  it.todo(
    "A PostToolUse hook in `.claude/settings.json` runs Prettier with `--ignore-unknown` on each file Claude edits or writes, so files Prettier does not handle (`.sql`, `.sh`) are skipped instead of failing.",
  );
});
