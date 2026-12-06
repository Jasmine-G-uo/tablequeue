# HW5 retrospective: the `/review-pr` skill and the Playwright MCP server

## What I built

For HW5 (issue #28) I used the `/review-pr` skill from #13 on real pull requests and improved it
from v1 to v2, and I connected the Playwright MCP server to the project. `/review-pr <n>` reviews
one PR with the course's C.L.E.A.R. framework against its issue's acceptance criteria. It asks the
read-only `security-reviewer` sub-agent for the Risk section and posts nothing until I confirm.
I ran v1 headless on two PRs: #23, my partner's guest-queue PR, and #27, my own quality-tools PR.
I checked every line reference and posted both reviews. Then I read the two session logs, wrote v2
from what went wrong, and ran v2 on #23 again and on #24. Playwright MCP was added with
`claude mcp add --scope project` and used to walk the guest flow in a real browser, next to the
team's read-only database MCP server. Claude Code agents ran the skill, drafted these records,
and checked them under my direction; I chose the PRs, decided what to post, and approved every
committed file.

## How the skill changed my workflow, and which tasks became easier

**A review now starts from one command instead of a checklist in my head.** Before the skill,
reviewing a partner's PR meant opening the diff, the issue, `testing.md`, and `security.md` side by
side and remembering to check commit order. `/review-pr 23` does that gathering, applies the
repository's meaning of each C.L.E.A.R. letter, and comes back with a draft in the agreed shape. On
#23, a 68-commit PR with 16 acceptance criteria, the draft took under two minutes. My job became
checking findings instead of finding them.

**The TDD-history check became cheap.** "Red commits change only tests, green commits only code"
is a rule nobody checks by hand on 68 commits. With v2 it is one `git log --name-only` call. On #24
that listing showed red commit `7e9a719` also changing `scripts/migrate.mjs` and
`vitest.config.mts`, which my own approval of that PR had missed.

**Security got a second reader on every PR.** The sub-agent found three workflow-hardening issues
in #27 that neither I nor my partner had raised: the persisted checkout token, the broad
`gh pr comment` permission, and plugins loaded from the PR head.

**The human gate made speed safe.** The skill drafts, then waits. In this HW I had already approved
posting, and I still read each draft and checked its nine line references against the PR head
before it went out. All of them were correct.

**Iterating on the skill was the real lesson.** v1 wrote good reviews but gathered its input
badly, and I only saw that by reading the logs. The security sub-agent once received a diff cut at
60 KB and saw no code. Three shell loops were refused by Claude Code's permission check, and the
skill read "changed files" from a working tree that was on another branch. It ignored earlier
reviews: on #27 it presented the CI AI review's finding as its own, and on #23 it dropped an item
my earlier comment had left pending. The project's Stop hook also ran `npm test` inside a read-only
review and pulled the reviewer into two unrelated bcrypt timeouts. v2 fixes the gathering and keeps
the review rules. On #24 it ran 17 turns with no refused calls and started from my earlier
approval. On an unchanged #23 it said "nothing has changed since your last review" and listed what
was still open, instead of writing a duplicate. The lesson: a skill's instructions about _how to
fetch_ matter as much as its instructions about _what to judge_, and the only way to find those
problems is to run the skill on real input and read the transcript.

## What MCP integration enabled that wasn't possible before

**Claude could finally see the app.** Before, Claude could read the guest UI's code and run its
component tests, but it could not see the page. With Playwright MCP it registered a guest, joined
the queue, and watched `/queue` change to "Your table is ready." and then to "You've been seated."
on its own, 2 and 4 seconds after each status change, without a reload. That checked US-03's
10-second polling end to end, which no component test with a fake timer proves.

**Two servers together closed the loop.** The browser did what a guest does, and the read-only
`tablequeue-db` server confirmed the row behind each step (number, status, timestamps) in the same
session. Until the staff side (#15) exists, "call" and "seat" are stood in for by one recorded
compare-and-set `UPDATE` each; DBHub's read-only mode correctly refused to be that writer.

**It found bugs the code review missed.** Both `/review-pr` runs read every changed file of #23 and
approved. The browser found that after seating, the `role="status"` live region still says "Your
table is ready…", and that `/queue` logs a Next.js `crypto.getRandomValues()` prerender error on
every render. Reading code and using the product catch different things.

**It gives #17 a head start.** Every `browser_*` call printed the Playwright code it ran, such as
`getByRole('button', { name: 'Join the waitlist' })`. The run ends with a table of locators and
waits that the #17 end-to-end test can use directly.

**Setup has failure modes worth writing down.** The first MCP run failed because DBHub's npx cache
was half-written ("Connection closed"). Headless runs skip project servers that were never
approved, so they need `--mcp-config .mcp.json`, and every git worktree asks for approval again.
All three are now in `docs/claude/mcp.md`.

## What I would build next

1. **A hook fix: skip the Stop hook when nothing changed.** The Stop hook should not run `npm test`
   in a session that edited no file. That one change to #13's hook, with its own red/green tests,
   would remove the noise for every read-only session (reviews, explorations, MCP runs) instead of
   each skill working around it.
2. **The #17 Playwright test, written from the MCP run.** Turn the locator table into
   `e2e/guest-staff.spec.ts`, add the staff half once #15 merges, and run it in CI against a built
   app with PostgreSQL.
3. **A `/review-pr` v3 with a browser step.** For PRs that change `src/app/`, have the reviewer start
   the app and walk the changed page with Playwright MCP, and put what it sees under Evidence. The
   live-region bug shows why. v3 should also say what task 4 had to work out on its own: on a merged
   PR, diff against the merge commit's first parent.
4. **A sub-agent for the TDD-history check.** A small read-only agent that takes `base..head` and
   returns a table of red/green/pin commits and the files each touched. Both `/review-pr` and
   `/tdd-issue` could call it.
5. **Measure the reviewer.** Keep the four runs' numbers (turns, seconds, refused calls, findings
   later confirmed by the author) and compare v3 against them, so the next iteration is judged on
   evidence like this one was.
