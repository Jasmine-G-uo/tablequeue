---
name: tdd-issue
description: "Build a TableQueue issue test-first - criteria to it.todo, one red/green/refactor commit cycle per criterion (optionally up to a given criterion), self-check before each commit, stop before push/PR."
disable-model-invocation: true
argument-hint: <issue-number> [last-criterion]
---

# /tdd-issue: build one issue test-first

Arguments: `$ARGUMENTS`. The first is the GitHub issue number, `<n>` below. An optional second is
the last criterion to build, `<k>`: `/tdd-issue 14 7` builds criteria 1–7 of #14 and stops.
Without `<k>`, build every criterion. If no argument was given, ask for the issue number and stop.
Do nothing else.

Carry issue #`<n>` from its acceptance criteria to local red → green (→ refactor) commits, one
criterion at a time, then stop for the human. The rules come from `docs/claude/testing.md`,
`conventions.md`, and `workflow.md`. This skill makes them step by step.

## Stop point (overrides CLAUDE.md while this skill runs)

`CLAUDE.md` allows pushing feature branches and opening PRs. **While this skill runs, that line
does not apply:** make no change on GitHub (no push, PR, comment, or issue/checkbox edit) until
the human says so. Everything stays in local commits so the human sees each step first.

## 0. Before starting (stop and report if a check fails and no fix is given here)

1. `gh issue view <n>`: read every acceptance criterion, every PRD / plan section it cites, and
   the **Delivery** notes. Delivery notes are constraints on how the criteria are met (a required
   check, a test setup, what later issues need).
2. The branch matches `<type>/<n>-<slug>` for this issue (`feature/`, `fix/`, `chore/`, `docs/`)
   and is not `main`; stacked on another feature branch is fine. If a worktree tool named it
   differently (for example `<user>/<n>-<slug>`), create the right one from `HEAD`
   (`git switch -c <type>/<n>-<slug>`) and say so. Never rename or delete the other branch.
3. `git status` is clean. If the **only** change is `package-lock.json` (a worktree tool ran
   `npm install` with another npm version), run `git checkout -- package-lock.json`, then
   `npx npm@11.19.1 ci`, and check again. Any other change is a stop.
4. The plan exists, `docs/plans/<n>-<slug>.md` (or, for a pure domain module, its section of
   `docs/plan.md`), with its `docs(explore)` and `docs(plan)` commits in `git log`, and for each
   criterion it names the test file(s), unit or integration, and the expected red reason. If any
   of that is missing, stop: Explore and Plan come first. Where they apply, the plan also lists
   expected first-run passes with their mutants, supporting code that no criterion names, new
   dependencies, and defensive branches it accepts without a test; a plan without such a list
   simply has none.
5. Every criterion can become a failing test. If one is too vague, stop and ask; do not
   reinterpret it. A criterion that is not in the issue (for example one added in plan review)
   gets no todo: stop until the owner adds it to the issue.
6. If any criterion needs the database: `docker ps --filter publish=5433` shows the running
   container (this works from any worktree), and `test -f .env.local` passes (never open it). If
   `.env.local` is missing, stop: the human creates it, or approves passing the public local URLs
   from `.env.example` inline.
7. The self-check passes before you start. A check that cannot start (a missing native binding,
   no database) is a stop, not a pass.

## 1. Descriptions

Write one `it.todo` for **every** criterion, even when `<k>` is given, in the file where its test
will live (`foo.test.ts` unit, `foo.integration.test.ts` database). A criterion spread over
several files gets its todo in the first file the plan names; the other files use the same text
as a `describe` title.

The todo text is the criterion with **only** these changes:

