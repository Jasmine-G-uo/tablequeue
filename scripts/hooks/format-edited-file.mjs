// PostToolUse hook (.claude/settings.json, matcher "Edit|Write"): formats the file Claude just
// edited or wrote with the project's Prettier. `--ignore-unknown` skips file types Prettier does
// not handle (.sql, .sh), and Prettier honours .prettierignore (AGENTS.md, the lockfile).
// A Prettier failure exits 1: Claude Code shows it but does not block the edit.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const prettierBin = path.join(projectRoot, "node_modules", ".bin", "prettier");

/**
 * The Prettier arguments for the hook input, or null when there is nothing to format: no file
 * path, or a file outside the project.
 * @param {{ tool_input?: { file_path?: unknown } }} input
 * @param {string} projectDir
 * @returns {string[] | null}
 */
export function prettierArgs(input, projectDir) {
  const filePath = input?.tool_input?.file_path;
  if (typeof filePath !== "string" || filePath === "") return null;
  const resolved = path.resolve(projectDir, filePath);
  const relative = path.relative(path.resolve(projectDir), resolved);
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return ["--write", "--ignore-unknown", resolved];
}

/**
 * Runs the project's Prettier with the given arguments.
 * @param {string[]} args
 * @returns {{ status: number | null, output: string }}
 */
export function runPrettier(args) {
  const result = spawnSync(prettierBin, args, { encoding: "utf8" });
  return { status: result.status, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

/**
 * @param {{
 *   stdin: string,
 *   projectDir: string,
 *   run: (args: string[]) => { status: number | null, output: string },
 *   stderr: (text: string) => void,
 * }} io
 * @returns {Promise<number>} the exit code
 */
export async function main({ stdin, projectDir, run, stderr }) {
  let input;
  try {
    input = JSON.parse(stdin);
  } catch {
    return 0;
  }
  const args = prettierArgs(input, projectDir);
  if (!args) return 0;
  const result = run(args);
  if (result.status === 0) return 0;
  stderr(`Prettier could not format ${args[2]}:\n${result.output.trim()}`);
  return 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  process.exitCode = await main({
    stdin: Buffer.concat(chunks).toString("utf8"),
    projectDir: process.env.CLAUDE_PROJECT_DIR || projectRoot,
    run: runPrettier,
    stderr: (text) => process.stderr.write(`${text}\n`),
  });
}
