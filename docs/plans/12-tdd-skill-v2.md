# #12 `/tdd-issue` v2 and HW5 records (pull request 2)

- Issue: #12 (HW5) · This plan covers **pull request 2 only** (skill v2 and HW5 records). Pull
  request 1 (skill v1 and MCP) is planned in [12-tdd-skill.md](12-tdd-skill.md).
- Branch: `chore/12-tdd-skill-v2`, stacked on `chore/12-tdd-skill-v1` (PR #18); it retargets
  `main` once #18 merges.
- Inputs: the v1 skill (`.claude/skills/tdd-issue/SKILL.md`), task 1 (#9, PR #19), task 2 (#14,
  first criteria, in progress in its own worktree), and the notes kept while using v1.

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

| Evidence                        | What it holds                                                                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Task 1 session logs (2 files)   | Headless `claude -p "/tdd-issue 9"` (stream-json): 60 turns, ~7.3 min, stopped at criterion 5; then `--resume` with "proceed per plan": 86 turns, ~11.3 min, to the final report |
| Task 1 notes (30 items)         | Problems with v1 found while planning and running #9                                                                                                                             |
| Task 1 MCP demonstration        | The four `tablequeue-db` calls after `003_queue.sql` was applied, with full results                                                                                              |
| Task 2 notes (10 items so far)  | Problems with v1 found while planning #14; the run itself is still going                                                                                                         |
| PR 1 verification outputs       | `claude mcp get`, read-only probe, override, config-protection, no-argument run, comprehension check, secret scan                                                                |
| Screenshots (taken for this PR) | See "Screenshots taken" below                                                                                                                                                    |

### What task 1 showed

The run itself followed v1 closely: the descriptions commit, then red → green per criterion with
the failing output quoted in each red body, the full self-check (integration included) before
every commit, files staged by name, nothing pushed, and the final table in the plan file. The stop
rule fired once, correctly, when criterion 5 passed on its first run, and `--resume` continued the
same session.

The problems were around the cycle, not in it. Grouped, with the note numbers (T1 = #9, T2 = #14):

| Group                         | Notes                            | Seen in                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Preconditions, environment | T1 1, 2, 4, 5, 14, 15, 19 · T2 8 | Branch named `<user>/<n>-…` by the worktree tool (both tasks); lockfile rewritten by a global npm 11.6.1 install (#9, #12 v1, #14, and again in this worktree); no DB check that works from a second worktree; `.env.local` rule stricter than `mcp.md` |
| B. Scope of an issue          | T1 3, 18, 20, 29 · T2 2          | Delivery notes that add requirements; a criterion added by plan review; helpers others will build on; supporting code no criterion names; an unplanned doc edit                                                                                         |
| C. Test files and todos       | T1 9, 12 · T2 1, 5, 6, 9         | One criterion across several test files; helpers in `test/`; the jsdom opt-in; commit scope across modules; `**` in todo text                                                                                                                           |
| D. First-run passes           | T1 7, 17, 26 · T2 4              | Two in #9 (criteria 5, 6), three predicted in #14 (criteria 5, 6, 11). v1 can only stop; the mutation-check procedure was invented in #9's plan review                                                                                                  |
| E. Database and migrations    | T1 6, 8, 13, 22, 24, 25          | One migration edited by several green steps (test DB must be reset); red bodies for DB criteria; MCP check required by the issue, "optional" in the skill; partial index `WHERE` only visible through SQL                                               |
| F. Self-check and coverage    | T1 11, 15, 27 · T2 10            | A new module had no coverage line until the end; the gate then found dead code; unclear when to run integration                                                                                                                                         |
| G. Docs parts of a criterion  | T1 10                            | "plan §2.3 records that choice" had no commit form                                                                                                                                                                                                      |
| H. Tool friction              | T1 21, 22, 23, 30                | 8 Bash calls denied (compound commands, `git restore`, a `for` loop, `$?`); headless runs need `--mcp-config` and `--allowedTools`                                                                                                                      |
| I. Partial runs               | T2 3                             | HW5 task 2 builds only criteria 1–6 of #14; v1 always runs to the last criterion                                                                                                                                                                        |
| J. Evidence                   | T1 28                            | The agent thought the MCP results existed only in its chat; the stream-json log holds them                                                                                                                                                              |
| K. Dependencies               | T2 7                             | v1 correctly stops before a new dependency; the plan has to settle it before the run                                                                                                                                                                    |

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
- **`git worktree list` shows home paths and one personal branch prefix** (the IDE's own checkout
  of `main`), so the committed screenshot needs a redacted copy.

### Screenshots taken

Captured from interactive `claude` sessions started at this worktree's repo root. No tmux is
installed, so a small script drives `claude` in a pseudo-terminal, a Python terminal emulator
(`pyte`) records the screen, and headless Chrome renders it to PNG. The sessions changed no files.
Raw captures and the scripts stay outside the repo; redacted copies come into `docs/hw5/` in
the build phase.

| #   | Shows                                                                                      |
| --- | ------------------------------------------------------------------------------------------ |
| 01  | First start in a new worktree: the approval prompt for `tablequeue-db`                     |
| 02  | `/mcp`: `✔ tablequeue-db · 2 tools` under Project MCPs                                     |
| 03  | `/mcp` → tablequeue-db: `Status: ✔ connected`, the pinned DBHub command                    |
| 04  | The two tools, both marked `read-only`                                                     |
| 05  | `/` menu: `/tdd-issue` with its description                                                |
| 06  | `/tdd-issue ` typed: the `<issue-number>` hint                                             |
| 07  | `git worktree list`: `feature/14-guest-queue` and `chore/12-tdd-skill-v2` at the same time |
| 08  | An interactive read-only MCP query of `pg_indexes`, showing the partial index's `WHERE`    |
