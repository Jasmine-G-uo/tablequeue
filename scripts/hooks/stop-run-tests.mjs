// Stop hook (.claude/settings.json): runs `npm test` when Claude finishes a turn. Failing tests
// block the stop and go back to Claude as the reason, so it fixes them before stopping. After a
// `[red]` commit a failing test is expected, so the hook only reports it and lets Claude stop.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));

/** How many trailing lines of the test output go back to Claude. */
export const TAIL_LINES = 40;

/** @param {string} output */
function tail(output) {
  return output.trimEnd().split("\n").slice(-TAIL_LINES).join("\n");
}

/**
 * The hook's JSON output for one stop, or null to let Claude stop silently.
 * @param {{
 *   tests: { passed: boolean, output: string },
 *   lastCommitSubject: string,
 * }} state
 * @returns {{ decision?: "block", reason?: string, systemMessage?: string } | null}
 *   `decision` + `reason` block the stop; `systemMessage` alone only reports.
 */
export function decideStop({ tests, lastCommitSubject }) {
  if (tests.passed) return null;
  if (lastCommitSubject.includes("[red]")) {
    return {
      systemMessage:
        `npm test fails, as expected after the [red] commit "${lastCommitSubject}":\n` +
        tail(tests.output),
    };
  }
  return {
    decision: "block",
    reason:
      "npm test failed. Fix the failing tests before stopping " +
      "(never by weakening or skipping a test):\n" +
      tail(tests.output),
  };
}

/** Runs the unit tests in the project, without colour codes in the output. */
export function runTests() {
  const result = spawnSync("npm", ["test"], {
    cwd: projectRoot,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });
  return {
    passed: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

/** The subject line of the newest commit, or "" outside a git repository. */
export function lastCommitSubject() {
  const result = spawnSync("git", ["log", "-1", "--format=%s"], {
    cwd: projectRoot,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout.trim() : "";
}

/**
 * @param {{
 *   stdin: string,
 *   runTests: () => { passed: boolean, output: string },
 *   lastCommitSubject: () => string,
 *   stdout: (text: string) => void,
 * }} io
 * @returns {Promise<number>} the exit code (always 0: the decision is in the JSON)
 */
export async function main({ stdin, runTests, lastCommitSubject, stdout }) {
  let input;
  try {
    input = JSON.parse(stdin);
  } catch {
    return 0;
  }
  // A Stop hook already sent Claude back once this turn: let it stop, so the hook cannot loop.
  if (input?.stop_hook_active === true) return 0;
  const decision = decideStop({ tests: runTests(), lastCommitSubject: lastCommitSubject() });
  if (decision) stdout(JSON.stringify(decision));
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  process.exitCode = await main({
    stdin: Buffer.concat(chunks).toString("utf8"),
    runTests,
    lastCommitSubject,
    stdout: (text) => process.stdout.write(`${text}\n`),
  });
}
