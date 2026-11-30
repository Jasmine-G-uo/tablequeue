---
name: tdd-issue
description: "Build a TableQueue issue test-first - criteria to it.todo, one red/green/refactor commit cycle per criterion, self-check before each commit, stop before push/PR."
disable-model-invocation: true
argument-hint: <issue-number>
---

# /tdd-issue: build one issue test-first

Carry GitHub issue **#$ARGUMENTS** from its acceptance criteria to local red → green (→ refactor)
commits, one criterion at a time, then stop for the human. The rules come from
`docs/claude/testing.md`, `conventions.md`, and `workflow.md`. This skill makes them step by step.

If no issue number was given above, ask for it and stop. Do nothing else.

## Stop point (overrides CLAUDE.md while this skill runs)

`CLAUDE.md` allows pushing feature branches and opening PRs. **While this skill runs, that line
does not apply:** make no change on GitHub (no push, PR, comment, or issue/checkbox edit) until
the human says so. Everything stays in local commits so the human sees each step first.

## 0. Before starting (stop and report if any check fails)

1. `gh issue view <n>` (`<n>` here and below = `$ARGUMENTS`): read every acceptance criterion
   and every PRD / plan section it cites (`docs/PRD.md`, `docs/plan.md`).
2. The current branch matches `<type>/<n>-<slug>` for this issue (`feature/`, `fix/`, `chore/`,
   `docs/`) and is not `main`. A branch stacked on another feature branch is fine.
3. `git status` shows a clean working tree.
4. A plan exists: `docs/plans/<n>-<slug>.md`, or, for a pure domain module whose interface is
   already in `docs/plan.md`, that section. Otherwise stop: Explore and Plan come first.
5. Every criterion can become a failing test. If one is too vague, stop and ask. Do not
   reinterpret it.

## 1. Descriptions

Write one `it.todo` per criterion, in the test file(s) the plan names. Each todo goes in the file
where its test will live: `foo.test.ts` for unit tests, `foo.integration.test.ts` for database
tests.

The todo text is the criterion with **only** these changes:

- remove the leading `- [ ] `;
- join a multi-line criterion into one line;
- escape `"` and `\` for the string literal.

Everything else stays, including `**` and backticks.

Commit alone: `test(<scope>): add test descriptions from issue (#n)`.

## 2. Red (one criterion at a time, in issue order)

1. Turn that criterion's todo into real tests. Change only test files.
2. Run just that file (`npx vitest run --project unit <file>` or `--project integration`) and
   read the output.
3. It must fail **for the expected reason**: a missing export, a wrong value, a missing table. A
   syntax error, a typo, or an unreachable database does not count. Fix the test and rerun.
4. If it passes on the first run, stop and report: the behavior already exists or the test
   checks nothing.
5. Commit `test(<scope>): [red] <behavior> (#n)`. The body says why and quotes the failure (see
   the self-check).

## 3. Green

Write the minimum code that makes that test pass. Change no test file. Commit
`feat(<scope>): [green] <behavior> (#n)`.

## 4. Refactor (only when there is something worth improving)

Keep every test green and change no test behavior. Commit `refactor(<scope>): <what> (#n)`. Then
go back to step 2 for the next criterion.

## Self-check before every commit

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

Add `npm run test:integration` when the change touches the database or auth. Read the output
every time; a passing `npm test` alone is not enough, because Vitest does not typecheck.

- **Descriptions, green, refactor commits:** every command passes.
- **Red commits:** lint and format pass. In typecheck and tests, the only failures are the new
  test's expected ones. The commit body names each failing command and why, with the key lines,
  for example:

  ```text
  typecheck: TS2307 Cannot find module './service-day'
  test: TypeError: serviceDayFor is not a function (3 failed | 40 passed)
  ```

## Committing

- Stage files by name (`git add src/lib/x.ts src/lib/x.test.ts`). Never `git add -A`,
  `git add .`, or `git commit -a`.
- Use the formats above (`conventions.md`), with a body that says **why**, ending with the
  attribution trailer the session provides. Do not invent a model name.
- One commit per step.
- If a new dependency seems needed, stop and ask the human first (supply chain). Once approved,
  install it with `npx npm@11.19.1 install <pkg>` (`workflow.md`) and commit the lockfile with it.

## Database checks (optional)

After a migration runs, `mcp__tablequeue-db__search_objects` and `mcp__tablequeue-db__execute_sql`
may be used to look at tables, keys, and indexes (`docs/claude/mcp.md`). They are read-only and
for looking only. If the server is not connected, skip this: it is never a blocker and never
replaces a test.

## Never

- Never weaken, skip, or delete a test: no `.skip`, `.only`, turning a test back into a todo,
  loosened assertions, lowered coverage thresholds, or changed CI checks.
- Never write implementation code before a failing test for it is committed.
- Never read, print, or `cat` `.env` / `.env.local` or any secret. New app variables go into
  `.env.example`.
- Never edit `.mcp.json`, `db/dbhub.toml`, or `.claude/settings.json`. DBHub hot-reloads its
  config, so an edit could switch read-only off.
- Never add behavior the criteria do not ask for.

## When to stop and ask

Stop, explain what happened, and wait when:

- a criterion is vague;
- a red test fails for the wrong reason even after one fix;
- a new test passes on its first run;
- a check fails for a reason unrelated to the current step;
- the database is not running or not configured. Check with `test -f .env.local`, never by
  opening it; if it is missing, the human sets it up;
- a tool is missing;
- two rules conflict.

## Expected behavior and final report

While working, show one commit per step and a one-line status after each criterion, for example
`criterion 3/9 Service day: red a1b2c3d, green d4e5f6a`.

After the last criterion:

1. Add the criteria → red / green / refactor SHA table to `docs/plans/<n>-<slug>.md`, in the
   format of `docs/plans/3-queue-domain.md`. Run the self-check and commit it as
   `docs(plan): record TDD commits (#n)`.
2. Print the same table, the last self-check result, and anything left open.
3. Stop. Do not push. Say that the next step is review, then push and open the PR.
