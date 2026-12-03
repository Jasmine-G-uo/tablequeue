# #12 `/tdd-issue` v2 and HW5 records (pull request 2)

- Issue: #12 (HW5) · This plan covers **pull request 2 only** (skill v2 and HW5 records). Pull
  request 1 (skill v1 and MCP) is planned in [12-tdd-skill.md](12-tdd-skill.md).
- Branch: `chore/12-tdd-skill-v2`, stacked on `chore/12-tdd-skill-v1` (PR #18); it retargets
  `main` once #18 merges.
- Inputs: the v1 skill (`.claude/skills/tdd-issue/SKILL.md`), task 1 (#9, PR #19), task 2 (#14,
  criteria 1–7, finished at `f1f6295` in its own worktree), and the notes kept while using v1.

## Explore findings

_Read-only exploration before any change. Sources: issue #12, the v1 skill, the PR 1 plan, the
#9 plan and PR #19, the two notes files, the two headless session logs of #9, the #14 plan, and
`git worktree list`._

### Pull request 2 criteria (issue #12)

1. `SKILL.md` is updated to v2 based on the problems seen in tasks 1 and 2;
   `.claude/skills/tdd-issue/v1.md` keeps the v1 text, and `.claude/skills/tdd-issue/CHANGELOG.md`
   explains what changed and why, linking the evidence.
2. `docs/hw5/` contains the retrospective (1–2 pages) answering HW5's three questions (how the
   skill changed the workflow and which tasks became easier; what the MCP integration enabled that
   wasn't possible before; what to build next), curated session-log excerpts of both tasks and
   the MCP demonstration, and the screenshots.
3. From the "use on real tasks" section: a screenshot of `git worktree list` showing #14 and
   `chore/12-tdd-skill-v2` open at the same time.

### Evidence that exists (outside the repo)

| Evidence                        | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task 1 session logs (2 files)   | Headless `claude -p "/tdd-issue 9" --permission-mode acceptEdits --mcp-config .mcp.json --allowedTools …` (stream-json; the granted tools were `docker exec project3-db-1 psql`, `test -f .env.local`, the two MCP tools, and in session 2 the `TZ=… npx vitest` runs): 60 turns, ~7.3 min, stopped at criterion 5; then `--resume` with a "proceed per plan" prompt that restated the plan's first-run-pass steps: 86 turns, ~11.3 min, to the final report                                               |
| Task 1 notes (30 items)         | Problems with v1 found while planning and running #9                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Task 1 MCP demonstration        | The four `tablequeue-db` calls after `003_queue.sql` was applied, with full results                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Task 2 notes (20 items)         | Problems with v1 found while planning and running #14                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Task 2 run (2 sessions)         | Headless `claude -p '/tdd-issue 14'` with the same flags plus extra `--allowedTools` (`git restore:*`, `docker exec project3-db-1 psql:*`, `grep:*`, `ls:*`, `docker ps:*`, `npx tsc:*`), `--disallowedTools 'Bash(git push:*)'`, and `--append-system-prompt` limiting it to criteria 1–7. Session 1: 109 turns, ~13 min, stopped at criterion 6 (predicted first-run pass); session 2: one resume message covering criteria 6 and 7, 16 turns, ~2 min, no denials, stopped after criterion 7 (`f1f6295`) |
| PR 1 verification outputs       | `claude mcp get`, read-only probe, override, config-protection, no-argument run, comprehension check, secret scan                                                                                                                                                                                                                                                                                                                                                                                          |
| Screenshots (taken for this PR) | See "Screenshots taken" below                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### What task 1 showed

The run itself followed v1 closely: the descriptions commit, then red → green per criterion with
the failing output quoted in each red body, the full self-check (integration included) before
every commit, files staged by name, nothing pushed, and the final table in the plan file. The stop
rule fired once, correctly, when criterion 5 passed on its first run, and `--resume` continued the
same session.

The problems were around the cycle, not in it. Grouped, with the note numbers (T1 = #9, T2 = #14):

| Group                         | Notes                            | Seen in                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. Preconditions, environment | T1 1, 2, 4, 5, 14, 15, 19 · T2 8 | Branch named `<user>/<n>-…` by the worktree tool (both tasks); lockfile rewritten by a global npm 11.6.1 install (#9, #12 v1, #14, and again in this worktree); no DB check that works from a second worktree; `.env.local` rule stricter than `mcp.md`                                                                                                                                                      |
| B. Scope of an issue          | T1 3, 18, 20, 29 · T2 2, 15      | Delivery notes that add requirements; a criterion added by plan review; helpers others will build on; supporting code no criterion names; an unplanned doc edit; a defensive branch with no reliable test                                                                                                                                                                                                    |
| C. Test files and todos       | T1 9, 12 · T2 1, 5, 6, 9, 12     | One criterion across several test files; helpers in `test/`; the jsdom opt-in; commit scope across modules; `**` in todo text; a script check that the todos match the issue verbatim                                                                                                                                                                                                                        |
| D. First-run passes           | T1 7, 16, 17, 26 · T2 4, 16, 18  | Two in #9 (criteria 5, 6); in #14 the plan predicted 5, 6, and 11, and 6 stopped the run; one resume message then covered 6 and 7 (T2 18). v1 can only stop; the mutation-check procedure was invented in #9's plan review. The machine runs in the criteria's time zone, so zone bugs pass locally (T1 16)                                                                                                  |
| E. Database and migrations    | T1 6, 8, 13, 22, 24, 25          | One migration edited by several green steps (test DB must be reset); red bodies for DB criteria; MCP check required by the issue, "optional" in the skill; partial index `WHERE` only visible through SQL                                                                                                                                                                                                    |
| F. Self-check and coverage    | T1 11, 15, 27 · T2 10            | A new module had no coverage line until the end; the gate then found dead code; unclear when to run integration                                                                                                                                                                                                                                                                                              |
| G. Docs parts of a criterion  | T1 10                            | "plan §2.3 records that choice" had no commit form                                                                                                                                                                                                                                                                                                                                                           |
| H. Tool friction              | T1 21, 22, 23, 30 · T2 13        | 8 Bash calls denied in #9 and 7 in #14's session 1. Each denial names the part that needs approval (`sed -n '/Failed Tests/,$p'`, `grep -v "^$"`, a `grep -E "…\|…"` filter, `echo … $?`, a `for` loop, a `cat > file` heredoc, `git restore`); `;` and `&&` chains of allowed commands ran fine, so T1 23's "did not match as a whole" is a misread. Headless runs need `--mcp-config` and `--allowedTools` |
| I. Partial runs               | T2 3, 11, 20                     | HW5 task 2 builds only criteria 1–7 of #14; v1 takes only the issue number and always runs to the last criterion, so the limit went through `--append-system-prompt`. A partial run can stop with a security criterion still open (`requireGuest` arrives with criterion 15)                                                                                                                                 |
| J. Evidence                   | T1 28 · T2 19                    | The agent thought the MCP results existed only in its chat; the stream-json log holds them. No criterion had a refactor, and the report did not say why (T2 19)                                                                                                                                                                                                                                              |
| K. Dependencies               | T2 7                             | v1 correctly stops before a new dependency; the plan has to settle it before the run                                                                                                                                                                                                                                                                                                                         |
| L. Commit hygiene             | T2 14                            | A green commit's message was amended (same tree) after the session found it inaccurate; v1 says "one commit per step" and is silent on amending                                                                                                                                                                                                                                                              |

### New findings from this worktree

- **Lockfile drift, fourth time.** The worktree tool's first `npm install` (npm 11.6.1) deleted
  144 `libc` lines from `package-lock.json` before this session did anything.
  `git checkout -- package-lock.json` followed by `npx npm@11.19.1 ci` fixed it. That command is
  covered by the `git checkout:*` allow rule (only `git checkout -- .` is denied), so v2 can name
  it, and the same command restores a file after a mutation check (T1 26).
- **The MCP approval is per worktree.** Each new worktree path is a new project for Claude Code,
  so `tablequeue-db` asks for approval again. The default option is "Continue without using this
  MCP server", and Esc rejects it; one rejected start needed `claude mcp reset-project-choices`.
  `mcp.md` already covers the reset, but not that every worktree asks again.
- **`git worktree list` shows home paths and one personal branch prefix** (the main checkout's workspace), so the committed screenshot needs a redacted copy.

### Screenshots taken

Captured from interactive `claude` sessions started at this worktree's repo root. No tmux is
installed, so a small script drives `claude` in a pseudo-terminal, a Python terminal emulator
(`pyte`) records the screen, and headless Chrome renders it to PNG inside an added window frame
with a title label. The sessions changed no files.
Raw captures and the scripts stay outside the repo; redacted copies come into `docs/hw5/` in
the build phase.

| #   | Shows                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | First start in a new worktree: the approval prompt for `tablequeue-db`                                                                                                  |
| 02  | `/mcp`: `✔ tablequeue-db · 2 tools` under Project MCPs                                                                                                                  |
| 03  | `/mcp` → tablequeue-db: `Status: ✔ connected`, the pinned DBHub command                                                                                                 |
| 04  | The two tools, both marked `read-only`                                                                                                                                  |
| 05  | `/` menu: `/tdd-issue` with its description                                                                                                                             |
| 06  | `/tdd-issue ` typed: the `<issue-number>` hint                                                                                                                          |
| 07  | `git worktree list`: `feature/14-guest-queue` and `chore/12-tdd-skill-v2` at the same time (13:59, seconds before task 2's run started; v2 still at its base `dca99e3`) |
| 08  | An interactive read-only MCP query of `pg_indexes`, showing the partial index's `WHERE`                                                                                 |

## Plan

### Decisions

| Topic                | Choice                                                                                                                                                                                                                                                  | Why                                                                                                                                                                                                                                                                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| When v2 is written   | After task 2's run ends and its notes are final. The plan, screenshots, MCP write-up, and task-1 excerpts come first                                                                                                                                    | The criterion says v2 is based on tasks 1 **and** 2; task 2 may add notes that change the groups below                                                                                                                                                                                                                                                          |
| v1 text              | `v1.md` is a byte-for-byte copy of v1 `SKILL.md` (frontmatter included), committed **before** `SKILL.md` changes                                                                                                                                        | "Keeps the v1 text"; committing the copy first makes `git diff` of the next commit show exactly what v2 changed. Only `SKILL.md` registers a skill, so `v1.md` adds no second `/tdd-issue`                                                                                                                                                                      |
| What v2 changes      | Only what the notes show went wrong or was improvised; each change cites a note. Groups A, B, C, D, E, F, G, H, I, J adopted (in part); see the table below                                                                                             | A v2 that answers observed problems, not imagined ones, is what HW5 asks ("what changed and why")                                                                                                                                                                                                                                                               |
| Stop point           | Unchanged: no GitHub change until the human says so                                                                                                                                                                                                     | It worked in task 1 (one correct stop, nothing pushed), and the issue asks the retrospective to explain the choice                                                                                                                                                                                                                                              |
| Size                 | `SKILL.md` stays under ~200 lines. If the first-run-pass and database procedures push it past that, they move to `first-run-pass.md` / `database.md` in the skill folder, named from `SKILL.md`                                                         | v1 was 143 lines; supporting files load only when a step needs them                                                                                                                                                                                                                                                                                             |
| Permissions          | No change to `.claude/settings.json` in this PR. v2 works inside the existing allow rules (`git checkout -- <file>`, `vitest --repeats`). For the test-database reset it says: ask the human, or grant the exact pattern with headless `--allowedTools` | Decided in plan review: an allow rule for `docker exec project3-db-1 psql:*` is a superuser shell on the dev **and** test databases, and the container name depends on the compose directory. The better fix is an `npm run db:reset-test` script that only touches `TEST_DATABASE_URL` (covered by `npm run:*`), in its own follow-up issue (not created here) |
| v2 on a real task    | v2 is exercised on #14 criteria 8–11 after the owner chooses the design; a "v2 in use" excerpt is added then. Until that run happens, the retrospective and the CHANGELOG say plainly that v2 is checked by comprehension only                          | "Tested on 2 real tasks" is met by the v1 runs that drove v2, but D, E, and I are the riskiest new rules; criterion 11 is a predicted first-run pass (D) and 8–11 is a partial run (I)                                                                                                                                                                          |
| Evidence in the repo | CHANGELOG links point to files in the repo (curated notes and excerpts in `docs/hw5/`) and to commit SHAs on GitHub, never to the evidence folder outside the repo                                                                                      | Reviewers and graders can only open what is pushed                                                                                                                                                                                                                                                                                                              |
| `mcp.md`             | Two small additions: every new worktree asks for approval again (Esc rejects), and `search_objects` does not show a partial index's `WHERE` at `detail_level` `summary` or `full` (checked both; use `pg_indexes`)                                      | Both were hit in practice; they belong to the MCP guide, not the skill                                                                                                                                                                                                                                                                                          |

### From notes to v2 changes

| Group                         | v2 change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Decision                                                                                                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Preconditions, environment | (1) Wrong branch name from a worktree tool: create `<type>/<n>-<slug>` from `HEAD` with `git switch -c`, report it, never rename or delete the other branch. (2) Only `package-lock.json` changed: `git checkout -- package-lock.json`, then `npx npm@11.19.1 ci`; never a bare `npm install`. (3) Database check that works from any worktree: `docker ps` shows the container publishing 5433. (4) Database config: `.env.local` exists **or** the human passes the public local `TEST_DATABASE_URL` / `DATABASE_URL` inline as in `mcp.md`. (5) A check that cannot start is a stop, not a pass. (6) The plan has its `docs(explore)` and `docs(plan)` commits and names, per criterion, the test file(s), unit or integration, and the expected red reason | Adopt all. (1) and (2) happened in both tasks, (2) four times                                                                                                                                                                                             |
| B. Scope                      | (1) The issue's Delivery notes are constraints on how the criteria are met. (2) Supporting code no criterion names is allowed when the plan names it: it goes with the first criterion that needs it, or in its own `chore(<scope>)` commit. (3) Exporting what the issue's Goal says later issues build on is not added behavior. (4) Report every change the plan did not name. (5) A criterion that is not in the issue gets no todo: stop until the owner adds it to the issue. (6) A defensive branch with no reliable test is allowed only if the plan lists it, and the commit body says so (T2 15)                                                                                                                                                     | Adopt all                                                                                                                                                                                                                                                 |
| C. Test files and todos       | (1) A criterion spread over several files: its `it.todo` goes in the first file the plan names; other files use the same text as a `describe` title (what #9 did for criterion 7). (2) Files under `test/` are test files, so helpers may change in a red commit. (3) Component tests need `// @vitest-environment jsdom`. (4) Commit scope = the module of the files the commit changes; the descriptions commit uses the plan's main module. (5) Before the descriptions commit, check that each todo string equals the issue's criterion after the three allowed changes (T2 12)                                                                                                                                                                            | Adopt (1)–(5). **Reject** dropping `**` from todo text (T1 12, T2 9): `testing.md` says the criteria go in unchanged, and the cost is cosmetic. The CHANGELOG records the rejection                                                                       |
| D. First-run passes           | (1) The plan lists each expected first-run pass with its mutants. (2) A listed pass is not a stop: run each mutant in the working tree only, restore with `git checkout -- <file>`, and commit the test as `test(<scope>): pin <behavior>, passes on first run (#n)` with each mutant and its failure in the body. (3) A mutant that survives (the test still passes) is a stop, and so is a pass the plan did not list. (4) For time-zone or locale code, run the test file once with a `TZ` other than the machine's (for example `TZ=UTC`) before its green or pin commit                                                                                                                                                                                   | Adopt. #9 stopped at its first predicted pass and needed a second session; #14 did the same at criterion 6. (4) answers T1 16: the machine runs in `America/Los_Angeles`, the criteria's zone. T2 16 (one "proceed" for several passes) is covered by (2) |
| E. Database and migrations    | (1) A migration file edited by an earlier green step: reset it in the **test** database only (drop its objects and delete its `schema_migrations` row), say so in the commit body. (2) For database criteria the red body quotes `npm run test:integration`; `npm test` must still pass. (3) "Database checks" become "required when the issue asks for them, otherwise optional"                                                                                                                                                                                                                                                                                                                                                                              | Adopt. (1) ran before four green commits in #9 and came from the plan, not the skill. The reset command needs `docker exec`, which is outside the allow rules (see Permissions)                                                                           |
| F. Self-check and coverage    | (1) A new module under `src/lib/` gets its coverage line in `vitest.config.mts` during its first green step. (2) Green and refactor steps in a module with a threshold also run `npm run test:coverage`. (3) If the branch touches the database or auth, run `npm run test:integration` before every commit                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Adopt. (1) and (2) would have caught #9's dead-code branch inside its cycle instead of after the last criterion                                                                                                                                           |
| G. Docs parts of a criterion  | A criterion that names a document gets a `docs(<scope>)` commit right after its green commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Adopt                                                                                                                                                                                                                                                     |
| H. Tool friction              | Every part of a Bash command must be an allowed command; chains of allowed commands with `;` or `&&` are fine. Avoid the parts that were denied: `$` in regex filters, `$?`, loops, heredocs that write files, `git restore`. Repeat tests with `vitest --repeats`; restore files with `git checkout -- <file>`. A "Running headless" note: `--permission-mode acceptEdits`, `--mcp-config .mcp.json`, `--allowedTools` for anything outside the allow rules, `--resume <id>` to continue after a stop                                                                                                                                                                                                                                                         | Adopt. The CHANGELOG quotes the real denied parts                                                                                                                                                                                                         |
| I. Partial runs               | An optional range or last criterion, for example `/tdd-issue 14 7`, stops after criterion 7 with the usual report, marked partial and without the final table; the report lists any security criterion still open (for example an access check) so the branch is not shipped before it (T2 20). The issue number then comes from the first positional argument (`$0` / `$ARGUMENTS[0]`), not `#$ARGUMENTS` (which would read "#14 7"); `argument-hint` becomes `<issue-number> [last-criterion]`, and the no-argument check is re-run                                                                                                                                                                                                                          | Adopt, after confirming the positional-argument syntax in Claude Code's docs. Evidence: #14's run needed `--append-system-prompt` to stop at criterion 7 (T2 11)                                                                                          |
| J. Evidence                   | The final report says where the run's evidence is: the commits, the plan's table, and, for a headless run, the session log. Each criterion's status line says either the refactor SHA or `no refactor: <reason>` (T2 19)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Adopt.                                                                                                                                                                                                                                                    |
| K. Dependencies               | The plan settles new dependencies before the run (part of A6); the mid-run stop stays                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Adopt (wording only)                                                                                                                                                                                                                                      |
| L. Commit hygiene             | Only the message of the newest local, unpushed commit may be amended (same tree), and the report says so                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Adopt                                                                                                                                                                                                                                                     |

Task 2 may add notes. Each new note either joins a group above (and its change) or gets a row of
its own, marked adopt or defer with a reason, before `SKILL.md` is written.

**Deferred to "what to build next" (retrospective):** hooks that enforce rules the skill can only
state (a `PreToolUse` hook that blocks a bare `npm install`, a `Stop` hook that runs the
self-check); an `npm run db:reset-test` script pinned to `TEST_DATABASE_URL`, in its own
follow-up issue (an allow rule for `docker exec … psql` is not planned, see Permissions);
a reviewer sub-agent invoked by the skill after the plan; a second skill for HW evidence
(curating excerpts and screenshots).

### Files

| File                                       | Change                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `docs/plans/12-tdd-skill-v2.md`            | This file                                                                                                    |
| `.claude/skills/tdd-issue/v1.md`           | New: copy of v1 `SKILL.md`                                                                                   |
| `.claude/skills/tdd-issue/SKILL.md`        | v2 (table above)                                                                                             |
| `.claude/skills/tdd-issue/CHANGELOG.md`    | New: v1 (what it was built for) and v2 (each change → why → evidence link), plus rejected and deferred items |
| `.claude/skills/tdd-issue/*.md` (optional) | Only if the size rule moves a procedure out of `SKILL.md`                                                    |
| `docs/claude/mcp.md`                       | The two additions above                                                                                      |
| `docs/hw5/…`                               | Structure below                                                                                              |

### `docs/hw5/` structure

| File                                                   | Content                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`                                            | Evidence index in the style of `docs/hw4/README.md`: HW5 Part 1 (skill v1 → v2, two tasks, logs), Part 2 (config, demonstrated workflow, setup docs), Part 3 (retrospective), and P3 parallel development, each linked to files and full-SHA commits                                                                                                                  |
| `retrospective.md`                                     | 1–2 pages (about 900–1,100 words), outline below                                                                                                                                                                                                                                                                                                                      |
| `task-1-session.md`                                    | Curated excerpts from the two #9 sessions, with annotations                                                                                                                                                                                                                                                                                                           |
| `task-2-session.md`                                    | Curated excerpts from the #14 run (after it ends), and later a "v2 in use" section from #14 criteria 8–11                                                                                                                                                                                                                                                             |
| `README.md` (method note)                              | "How the screenshots were made": real interactive Claude Code sessions in a pseudo-terminal, recorded by `pyte`, re-rendered as HTML and captured by headless Chrome; the window frame and title text are labels we added; 07 is rendered from a text file of the command's output; the only edits are `~` for the home directory and `<user>/` for one branch prefix |
| `mcp-demonstration.md`                                 | The workflow: setup in brief (links `docs/claude/mcp.md`), the four MCP calls from #9 with trimmed and reformatted results and what each confirmed, the interactive query, and what MCP cannot do (it looks; the tests prove)                                                                                                                                         |
| `skill-v1-notes-task-1.md`, `skill-v1-notes-task-2.md` | The findings from each task as a curated table (finding → v2 response), keeping the original note numbers as IDs so the CHANGELOG can cite each one; trivial notes merged, environment trivia left out                                                                                                                                                                |
| `screenshots/*.png`                                    | 01–08 above (redacted copies; 02–06 cropped to the dialog, without the account banner and usage meter), 09 a second `git worktree list` with both branches ahead of their bases, and 10 after v2: the `/` menu still showing a single `/tdd-issue`                                                                                                                    |

**Retrospective outline**

1. **What we built** (short): `/tdd-issue` v1 → v2 and the read-only DBHub MCP server, used on
   #9 and the first criteria of #14 while v2 was written in a parallel worktree.
2. **How the skill changed the workflow; which tasks became easier.** Easier: starting an issue
   (one command instead of re-explaining the TDD rules), consistent red/green commits with quoted
   failures, the self-check actually run before every commit, and the stop point leaving all
   work local for review. Measured: #9's nine criteria in two headless sessions (146 turns, about
   19 minutes). Harder or unchanged: the stop at a predicted first-run pass, permission prompts on
   compound commands, environment drift before step 0. Why the stop point is stricter than
   `CLAUDE.md`, and whether that was worth it.
3. **What the MCP integration enabled that wasn't possible before.** Checking the real schema
   from inside the agent loop (the host has no `psql`; `docker exec` needed extra permission),
   read-only by construction; it showed the partial index's `WHERE` clause, which the
   object-search tool did not. Before, looking at the schema was possible only through a
   write-capable superuser shell (`docker exec … psql`) granted per run; MCP made it read-only,
   structured, and part of the loop.
   Limits: it inspects, it does not prove; one shared local database across worktrees.
4. **v1 → v2 in one table** (the top changes, linking the CHANGELOG).
5. **What to build next:** the hooks, sub-agent, and skills listed under "Deferred".
6. **Status of v2:** comprehension-checked only, until the #14 criteria 8–11 run (then: what it
   showed).

**Excerpt selection, task 1** (quotes copied, not reworded; `…` marks a cut; each excerpt has an
annotation and the resulting commit):

1. The headless start with its full flags, and step 0 (preconditions, the `.env.local` existence
   check without reading it).
2. The descriptions commit (`47f9c75`): nine todos in four files.
3. Criterion 1 red → green (`dc552b6` → `35948df`): the expected failure, no reset on first apply.
4. Criterion 2 green with the test-database reset (`2945bd8`): the migration-edit problem (E).
5. Criterion 4 red (`355d54c`): typecheck and the test failing only on the missing module.
6. The MCP check after criterion 3 (summary here, full in `mcp-demonstration.md`).
7. The stop at criterion 5: session 1's final message, quoted in full.
8. The resume: mutants, the denied `git restore` and the hand restore (D, H), the pin commit
   (`3c92a37`), and the `TZ=UTC` / `TZ=Asia/Tokyo` runs.
9. Denied compound commands and how the session worked around them (`--repeats`).
10. The coverage gate finding dead code and the refactor (`6f332b0`).
11. Session 2's final report table.

Task 2's excerpts are chosen the same way once its run ends: the full invocation, said plainly to
be v1 plus an appended scope prompt (criteria 1–7, no styling) and extra tool grants; the step-0
result; one full criterion cycle; the stop at criterion 6 and the resume; and the final (partial)
report.

### Privacy

The repository is public. Committed excerpts, notes, and screenshots contain project content
only:

- No personal names, emails, or account names. The repository slug in GitHub links is kept, as
  in `docs/hw4/`. Personal branch prefixes become `<user>/`.
- Absolute paths become `<repo>` in excerpts (the `docs/hw4/session-log.md` convention) and `~` in
  screenshots. No `/Users/…` path is committed.
- Nothing about who did what or how long anyone spent, no personal preferences or environment
  trivia, and nothing from planning conversations outside the two tasks.
- Excerpts are not reworded. Assistant text that is not in English is given only as a marked
  English translation.
- Raw logs, raw screenshots, and the capture scripts stay outside the repo.
- The owner approves the exact list of excerpts, the screenshots (with their redactions), and the
  notes files before any of them is committed. Task 2's note 8 names an account-prefixed branch;
  the committed copy uses `<user>/`.

### Verification

1. `npm run lint && npm run format:check && npm run typecheck && npm test` before every commit
   (Prettier also checks the Markdown). No code changes, so integration tests are not needed.
2. `v1.md` is identical to v1 as merged: `git show <PR #18 head>:.claude/skills/tdd-issue/SKILL.md | diff - .claude/skills/tdd-issue/v1.md`
   prints nothing. The head is `dca99e3` today; re-check if #18 changes before it merges.
3. Every v2 change in the CHANGELOG cites a note or an excerpt, and every adopted row in the
   table above appears in `SKILL.md` (checked by reading both side by side).
4. **Comprehension check** (no commits), as in PR 1: one `claude -p` call per question, each
   starting "Read .claude/skills/tdd-issue/SKILL.md and answer only from it:". Questions: what to
   do when a predicted criterion passes on its first run; when the only change is
   `package-lock.json`; when a green step edits a migration that already ran; how to build only
   criteria 1–7; when a mutant survives; and what still may fail in a red commit's self-check. Wrong answers mean the
   wording is fixed before review.
5. `claude -p "/tdd-issue"` with no argument still asks for the issue number and stops, and
   `/tdd-issue 14 7` reads the issue as #14 (not "#14 7").
6. Interactive: the `/` menu shows exactly one `/tdd-issue` with its argument hint (screenshot 10).
7. Privacy scan over `docs/hw5/` and `.claude/skills/`: a case-insensitive `grep` for `/Users/`
   and for the team's personal and account names (the pattern is kept outside the repo, so the
   names are not committed here) finds nothing except `github.com/<owner>/tablequeue` links;
   screenshots are viewed one by one.
8. Every relative link in `docs/hw5/` and the CHANGELOG resolves to a file in the branch.
9. The retrospective is 1–2 pages (word count under ~1,100).

### Risks

| Risk                                                                        | Mitigation                                                                                                                                                                                 |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Task 2 finishes later than the rest, or changes the picture                 | Everything that does not depend on it is done first; v2 waits for its notes                                                                                                                |
| v2 grows too long and gets read less carefully                              | Size rule; procedures move to supporting files                                                                                                                                             |
| v2 is checked only by comprehension, not by a third real task before review | The comprehension check targets each new rule; v2 runs on #14 criteria 8–11 once the design is chosen, and until then the retrospective and CHANGELOG say it is comprehension-checked only |
| A rule in v2 needs a permission the settings do not grant (test-DB reset)   | Ask the human, or grant the exact pattern with headless `--allowedTools`; the lasting fix is the `db:reset-test` follow-up                                                                 |
| Excerpts leak a path or name                                                | Privacy rules above, the scan, and the owner's approval                                                                                                                                    |
| Screenshots look like OS screenshots but are re-rendered captures           | The README's method note and each caption say how they were made and what the redaction changed; raw captures stay outside the repo                                                        |

### Commit sequence

1. `docs(explore): findings for /tdd-issue v2 and HW5 records (#12)`
2. `docs(plan): plan for /tdd-issue v2 and HW5 records (#12)` (this section)
3. Plan-review fixes, if any: `docs(plan): address plan review round <k> (#12)`
4. `docs(hw5): add screenshots and the MCP demonstration (#12)` (after the owner approves the
   screenshots)
5. `docs(mcp): note per-worktree approval and partial-index lookup (#12)`
6. `docs(hw5): add task 1 session excerpts and v1 notes (#12)` (after the owner approves the
   excerpts and the notes)
7. `chore(skill): keep the v1 text of /tdd-issue in v1.md (#12)`
8. `chore(skill): /tdd-issue v2 from tasks 1 and 2 (#12)`
9. `docs(skill): changelog for /tdd-issue v1 → v2 (#12)`
10. `docs(hw5): add task 2 session excerpts and v1 notes (#12)`
11. `docs(hw5): retrospective and evidence index (#12)`
12. Later, after the #14 criteria 8–11 run: `docs(hw5): add the v2-in-use excerpt (#12)`
13. `docs(plan): record implementation and verification (#12)`
14. After the reviewer approves: push, open the PR with the template (phase → commit table, AI
    disclosure), `Closes #12` only if every criterion of the issue is met by then.

## Plan review (round 1)

Reviewer B requested changes (six small blocking items); all are fixed above.

| Item                                                                | Change                                                                                      |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| T1 note 16 (machine time zone) had no decision                      | Group D, change (4)                                                                         |
| Task 2 is criteria 1–7, scoped by an appended system prompt         | Numbers fixed; the run's flags in "Evidence"; group I cites it; task-2 excerpts disclose it |
| Task 1's start command was incomplete                               | Full flags in "Evidence" and in excerpt 1                                                   |
| "The only check was the integration tests" overstated the "before"  | Reworded: possible only through a write-capable superuser shell granted per run             |
| Screenshot method not disclosed in the repo                         | `docs/hw5/README.md` method note and captions                                               |
| Approval gate missing for screenshots and notes; T2 note 8's prefix | Privacy section and commit sequence; `<user>/` in the committed notes                       |

Nits taken: the MCP results are "trimmed and reformatted"; `search_objects` was checked at
`detail_level` `full` too before documenting the missing `WHERE`; group H names the real denied
parts; group I uses positional arguments; group D lists mutants per pass and stops on a surviving
mutant; the v1 diff uses PR #18's head; 02–06 are cropped; a second `git worktree list` (09) is
taken now and 07's caption gives its real timing. Decisions: the `docker exec` allow rule is
deferred in favor of a `db:reset-test` follow-up; v2 runs on #14 criteria 8–11 after the design is
chosen. Task 2's notes 11–20 joined groups B, C, D, H, I, J, and a new group L.

## Build review (rounds 2 and 3)

Round 2 found two blocking items, both fixed in `07c3fec`: the headless section did not list the
grants that v2's own commands need (`npx npm@11.19.1 ci`, `npx npm@11.19.1 install`, `TZ=UTC
npx vitest`), and step 0.4 stopped on optional plan lists. Its nits were taken: the pin form went
into `testing.md` (`9d14693`), and 05 and 06 were retaken with v2. A professional pass followed:
the notes became curated finding tables, non-English excerpts became marked translations, and
environment trivia was removed (`6931473`, `9ca7aa0`, `ae12f78`). Round 3 checked everything
against the HW5 and Project 3 assignments and issue #12. Its three fixes (the retrospective's
overclaim and length, and the wording of the denial reasons) and its nits (a `v2-checks.md`
record, CHANGELOG alignment, README links) went into the `docs/hw5` and CHANGELOG commits below.

## Implementation and verification (pull request 2)

| Step                                | Commits                                    |
| ----------------------------------- | ------------------------------------------ |
| Explore                             | `5563153`                                  |
| Plan and plan review                | `dedef08`, `b5c753b`, `6a51db0`            |
| v1 text kept                        | `8ce65f4`                                  |
| Skill v2                            | `1a81297`, review fix `07c3fec`            |
| CHANGELOG                           | `d6c7882`, `6931473`, `77f2bf7`            |
| `mcp.md`, `testing.md`, `CLAUDE.md` | `bb740d3`, `9d14693`, `9ca7aa0`            |
| Plan wording                        | `ae12f78`                                  |
| HW5 records                         | `8e3a31e`, `1c23003`, `3c5caac`, `ac302a1` |

Verification, as planned:

| #   | Check                                     | Result                                                                                                         |
| --- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 1   | Self-check before every commit            | Pass: lint, format check, typecheck, 201 unit tests. No code changed, so integration tests were not run        |
| 2   | `v1.md` against PR #18's head             | Identical to `SKILL.md` at `dca99e3`, still #18's head                                                         |
| 3   | Every adopted row appears in v2           | Checked by the reviewer against `SKILL.md`, `first-run-pass.md`, and `database.md`                             |
| 4   | Comprehension questions                   | 7 of 7 match v2 ([v2-checks.md](../hw5/jasmine-g-uo/v2-checks.md))                                             |
| 5   | No-argument run and argument substitution | Asks for the issue number and changes nothing; `$ARGUMENTS` / `$0` / `$1` behave as recorded in `v2-checks.md` |
| 6   | `/` menu                                  | One `/tdd-issue`, v2's description and hint (screenshots 05, 06)                                               |
| 7   | Privacy scan                              | Clean: no home paths or personal names; repository-slug links kept, as in `docs/hw4`                           |
| 8   | Relative links and anchors                | 0 broken (scripted), across the CHANGELOG, this plan, `CLAUDE.md`, and `docs/hw5`                              |
| 9   | Retrospective length                      | 989 words (after the first-person edit; 971 before)                                                            |

Differences from the plan:

- `SKILL.md` is 232 lines, over the ~200 target, with the first-run-pass and database procedures
  moved to supporting files as the size rule allowed; the rest is the headless grants example.
- v2 shows `$ARGUMENTS` and explains how to read it instead of embedding `$0`, because an argument
  that is not given stays as literal text.
- `CLAUDE.md` and `testing.md` gained a line each (v2's arguments, the pin form), which the plan had
  not listed.
- v2's first real run covered #14 criteria 8–16 (pull request #23), not 8–11, and is recorded in
  [task-3-v2-session.md](../hw5/jasmine-g-uo/task-3-v2-session.md).
- HW5 was confirmed as an individual assignment, so the records moved from `docs/hw5/` to
  `docs/hw5/jasmine-g-uo/` (with `git mv`), `docs/hw5/README.md` became an index of HW5 submissions,
  and the retrospective and README are written in the first person. The paths earlier in this file
  are the planned ones; the links point to the new folder.
