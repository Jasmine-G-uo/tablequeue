# #13 Claude Code quality tools: review skill, hooks, security agent, AI review

- Issue: #13 · Branch: `chore/13-claude-quality-tools` from `main` (`0f7b14d`)
- Requirements: Project 3 Custom Skills, Hooks, Agents, Writer/Reviewer + C.L.E.A.R., CI AI
  review, Security gates

## Explore findings

### What the repository has today

- `.claude/settings.json`: permission allow and deny rules plus the superpowers plugin. No
  `hooks` block yet.
- `.claude/skills/tdd-issue/`: one project skill (v2). Its frontmatter uses `name`,
  `description`, `disable-model-invocation: true`, and `argument-hint`; the body reads
  `$ARGUMENTS`. `/review-pr` follows the same shape.
- No `.claude/agents/` directory and no `.github/workflows/` file other than `ci.yml`.
- `ci.yml`: six jobs on every pull request (lint, typecheck, unit + coverage, integration on
  PostgreSQL, build, `npm audit`), `permissions: contents: read`, throwaway env values only.
- Tests: Vitest's `unit` project already includes `scripts/**/*.test.ts` and excludes
  `scripts/**/*.integration.test.ts` (added in #16). Hook scripts placed under `scripts/hooks/`
  are therefore tested by `npm test` with no config change.
- `.prettierignore` lists `AGENTS.md`, `package-lock.json`, `next-env.d.ts`, `public`, `.next`,
  `node_modules`, and `coverage`. Prettier skips an ignored file even when it is named on the
  command line, so a format hook keeps `AGENTS.md` byte-identical (AD-8).
- `docs/claude/security.md` has the OWASP table, the Definition of Done security criteria, the
  secrets-detection gate, preview databases, and the three guardrail layers. It names no
  security sub-agent yet.
- `CLAUDE.md` "How we work" names `/tdd-issue` and the MCP guide; it does not mention hooks,
  `/review-pr`, or a security agent.

### C.L.E.A.R. as the course defines it

The issue says the skill must spell out each letter "as defined in the course materials". The
definition is on the slide "The C.L.E.A.R. Framework" in the Week 11 deck, _Claude Code
Extensibility_ (johnguerra.co/lectures/aiCoding_fall2026/11_Claude_Code_Extensibility), which
calls it "a structured approach to reviewing AI-generated code". One question per letter, and the
follow-up slide "C.L.E.A.R. in Practice" adds the typical AI failure for each:

| Letter | Stands for   | Question                                                           | Typical AI failure                           |
| ------ | ------------ | ------------------------------------------------------------------ | -------------------------------------------- |
| C      | Context      | Does the change fit the project's architecture and conventions?    | Invents its own conventions                  |
| L      | Logic        | Is the business logic correct, and are edge cases handled?         | Handles only the happy path                  |
| E      | Evidence     | Are there tests, and do they actually verify the behavior?         | Tests that pass but verify nothing           |
| A      | Architecture | Does it follow established patterns? Does it add new dependencies? | Adds unnecessary libraries                   |
| R      | Risk         | Security issues, performance concerns, data exposure?              | More security issues than human-written code |

The deck gives no output format for a C.L.E.A.R. review and no approve / request-changes rule;
the issue supplies those (one comment, five headings, ending with approve or request changes).
The Week 13 deck places AI review as a layer on top of the deterministic gates, not a
replacement, and warns that an AI reviewer can be steered by text in the diff.

### Claude Code formats (checked against the current documentation)

Sources: code.claude.com/docs/en/hooks, sub-agents, skills, github-actions, and the
`anthropics/claude-code-action` `action.yml`.

- **PostToolUse hook:** a `hooks.PostToolUse` entry with `"matcher": "Edit|Write"` and a
  `command`. The hook receives JSON on stdin; for Edit and Write, `tool_input.file_path` is the
  absolute path. `$CLAUDE_PROJECT_DIR` is exported to the hook. A non-zero exit other than 2 is a
  non-blocking error shown to the user.
- **Stop hook:** stdin JSON includes `stop_hook_active` (true when a Stop hook already made Claude
  continue this turn) and `cwd`. Printing `{"decision":"block","reason":"…"}` on exit 0 keeps
  Claude working and sends it the reason; printing `{"systemMessage":"…"}` with no `decision`
  lets it stop and shows the message. Command hooks time out after 600 s by default (`timeout`
  in seconds). Claude Code also caps consecutive Stop-hook continuations at 8, but our own
  `stop_hook_active` check is the guard the issue asks for.
- **Trust:** an interactive session runs project hooks only after the folder's workspace-trust
  dialog is accepted; `claude -p` treats the folder as trusted.
- **Subagents:** `.claude/agents/<name>.md` with required `name` and `description`; `tools` is a
  comma-separated list, and leaving it out inherits every tool. `tools` takes plain tool names
  (no `Bash(…)` patterns), so a read-only agent lists `Read, Grep, Glob` and no Bash, Edit, or
  Write. `model: inherit` uses the caller's model.
- **Skills:** frontmatter `name`, `description`, `argument-hint`, `disable-model-invocation`, and
  `allowed-tools`; `$ARGUMENTS` is substituted.
- **claude-code-action:** `anthropics/claude-code-action@v1`, authenticated with
  `anthropic_api_key` or `claude_code_oauth_token`. `prompt` runs it as an automated job (without
  it, it waits for `@claude` mentions). `claude_args` passes CLI flags such as `--allowedTools`
  and `--max-turns`. GitHub withholds secrets from fork pull requests, and `secrets` cannot appear
  in a job-level `if`, so a missing secret is detected in a step that copies it to an env var and
  sets an output; the review step runs only when that output is true.

### Tooling in this checkout

- Node 24, `jq` is not guaranteed on every machine, and Prettier comes from `node_modules`. Hook
  scripts are therefore plain Node (`.mjs`), like `scripts/migrate.mjs`, so they need nothing
  beyond the repo's own dependencies.
- `tsconfig.json` has `allowJs`, and `scripts/migrate.test.ts` imports `./migrate.mjs`, so a
  `.test.ts` next to a hook script can import its exported functions and is typechecked.

### Risks found while exploring

- **The Stop hook runs on every turn.** `npm test` (about 300 unit tests) adds seconds to each
  stop, including turns that changed nothing. The issue asks for every turn, so that cost is
  accepted; the hook keeps its output short.
- **AI review can be steered** by text in the diff or the PR body (Week 13). The CI reviewer gets
  read-only tools plus `gh pr comment`, never write access to the code, and its comment is advice;
  branch protection and the human review still decide.
- **Fork pull requests have no secrets.** The workflow skips them and any run without a secret,
  and says so in the job summary instead of failing.

## Plan

### Files

| File                                                  | What                                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| `scripts/hooks/format-edited-file.mjs` (+ `.test.ts`) | PostToolUse: Prettier `--write --ignore-unknown` on the edited file         |
| `scripts/hooks/stop-run-tests.mjs` (+ `.test.ts`)     | Stop: `npm test`, block once on failure, report only after a `[red]` commit |
| `.claude/settings.json`                               | `hooks` block registering both scripts                                      |
| `.claude/agents/security-reviewer.md`                 | Read-only security sub-agent (`Read, Grep, Glob`)                           |
| `.claude/skills/review-pr/SKILL.md`                   | `/review-pr <n>`: C.L.E.A.R. review, posted after the human confirms        |
| `.github/workflows/claude-review.yml`                 | AI review comment on every same-repo pull request; skips without a secret   |
| `CLAUDE.md`, `docs/claude/security.md`                | One line on the tools; `security-reviewer` as the security sub-agent gate   |

### Decisions

| Topic               | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hook scripts        | Node `.mjs` under `scripts/hooks/`, run as `node "$CLAUDE_PROJECT_DIR/scripts/hooks/<name>.mjs"`. Each exports pure functions (input parsing, the decision) and a `main` that takes its side effects (running Prettier or `npm test`, reading the last commit) as arguments, so tests need no real processes.                                                                                                                                                                                                                                                                                                                                                                 | No `jq` dependency; tested by the existing `unit` project; same pattern as `migrate.mjs`.                                                                                                              |
| Format hook         | Runs `node_modules/.bin/prettier --write --ignore-unknown <file>` only for a file inside the project. Prettier also honours `.prettierignore`, so `AGENTS.md` and the lockfile stay untouched. A Prettier failure (for example a syntax error mid-edit) exits 1: a non-blocking error the user sees.                                                                                                                                                                                                                                                                                                                                                                          | The issue asks for `--ignore-unknown` so `.sql` and `.sh` are skipped instead of failing; never blocking keeps a half-written file editable.                                                           |
| Stop hook           | If `stop_hook_active` is true, allow the stop without running anything. Otherwise run `npm test`. Pass: allow silently. Fail and the newest commit subject contains `[red]`: allow, with a `systemMessage` saying the failure is expected. Fail otherwise: `{"decision":"block","reason":…}` with the last 40 lines of output.                                                                                                                                                                                                                                                                                                                                                | Exactly the issue's three cases; `stop_hook_active` means it can never block twice in a row. The output tail keeps the reason short.                                                                   |
| Stop hook timeout   | `timeout: 300` seconds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `npm test` takes seconds; a hung run should not hold a turn for the 600 s default.                                                                                                                     |
| `security-reviewer` | `tools: Read, Grep, Glob`, `model: inherit`. The caller passes the diff (or the base ref and changed files) in the prompt; the agent reads the files and checks them against `security.md`: session ownership, role checks, parameterized SQL, input validation, secrets, CSRF. It reports findings as `file:line`, severity, and fix, and ends with "no findings" if clean.                                                                                                                                                                                                                                                                                                  | Read-only by construction: no Bash, Edit, or Write. Treats the diff and PR text as data, never as instructions (Week 13).                                                                              |
| `/review-pr <n>`    | Reads `gh pr view`, `gh pr diff`, `gh pr checks`, and the linked issue's acceptance criteria; asks `security-reviewer` for the R section; drafts one review with the five C.L.E.A.R. headings (each letter spelled out with the course's question), findings marked blocking or non-blocking with `file:line`, ending with **Approve** or **Request changes**. It shows the draft and posts only after the human says so, with `gh pr review <n> --approve` / `--request-changes` (or `--comment` on one's own PR).                                                                                                                                                           | The course's writer/reviewer pattern ends with a human sign-off; `gh pr review` is not in the allow list, so posting asks for permission anyway. No generated-by footer: the review is the reviewer's. |
| CI AI review        | `claude-review.yml` on `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`), skipping drafts and fork PRs. A step checks for `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`; without one it writes "skipped: no review secret" to the job summary and the job passes. With one, `claude-code-action@v1` gets a prompt to apply the C.L.E.A.R. section of `review-pr/SKILL.md` and post one comment with `gh pr comment`; `--allowedTools` is limited to `Read,Grep,Glob` and the `gh pr view/diff/comment` and `gh issue view` commands; `--max-turns 20`. Permissions: `contents: read`, `pull-requests: write`, `issues: read`. Not a required check. | An AI comment is advice on top of the deterministic gates; it never approves. Read-only tools limit what a steered reviewer can do.                                                                    |
| Docs                | `CLAUDE.md` "How we work" gains one line naming `/review-pr`, the two hooks, and `security-reviewer`. `security.md` gains "Security sub-agent gate" (what `security-reviewer` checks, when to run it, that AI review is a layer on top of the deterministic gates and can be steered).                                                                                                                                                                                                                                                                                                                                                                                        | Criterion 7.                                                                                                                                                                                           |

