# HW5: custom skill and MCP integration (char-lv)

Individual HW5 submission, under issue #28: the `/review-pr` skill improved from v1 to v2 on real
pull requests, and the Playwright MCP server used to walk the app in a real browser.

`/review-pr <n>` reviews one TableQueue PR with the course's C.L.E.A.R. framework (Context, Logic,
Evidence, Architecture, Risk) against its issue's acceptance criteria, asks the read-only
`security-reviewer` sub-agent for the Risk section, and posts only after the human confirms. v1
came from #13. I ran it on two real PRs and posted both reviews, wrote v2 from what the two
session logs showed, and ran v2 twice. Playwright MCP was added with
`claude mcp add --scope project playwright …` and drove the guest flow (register → join → called
→ seated), with the team's read-only database MCP server checking each row.

Claude Code agents ran the skill, drafted these records, and checked them under my direction; I
chose the PRs, decided what to post, and approved every committed file. My project partner
reviews the PR.

| Read this                                                                                 | For                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`.claude/skills/review-pr/SKILL.md`](../../../.claude/skills/review-pr/SKILL.md)         | The skill, v2: metadata (`name`, `description`, `argument-hint`, `allowed-tools`), rules, steps                                                                                       |
| [`.claude/skills/review-pr/v1.md`](../../../.claude/skills/review-pr/v1.md)               | v1, word for word                                                                                                                                                                     |
| [`.claude/skills/review-pr/CHANGELOG.md`](../../../.claude/skills/review-pr/CHANGELOG.md) | What changed from v1 to v2 and why, each change linked to its evidence                                                                                                                |
| [task-1-review-pr-23.md](task-1-review-pr-23.md)                                          | Real task 1: v1 reviews PR #23 (guest queue); [posted review](https://github.com/Jasmine-G-uo/tablequeue/pull/23#pullrequestreview-6207972356)                                        |
| [task-2-review-pr-27.md](task-2-review-pr-27.md)                                          | Real task 2: v1 reviews PR #27 (quality tools); [posted review](https://github.com/Jasmine-G-uo/tablequeue/pull/27#pullrequestreview-6207966034)                                      |
| [task-3-v2-review-pr-23.md](task-3-v2-review-pr-23.md)                                    | v2 on the same PR as task 1: sees nothing changed, lists what is still open, stops                                                                                                    |
| [task-4-v2-review-pr-24.md](task-4-v2-review-pr-24.md)                                    | v2 on PR #24 (merged): every step, no refused calls, builds on the earlier approval; [posted review](https://github.com/Jasmine-G-uo/tablequeue/pull/24#pullrequestreview-6208076502) |
| [mcp-demonstration.md](mcp-demonstration.md)                                              | Playwright MCP: setup output, the run (including a failed first attempt), screenshots, locators for #17                                                                               |
| [`docs/claude/mcp.md`](../../claude/mcp.md#playwright-mcp-server)                         | How to reproduce the Playwright MCP setup and what it enables                                                                                                                         |
| [retrospective.md](retrospective.md)                                                      | The 1–2 page retrospective answering HW5's three questions                                                                                                                            |

## The runs at a glance

| Run                                         | Skill | Turns | Time         | Refused calls | Outcome                                                  |
| ------------------------------------------- | ----- | ----- | ------------ | ------------- | -------------------------------------------------------- |
| [Task 1](task-1-review-pr-23.md): PR #23    | v1    | 16    | 100 s + 34 s | 4             | Approve, 4 non-blocking; posted as a comment (draft PR)  |
| [Task 2](task-2-review-pr-27.md): PR #27    | v1    | 13    | 87 s         | 2             | Approve, 5 non-blocking; posted as a comment (own PR)    |
| [Task 3](task-3-v2-review-pr-23.md): PR #23 | v2    | 5     | 44 s         | 0             | No new review: same head as the last one                 |
| [Task 4](task-4-v2-review-pr-24.md): PR #24 | v2    | 17    | 106 s        | 0             | Approve, 4 non-blocking; posted as a comment (merged PR) |
| [MCP run](mcp-demonstration.md), attempt 1  | —     | 1     | 7 s          | 0             | Stopped: database MCP server failed to connect           |
| [MCP run](mcp-demonstration.md), attempt 2  | —     | 25    | 78 s         | 0             | All 9 steps passed; 2 UI issues found                    |

The "+ 34 s" in task 1 is the extra turn the Stop hook forced. Refused calls are commands that
Claude Code's permission check blocked before they ran.

## Screenshots

| File                                                                     | Shows                                                          |
| ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| [review-01-pr23-v1-posted.png](screenshots/review-01-pr23-v1-posted.png) | Task 1's C.L.E.A.R. review as posted on PR #23                 |
| [review-02-pr27-v1-posted.png](screenshots/review-02-pr27-v1-posted.png) | Task 2's C.L.E.A.R. review as posted on PR #27                 |
| [review-03-pr24-v2-posted.png](screenshots/review-03-pr24-v2-posted.png) | Task 4's v2 review as posted on PR #24                         |
| [mcp-01-joined.png](screenshots/mcp-01-joined.png)                       | Taken by Playwright MCP: the guest has joined ("You're next.") |
| [mcp-02-called.png](screenshots/mcp-02-called.png)                       | "Your table is ready." appeared without a reload               |
| [mcp-03-seated.png](screenshots/mcp-03-seated.png)                       | "You've been seated. Enjoy your meal." and the join form       |

## How the runs were made

Every run was a headless Claude Code session (`claude -p … --output-format stream-json`), so the
full transcript of each one exists; the task pages are curated excerpts, with local paths
shortened and people named by role. The skill runs used the project's own settings, so the hooks
from #13 ran too; that is how the Stop-hook problem showed up. The v1 runs used the checkout on
`chore/13-claude-quality-tools`, where v1 lives, and the v2 runs used the `chore/28-review-pr-v2`
worktree.
