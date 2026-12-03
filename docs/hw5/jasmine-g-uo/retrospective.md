# HW5 retrospective: the `/tdd-issue` skill and the database MCP

## What I built

I gave TableQueue a project skill, `/tdd-issue <n> [k]`, that carries one GitHub issue from its
acceptance criteria to local red → green (→ refactor) commits, and a read-only PostgreSQL MCP
server (`tablequeue-db`, DBHub) connected to the local Docker database. I built v1 with Claude
Code, used it headless on two real issues (#9, the queue schema, all nine criteria; #14, the guest
queue, criteria 1–7), recorded 30 and 20 findings, and wrote v2 from them in a separate worktree
while #14 was being built ([07](screenshots/07-git-worktree-list.png),
[09](screenshots/09-git-worktree-list-later.png)). Claude Code agents drafted and reviewed the
files under my direction; I set the scope and approved every committed record, and my project
partner reviewed the PRs.

## How the skill changed the workflow, and which tasks became easier

**Starting an issue.** In Sprint 1 the TDD rules, commit formats, and self-check lived in
`testing.md` and `CLAUDE.md`, and each issue's prompt had to point the agent at them. Now one
command starts the run: the skill checks the branch, the clean tree, and the plan, then works
through the criteria. At a stop, the only input needed was the answer the plan had already
decided. That made it practical to run an issue in the background, from its own worktree, while
other work went on in another.

**A consistent TDD history.** #9 produced a descriptions commit, a red and a green commit for each
criterion with the failing output quoted in every red body, and the full self-check (integration
included) before every commit, in about 19 minutes over two sessions; #14's first seven criteria
took about 15. In Sprint 1, two green commits passed the tests but failed typecheck because only
`npm test` had run, and the fix came in a later commit
([`ea15225`](https://github.com/Jasmine-G-uo/tablequeue/commit/ea152255953617f7e4f87f1b37f5e1a615c2eec6)).
With the skill the full self-check is a step: in both tasks every green and pin commit came right
after a passing run of it.

**Review before anything leaves the machine.** The skill makes no change on GitHub until the human
says so, which is stricter than `CLAUDE.md`. Both runs ended with every commit local, a table of
commits, and a list of what the plan had not named, such as a one-word edit to `docs/plan.md` in
#9. For #9, a reviewer agent then read the whole branch before the first push. The cost is one
extra step per issue. I think it is worth keeping: the agent works unattended, and the stop point
is what lets a person check its work before it is public.

**What did not get easier.** Most problems were around the cycle, not in it:

- **Environment drift.** In four worktrees, an `npm install` run with a different npm version
  rewrote `package-lock.json` before step 0, and the generated branch names failed the skill's
  naming check. v1 could only stop.
- **Predicted first-run passes.** #9 criterion 5 and #14 criterion 6 passed on their first run, as
  their plans predicted. v1 stopped both runs, and each needed a second session only to be told
  "proceed per plan".
- **Permissions.** 15 Bash calls were denied across both tasks. Each cost a turn; none blocked.
- **Missing steps.** The test-database reset after a migration edit, the coverage line for a new
  module, and stopping after criterion 7 all came from the plans or an appended system prompt, not
  from the skill.

## What the MCP integration enabled

Before, the host had no `psql`, so the only way to look at the schema was `docker exec … psql`: a
write-capable superuser shell outside the allow rules, granted per run. #9's run granted it for the
test-database reset, and step 0 also used it to list the applied migrations.

With `tablequeue-db`, the inspection became read-only, structured, and part of the loop. After #9's
migration ran, the same session made four calls ([demonstration](mcp-demonstration.md)). They
confirmed the columns of `queue_entries`, the counter table's primary key, the unique queue number,
the party-size and status checks, and the one-active-entry index. They also exposed a limit of the
tool: `search_objects` lists that index as a plain unique index, and only a `pg_indexes` query
shows its `WHERE status IN ('waiting', 'called')`. The same query works interactively
([08](screenshots/08-mcp-query-interactive.png)). Writes are rejected by DBHub's SQL check and by a
read-only transaction, so the agent can look freely without being able to change data.

The limits are real. The MCP check looks; the integration tests prove that the constraints reject
bad rows. All worktrees share one local database, so the schema is whatever branch migrated last,
and approval is per worktree. #14's first criteria added no migration, so task 2 did not use it.

## From v1 to v2

v2 changes only what the two runs showed: it pins predicted first-run passes after the plan's
mutants fail, takes an optional last criterion with a partial report, fixes the environment drift
it used to stop on, and adds the steps the plans had to supply. Each change, its reason, and its
evidence are in the [CHANGELOG](../../../.claude/skills/tdd-issue/CHANGELOG.md). After
[comprehension questions](v2-checks.md), v2 built #14 criteria 8–16
([excerpts](task-3-v2-session.md)): the partial stop, the open security criteria, and the final
report worked as written, and the run found four gaps, such as the missing start criterion.

## What to build next

- **Hooks** for rules the skill can only state. #13 already plans a `PostToolUse` Prettier hook and
  a `Stop` hook that runs the tests; the v1 runs add a `PreToolUse` hook that blocks a bare
  `npm install`, the cause of the lockfile drift.
- **Sub-agents:** #13's `security-reviewer`, and a reviewer that `/tdd-issue` calls after the plan
  and before the final report, so review becomes part of the run.
- **A safer test-database reset:** an `npm run db:reset-test` script limited to
  `TEST_DATABASE_URL`, so the reset stops needing a superuser shell.
- **More skills:** one that curates session excerpts and screenshots for sprint records, and v3
  of `/tdd-issue` from v2's first real run.