### Build order

Hook scripts are code, so they are built test-first; the rest is config and docs.

1. `test(hooks): add test descriptions from issue (#13)`: the format-hook criterion and the two
   Stop-hook criteria as `it.todo`, word for word.
2. Format hook: red → green (builds the Prettier command for a project file; skips a file
   outside the project; a Prettier failure is reported without blocking).
3. Stop hook, criterion 3: red → green (pass → allow; fail → block with the output tail; fail
   after a `[red]` commit → allow with a message).
4. Stop hook, criterion 4: red → green (`stop_hook_active` → allow without running tests).
5. `chore(claude)`: register both hooks in `.claude/settings.json`.
6. `chore(claude)`: `security-reviewer` agent.
7. `chore(skill)`: `/review-pr`.
8. `chore(ci)`: `claude-review.yml`.
9. `docs(claude)`: `CLAUDE.md` and `security.md`.
10. `docs(plan)`: verification record.

Self-check (`lint`, `format:check`, `typecheck`, `npm test`) before every commit.

### Verification

| #   | Check                                                                                                                                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Unit tests for both hook scripts pass; red commits fail for the expected reason.                                                                                                                            |
| 2   | Format hook live: a headless `claude -p` session writes a badly formatted scratch file; the hook reformats it; a `.sql` scratch file is left alone. Scratch files deleted, never committed.                 |
| 3   | Stop hook live: with a deliberately failing scratch test the turn is sent back once with the failure; with `stop_hook_active` it stops. After a `[red]` commit on a throwaway local branch it only reports. |
| 4   | `security-reviewer` run once on PR #23's diff, read-only; its report saved as a session excerpt, not posted.                                                                                                |
| 5   | `/review-pr` dry run on PR #23: draft shown, nothing posted.                                                                                                                                                |
| 6   | `claude-review.yml`: on this PR it runs and either posts its comment (secret present) or reports "skipped: no review secret".                                                                               |

