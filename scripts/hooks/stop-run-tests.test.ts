import { describe, expect, it, vi } from "vitest";
import { decideStop, main, TAIL_LINES } from "./stop-run-tests.mjs";

const PASSED = { passed: true, output: " Tests  12 passed (12)" };
const FAILED = {
  passed: false,
  output: [
    " FAIL  src/a.test.ts > adds",
    "AssertionError: expected 3 to be 4",
    " Tests  1 failed",
  ].join("\n"),
};

function stopInput(stopHookActive = false) {
  return JSON.stringify({ hook_event_name: "Stop", stop_hook_active: stopHookActive });
}

// Acceptance criteria from issue #13.
describe("stop hook", () => {
  describe("A Stop hook runs `npm test` when Claude finishes a turn and sends failures back so Claude fixes them before stopping — except when the latest commit is a `[red]` commit, where a failing test is expected: then it only reports the failure and lets Claude stop.", () => {
    it("lets Claude stop silently when the tests pass", () => {
      expect(
        decideStop({ tests: PASSED, lastCommitSubject: "feat(x): [green] y (#1)" }),
      ).toBeNull();
    });

    it("blocks the stop and sends the failing output back when the tests fail", () => {
      const decision = decideStop({ tests: FAILED, lastCommitSubject: "feat(x): [green] y (#1)" });
      expect(decision).toMatchObject({ decision: "block" });
      expect(decision?.reason).toContain("npm test failed");
      expect(decision?.reason).toContain("AssertionError: expected 3 to be 4");
    });

    it("sends back only the last lines of a long failure", () => {
      const lines = Array.from({ length: TAIL_LINES + 30 }, (_, i) => `line ${i + 1}`);
      const decision = decideStop({
        tests: { passed: false, output: lines.join("\n") },
        lastCommitSubject: "chore: x",
      });
      expect(decision?.reason).toContain(`line ${TAIL_LINES + 30}`);
      expect(decision?.reason).not.toContain("line 1\n");
    });

    it("only reports a failure after a [red] commit, without blocking", () => {
      const decision = decideStop({
        tests: FAILED,
        lastCommitSubject: "test(queue): [red] call next on an empty queue (#15)",
      });
      expect(decision).not.toHaveProperty("decision");
      expect(decision?.systemMessage).toContain("[red]");
      expect(decision?.systemMessage).toContain("AssertionError: expected 3 to be 4");
    });

    it("still blocks when [red] is only mentioned in an older commit, not the latest", () => {
      expect(
        decideStop({ tests: FAILED, lastCommitSubject: "feat(queue): [green] call next (#15)" }),
      ).toMatchObject({ decision: "block" });
    });

    it("runs npm test once per stop and prints the decision as JSON", async () => {
      const runTests = vi.fn(() => FAILED);
      const stdout = vi.fn();
      const code = await main({
        stdin: stopInput(),
        runTests,
        lastCommitSubject: () => "chore: x",
        stdout,
      });
      expect(code).toBe(0);
      expect(runTests).toHaveBeenCalledOnce();
      expect(JSON.parse(stdout.mock.calls[0][0])).toMatchObject({ decision: "block" });
    });

    it("prints nothing when the tests pass", async () => {
      const stdout = vi.fn();
      await main({
        stdin: stopInput(),
        runTests: () => PASSED,
        lastCommitSubject: () => "chore: x",
        stdout,
      });
      expect(stdout).not.toHaveBeenCalled();
    });
  });

  it.todo(
    "The Stop hook checks `stop_hook_active` and never blocks twice in a row, so it cannot loop.",
  );
});