- remove the leading `- [ ] `;
- join a multi-line criterion into one line;
- escape `"` and `\` for the string literal.

Everything else stays, including `**` and backticks. Before committing, check that every todo
string equals its criterion after those changes (for example a `grep -F` count against the issue
text). Commit alone: `test(<scope>): add test descriptions from issue (#n)`, with the plan's main
module as the scope.

## 2. Red (one criterion at a time, in issue order)

1. Turn that criterion's todo into real tests. Change only test files: `*.test.ts(x)`,
   `*.integration.test.ts`, and helpers under `test/`. A component test starts with
   `// @vitest-environment jsdom`.
2. Run just that file (`npx vitest run --project unit <file>` or `--project integration`) and
   read the output.
3. It must fail **for the expected reason**: a missing export, a wrong value, a missing table. A
   syntax error, a typo, or an unreachable database does not count. Fix the test and rerun.
4. If it passes on the first run: when the plan lists it as an expected first-run pass, read
   `.claude/skills/tdd-issue/first-run-pass.md` and follow it (mutants, restore, a `pin` commit
   instead of red and green). Otherwise stop and report: the behavior already exists or the test
   checks nothing.
5. Commit `test(<scope>): [red] <behavior> (#n)`. The body says why and quotes the failure (see
   the self-check).

## 3. Green

Write the minimum code that makes that test pass. Change no test file. Commit
`feat(<scope>): [green] <behavior> (#n)`.

- Supporting code the plan names (a config reader, wiring, a shared helper) goes in with the first
  criterion that needs it, or in its own `chore(<scope>)` commit when the plan says so.
- A new module under `src/lib/` gets its coverage threshold line in `vitest.config.mts` in its
  first green commit.
- If this step edits a migration that has already run on the test database, reset it first
  (`.claude/skills/tdd-issue/database.md`) and say so in the body.
- A criterion that names a document ("plan §2.3 records …") gets a `docs(<scope>)` commit right
  after its green commit.

## 4. Refactor (only when there is something worth improving)

Keep every test green and change no test behavior. Commit `refactor(<scope>): <what> (#n)`. Then
go back to step 2 for the next criterion, or stop after criterion `<k>`.

## Self-check before every commit

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

Read the output every time; a passing `npm test` alone is not enough, because Vitest does not
typecheck. Also run:

- `npm run test:integration` before every commit, if the branch touches the database or auth;
- `npm run test:coverage` for green, pin, and refactor commits in a module with a threshold;
- the test file once with `TZ=UTC` (or any zone other than the machine's) before the green or pin
  commit of code that depends on a time zone or locale. The machine may run in the zone the
  criteria use, which hides the bug.

What may fail:

- **Descriptions, green, pin, refactor commits:** every command passes.
- **Red commits:** lint and format pass. In typecheck and tests, the only failures are the new
  test's expected ones; for a database criterion that is `npm run test:integration`, and
  `npm test` still passes. The commit body names each failing command and why, with the key
  lines, for example:

  ```text
  typecheck: TS2307 Cannot find module './service-day'
  test: TypeError: serviceDayFor is not a function (3 failed | 40 passed)
  ```

## Committing

- Stage files by name (`git add src/lib/x.ts src/lib/x.test.ts`). Never `git add -A`,
  `git add .`, or `git commit -a`.
- Use the formats above (`conventions.md`), with a body that says **why**, ending with the
  attribution trailer the session provides. Do not invent a model name. The scope is the module
  of the files the commit changes.
- One commit per step. The only rewrite allowed is the message of the newest local, unpushed
  commit (`git commit --amend`, same tree); say so in the report.
- If the shell check rejects a commit message, write it to a scratchpad file and use
  `git commit -F <file>`.
- If a new dependency seems needed and the plan did not settle it, stop and ask the human first
  (supply chain). Once approved, install it with `npx npm@11.19.1 install <pkg>` (`workflow.md`)
  and commit the lockfile with it.

## Database

Read `.claude/skills/tdd-issue/database.md` before the first integration criterion: how to reset
the test database after a migration edit, and when the read-only MCP checks are required. Never
reset the dev database.

## Shell commands

Every part of a Bash command must be an allowed command; `&&` and `;` chains of allowed commands
are fine. These parts were denied in earlier runs, so avoid them: `$` in a filter
(`grep -v "^$"`, `sed -n '/x/,$p'`), `$?`, `$(…)` in a redirect, shell loops, heredocs that write
files, braces with quotes inside a commit message, and `git restore`. Instead: repeat a test with
`npx vitest run … --repeats=<n>`, restore a file with `git checkout -- <file>`, read files with
the Read tool.

## Never

- Never weaken, skip, or delete a test: no `.skip`, `.only`, turning a test back into a todo,
  loosened assertions, lowered coverage thresholds, or changed CI checks.
- Never write implementation code before a failing test for it is committed.
- Never read, print, or `cat` `.env` / `.env.local` or any secret. New app variables go into
  `.env.example`.
- Never edit `.mcp.json`, `db/dbhub.toml`, or `.claude/settings.json`. DBHub hot-reloads its
  config, so an edit could switch read-only off.
- Never run a bare `npm install`.
- Never add behavior that the criteria, the Delivery notes, and the plan do not ask for.
  Exporting what the issue's Goal says later issues build on is not added behavior. A defensive
  branch with no reliable test is allowed only if the plan lists it, and its commit body says so.

## When to stop and ask

Stop, explain what happened, and wait when:

- a criterion is vague, or a criterion is not in the issue;
- a red test fails for the wrong reason even after one fix;
- a new test passes on its first run and the plan did not list it, or a mutant survives;
- a check fails, or cannot start, for a reason unrelated to the current step;
- the database is not running or not configured;
- a tool is missing, or a command needs a permission the run does not have;
- two rules conflict.

## Expected behavior and final report

While working, show one commit per step and a one-line status after each criterion, for example
`criterion 3/9 Service day: red a1b2c3d, green d4e5f6a, no refactor: nothing to simplify`. Name the
refactor commit, or say `no refactor: <reason>`. Report every change the plan did not name.

After the last criterion:

1. Add the criteria → red / green / refactor SHA table to `docs/plans/<n>-<slug>.md`, in the
   format of `docs/plans/3-queue-domain.md`. Run the self-check and commit it as
   `docs(plan): record TDD commits (#n)`.
2. Print the same table, the last self-check result, and anything left open.

After criterion `<k>` when it is not the last (a partial run): write no table. Print the commits
so far, mark the report **partial**, list the criteria left, and name any security criterion
still open (an access or ownership check), because the branch must not ship before it.

In both cases, say where the evidence is (the commits, the plan's table, and for a headless run
the session log), then stop. Do not push. Say that the next step is review, then push and open
the PR.

## Running headless

`claude -p "/tdd-issue <n> [<k>]" --permission-mode acceptEdits --mcp-config .mcp.json`, with
`--allowedTools` for every command this skill may need that the project's allow rules do not
cover, for example:

```bash
--allowedTools "Bash(docker ps:*)" "Bash(test -f .env.local)" \
  "Bash(npx npm@11.19.1 ci)" "Bash(npx npm@11.19.1 install:*)" \
  "Bash(TZ=UTC npx vitest:*)" \
  "Bash(docker exec <container> psql -U tablequeue -d tablequeue_test:*)" \
  "mcp__tablequeue-db__search_objects" "mcp__tablequeue-db__execute_sql"
```

Leave out what the plan does not need (the `install` rule only after the human approved the
dependency, the `psql` rule only for a migration edit). Take `<container>` from
`docker ps --filter publish=5433`; it depends on the clone's folder (`tablequeue-db-1` for a
default clone). Keep `-d tablequeue_test` in the rule: the reset in `database.md` touches only the
test database, and a bare `docker exec <container> psql:*` would be a superuser shell on both. In
an interactive run, approve each of these when asked instead. To continue after a stop, run
`claude -p --resume <session-id> "<answer>"`.