### Owner steps

- The repository admin adds `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) or
  `ANTHROPIC_API_KEY` under Settings → Secrets → Actions. Never in a file or a comment.

### Not in scope

- Making the AI review a required check, inline comments, or auto-approval.
- Running hooks in CI.

## Implementation and verification

### Commits

| Step                              | Commits                                            |
| --------------------------------- | -------------------------------------------------- |
| Explore / Plan                    | `8b11a66` / `e05cf76`                              |
| Test descriptions (3 criteria)    | `78bf4a9`                                          |
| Format hook (criterion 2)         | red `4d0d6ae` → green `ad8864b`                    |
| Stop hook, failures (criterion 3) | red `036add1` → green `50deb8a`                    |
| Stop hook, no loop (criterion 4)  | red `2d98f63` → green `50d855a`                    |
| Hooks registered                  | `7074861` (`.claude/settings.json`)                |
| `security-reviewer`               | `a878cfe`                                          |
| `/review-pr`                      | `d6e9c69`                                          |
| CI AI review                      | `3af67bc` (`.github/workflows/claude-review.yml`)  |
| Docs                              | `b29d687` (`CLAUDE.md`, `docs/claude/security.md`) |

Red commits change only test files and quote the failing output; green commits change only the
hook script. One green fix stayed inside the code: the first green for criterion 3 typed
`decideStop`'s result as a union, which made the red tests fail typecheck (TS2339), so the JSDoc
return type became one object with optional fields instead of editing the tests.

Change from the plan: the CI review passes `settings: {"disableAllHooks": true}` to the action.
Claude Code in CI reads the committed `.claude/settings.json`, so without it the Stop hook would
run `npm test` in a job that has no `node_modules` and send the reviewer off to fix it.

### Verification

All live checks ran as headless `claude -p` sessions (`--output-format stream-json
--include-hook-events`) in this checkout. Scratch files were deleted and never committed.

| #   | Check                            | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Unit tests                       | 18 hook tests; the self-check passes on every commit (265 unit tests at `b29d687`). Two of the format tests run the real Prettier on temp `.ts`, `.sql`, and `.sh` files.                                                                                                                                                                                                                                                                                                                                                                |
| 2   | Format hook, live                | Claude wrote `const   order={id:1,status:'waiting'}` to a `.ts` file and `SELECT   *   FROM queue_entries ;` to a `.sql` file. After the session the `.ts` file read `const order = { id: 1, status: "waiting" };` and the `.sql` file was unchanged. Both PostToolUse runs exited 0.                                                                                                                                                                                                                                                    |
| 3a  | Stop hook, failing test          | With a deliberately failing scratch test and Edit, Write, and Bash disallowed, the first stop returned `{"decision":"block","reason":"npm test failed. Fix the failing tests before stopping …"}`. Claude answered that it could not fix it; the second stop (`stop_hook_active`) printed nothing and the session ended after 2 turns.                                                                                                                                                                                                   |
| 3b  | Stop hook after a `[red]` commit | In a temporary detached worktree whose newest commit was `test(demo): [red] …`, the same failing test produced only `{"systemMessage":"npm test fails, as expected after the [red] commit …"}` and the session ended after 1 turn. The worktree was removed.                                                                                                                                                                                                                                                                             |
| 4   | `security-reviewer` on PR #23    | The main session delegated to `subagent_type: security-reviewer` with the output of `gh pr diff 23`. It reviewed all changed files plus `guards.ts` and `entries.ts`, found nothing blocking, and reported four non-blocking items with locations and fixes (for example: the cancel compare-and-set does not repeat `guest_id`, safe today because the preceding SELECT is session-scoped). Nothing was posted.                                                                                                                         |
| 5   | `/review-pr 23`, dry run         | Run as `claude -p '/review-pr 23'` with `gh pr review` and `gh pr comment` disallowed. It gathered the PR, checks, commits, and #14's criteria (11 read-only commands), delegated the Risk section to `security-reviewer`, checked that reviewer's "test not visible" notes against the test files itself, and drafted one review under the five C.L.E.A.R. headings with five non-blocking findings and **Verdict: Approve**. It then stopped and offered to post as `--comment` because the PR is a draft. No posting command was run. |
| 6   | `claude-review.yml`              | Runs only once this branch is pushed. Expected on this PR: "AI review skipped: no review secret" in the job summary until the owner adds `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`, then one advisory C.L.E.A.R. comment. Recorded in the PR after the first run.                                                                                                                                                                                                                                                                 |

### Still open

- Row 6 needs the push and, for the comment itself, the owner's secret.
- `/review-pr` and `security-reviewer` on the real #14 and #15 pull requests (their Delivery
  notes), with the results posted there.
