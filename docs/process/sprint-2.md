# Sprint 2

- Milestone: [Sprint 2](https://github.com/Jasmine-G-uo/tablequeue/milestone/2)
- Board: [TableQueue project](https://github.com/users/Jasmine-G-uo/projects/1) — Backlog → Sprint Todo → In Progress → In Review → Done.
- Roles: Product Owner — Chengling; Scrum Master — Jiaying (swapped from Sprint 1).
- Timing: from the end of Sprint 1 to the Project 3 deadline. Work is ordered by dependencies,
  not by dates.

## Planning

**Sprint goal (proposed; the Product Owner confirms the wording):** a complete, deployed
TableQueue — the queue stored in PostgreSQL, guests who join, follow, and cancel, staff who run the
queue, a public URL with preview deployments, and an end-to-end test in CI — built with the Claude
Code tooling Project 3 asks for (custom skills, hooks, an MCP server, a security sub-agent, and an
AI review in CI).

### Issues

| Issue | Title                                                                     | Owner                                    | Points | Priority | Depends on                                             | Branch                                           |
| ----- | ------------------------------------------------------------------------- | ---------------------------------------- | ------ | -------- | ------------------------------------------------------ | ------------------------------------------------ |
| [#12] | HW5: `/tdd-issue` skill (v1 → v2) and PostgreSQL MCP                      | Jiaying                                  | 3      | high     | — (pull request 1 merges before #9 starts)             | `chore/12-tdd-skill-v1`, `chore/12-tdd-skill-v2` |
| [#9]  | Queue schema, service day, and shared queue helpers                       | Jiaying                                  | 3      | high     | #12 pull request 1                                     | `feature/9-queue-schema`                         |
| [#13] | Claude Code quality tools: review skill, hooks, security agent, AI review | Chengling                                | 5      | high     | —                                                      | `chore/13-claude-quality-tools`                  |
| [#14] | Guest joins, follows, and cancels a queue entry                           | Jiaying                                  | 8      | high     | #9 merged; pull request opens after #13 merges         | `feature/14-guest-queue`                         |
| [#15] | Staff runs the queue                                                      | Chengling                                | 8      | high     | #9 merged; pull request opens after #13 merges         | `feature/15-staff-queue`                         |
| [#16] | Deploy to Vercel with Neon PostgreSQL                                     | Jiaying                                  | 3      | high     | connecting Vercel: none; production check: #14 and #15 | `chore/16-deploy`                                |
| [#17] | E2E test in CI, merged coverage, and README                               | Chengling                                | 5      | high     | #14 and #15 merged                                     | `chore/17-e2e-coverage-readme`                   |
| [#11] | Sprint records                                                            | PR 1: Jiaying (SM); PR 2: Chengling (PO) | 2      | medium   | —                                                      | `docs/11-*` (one branch per pull request)        |

Planned: 37 points. [#10] (integration-test coverage, from Sprint 1) is folded into [#17].

[#11] is delivered as several small pull requests, each on its own `docs/11-*` branch: the AI
collaboration record ([#31]), this Sprint 1 review and Sprint 2 plan, and later the retrospective
and the Sprint 2 review. Each part can then be reviewed and merged on its own.

Added during the sprint:

| Issue | Title                                                          | Owner            | Points | Priority | Depends on            | Branch                        |
| ----- | -------------------------------------------------------------- | ---------------- | ------ | -------- | --------------------- | ----------------------------- |
| [#21] | Fix critical cross-spawn advisory failing the dependency audit | Jiaying          | 1      | high     | —                     | `chore/21-audit-fix`          |
| [#25] | Lockfile entries without resolved/integrity                    | Not yet assigned | 1      | low      | —                     | `chore/25-lockfile-integrity` |
| [#28] | HW5: `/review-pr` v1 → v2 and Playwright MCP                   | Chengling        | 3      | high     | #13 (`/review-pr` v1) | `chore/28-review-pr-v2`       |

[#21] blocked CI on every branch (`npm audit`), so it was fixed first. [#25] is a follow-up from
the [#22] review. HW5 is individual, so [#28] holds Chengling's HW5 next to [#12]; it branched
from [#13] and retargeted to `main` when [#27] merged.

### Order of work

1. [#12] pull request 1 (`/tdd-issue` v1 and the PostgreSQL MCP server), so [#9] is built with
   the skill.
2. [#9], the shared foundation (tables, service day, compare-and-set, HTTP mapping). It merges
   first among the feature issues.
3. In parallel, each in its own git worktree: [#14] (guest) and [#15] (staff). Neither waits on the
   other: [#15] inserts queue rows directly, and [#14] drives the staff update through the [#9]
   compare-and-set helper. Their pull requests open after [#13] merges, so both are reviewed with
   `/review-pr` and `security-reviewer`.
4. [#12] pull request 2 (skill v2 and HW5 records) after task 1 ([#9]) and task 2 (the first
   criteria of [#14]).
5. [#16]: Vercel is connected early so every pull request gets a preview; the production seed and
   hand check follow [#14] and [#15].
6. [#17] after [#14] and [#15] merge.
7. [#11]: the sprint records during the sprint; the Sprint 2 review and retrospective at the end.

### Progress (updated 2026-12-06)

- Merged: [#12] pull request 1 ([#18]), [#9] ([#19]), [#12] pull request 2 ([#20]), [#21]
  ([#22]), the [#16] deployment setup ([#24]), [#13] ([#27]), and [#28] ([#29]).
- In review:
  - [#30], follow-ups to [#16] from the partner's second review of [#24] (Part of [#16]). [#16]
    stays open until the staff seed and the production hand check, which need [#14] and [#15].
  - [#14] ([#23]). The partner's
    [C.L.E.A.R. review](https://github.com/Jasmine-G-uo/tablequeue/pull/23#pullrequestreview-6207972356)
    is in (posted as a comment, verdict: Approve). The owner's VoiceOver check passed on
    2026-12-06 (the called change was spoken; the outcomes are covered by tests and browser walks,
    as its description says), and the pull request left Draft that evening.
- Open, no pull request yet: [#15] and [#17] (Chengling's), and [#25].

## Roles

| Role          | Sprint 1  | Sprint 2  |
| ------------- | --------- | --------- |
| Product Owner | Jiaying   | Chengling |
| Scrum Master  | Chengling | Jiaying   |

Per [#11], the Scrum Master opens the sprint-records pull request at the start of the sprint and
the Product Owner opens the second one at the end.

## File ownership

Each area has one owner, so the parallel branches rarely touch the same file. The owner writes the
files; the other partner reviews them.

| Area                                           | Paths                                                                                                              | Owner     | Issue |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------- | ----- |
| TDD skill and MCP                              | `.claude/skills/tdd-issue/`, `.mcp.json`, `docs/claude/mcp.md`                                                     | Jiaying   | [#12] |
| Queue schema and shared queue-service helpers  | `db/migrations/003_queue.sql`, `src/lib/queue-service/` (`entries`, `errors`, `http`, `restaurant`, `service-day`) | Jiaying   | [#9]  |
| Guest side                                     | `src/app/(guest)/`, `src/lib/guest-ui/`, guest functions in `src/lib/queue-service/` (`guest`, `time-zone`)        | Jiaying   | [#14] |
| Shared page shell (built first in #14)         | `src/app/layout.tsx`, `src/app/globals.css`, `src/components/`                                                     | Jiaying   | [#14] |
| Deployment                                     | `vercel.json`, `scripts/migrate.mjs`, `src/lib/db/`, `docs/plans/16-deploy.md`                                     | Jiaying   | [#16] |
| Review skill, hooks, security agent, AI review | `.claude/skills/review-pr/`, `.claude/agents/`, `scripts/hooks/`, `.github/workflows/claude-review.yml`            | Chengling | [#13] |
| Staff side and staff seed                      | `src/app/staff/`, the staff seed script, staff functions in `src/lib/queue-service/`                               | Chengling | [#15] |
| E2E, merged coverage, README                   | Playwright tests and config, the CI E2E job, `README.md`                                                           | Chengling | [#17] |
| Sprint records                                 | `docs/process/sprint-*.md`                                                                                         | Both      | [#11] |

Shared files that several issues change, with a **proposed** rule that keeps merges clean (drawn
from the issues and `docs/claude/workflow.md`; the Product Owner confirms it):

- `CLAUDE.md`: each issue adds its own line ([#12], [#13], [#16], [#17]).
- `vitest.config.mts`: one coverage-threshold line per module glob (plan §2.1).
- `package.json` and `package-lock.json`: on a lockfile conflict, take `main`'s version, then run
  `npx npm@11.19.1 install` and commit the result (`docs/claude/workflow.md`).
- `.claude/settings.json`, `docs/claude/security.md`, `.env.example`, `docs/plan.md`: small
  additions only; the later branch merges `main` in before review.

## Requirement-to-issue map

Project 3 requirements as cited in each issue's Planning section.

| Project 3 requirement                                        | Issue(s)                                                          | Evidence                                                                                         |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Two or more sprints with planning, review, and retrospective | [#11]                                                             | `docs/process/sprint-1.md`, `docs/process/sprint-2.md`                                           |
| Async standups                                               | [#11]                                                             | Standups sections of both sprint records                                                         |
| Custom skills                                                | [#12], [#13], [#28]                                               | `/tdd-issue` (v1 → v2), `/review-pr` (v1 → v2)                                                   |
| MCP servers                                                  | [#12], [#28]                                                      | `.mcp.json`: read-only PostgreSQL ([#12]) and Playwright ([#28]); `docs/claude/mcp.md`           |
| Hooks                                                        | [#13]                                                             | PostToolUse Prettier hook, Stop hook that runs `npm test`                                        |
| Sub-agent                                                    | [#13]                                                             | `.claude/agents/security-reviewer.md`                                                            |
| Parallel development with worktrees                          | [#12], [#14], [#15]                                               | `git worktree list` screenshot ([#12]); guest and staff sides in separate worktrees              |
| Writer/reviewer pattern with C.L.E.A.R.                      | [#13], [#14], [#15]                                               | `/review-pr` reviews on the [#14] and [#15] pull requests                                        |
| TDD (red → green → refactor history)                         | [#9], [#14], [#15]                                                | Red and green commits in each pull request (Sprint 1: [#2], [#3])                                |
| AI review in CI                                              | [#13]                                                             | `.github/workflows/claude-review.yml`                                                            |
| Security gates                                               | [#13], [#16], [#21], [#25]                                        | `security-reviewer`; secret scanning with push protection; `npm audit` in CI; lockfile integrity |
| Deployment: public URL, preview per PR, production on merge  | [#16]                                                             | Vercel and Neon setup, `docs/plans/16-deploy.md`                                                 |
| E2E test and a CI E2E stage                                  | [#17]                                                             | Playwright guest-and-staff test in CI                                                            |
| 70%+ coverage                                                | [#17]                                                             | Merged unit and integration coverage, gates in `vitest.config.mts`                               |
| README with a Mermaid architecture diagram                   | [#17]                                                             | `README.md`                                                                                      |
| HW5 (individual: skill v1 → v2, MCP, retrospective)          | [#12] (Jiaying; tasks built in [#9] and [#14]), [#28] (Chengling) | `docs/hw5/<github-handle>/`                                                                      |
| Blog post, demo video, reflections, showcase                 | Outside the issues                                                | See [Deliverables outside the issues](#deliverables-outside-the-issues)                          |

## Working agreement

- **One branch and one pull request per issue**, from `main` (`feature/`, `chore/`, `docs/`,
  `fix/` + issue number). Explore and Plan are committed to `docs/plans/<n>-<slug>.md` before code.
- **Acceptance criteria are the failing tests.** Each criterion becomes an `it.todo`, then a red →
  green (→ refactor) cycle, with `/tdd-issue` where it fits. A pull request uses `Closes #n` only
  when every criterion passes in CI.
- **Writer/reviewer agents.** A writer agent plans and implements; a separate, read-only reviewer
  agent reviews the plan until nothing is blocking, then reviews the code. The writer pushes and
  opens the pull request only after the reviewer approves. The owner of a feature pull request
  runs `security-reviewer` and posts its result as a pull-request comment.
- **The partner reviews every pull request** before merge, with `/review-pr` once [#13] merges.
  The review is organized by C.L.E.A.R. — **C**ontext (fits the project's conventions),
  **L**ogic (correct, edge cases handled), **E**vidence (tests that verify the behavior),
  **A**rchitecture (established patterns, no needless dependencies), **R**isk (security,
  performance, data exposure) — and ends with approve or request changes. The AI review in CI is
  advice, never an approval.
- **Every review comment** is answered with a fix commit (`Fixed in <full sha>`) or a reply. No one
  approves or merges their own pull request.
- **Green CI before merge**; no check is skipped or weakened. Merges use merge commits, so the
  red/green history survives. A pull request that stacks on another merges the latest `main` in
  first.
- **Async standups:** at least three per partner during the sprint, in the course Slack channel,
  each with Done / Next / Blockers and links, recorded below.

## Deliverables outside the issues

| Deliverable                  | Owner                      | Notes                                                                                      |
| ---------------------------- | -------------------------- | ------------------------------------------------------------------------------------------ |
| Blog post                    | Not yet assigned           |                                                                                            |
| Demo video                   | Not yet assigned           |                                                                                            |
| Individual reflections       | Each partner, their own    |                                                                                            |
| Showcase                     | Not yet assigned           |                                                                                            |
| HW5 (individual)             | Each partner, their own    | `docs/hw5/<github-handle>/` per person: [#20] (Jiaying), [#29] (Chengling)                 |
| Repository and hosting admin | Jiaying (repository owner) | Vercel and Neon settings, the CI review secret ([#13]), preview-branch cleanup after merge |
| Slack standups               | Each partner               | At least three each                                                                        |

## Standups

Standups are posted asynchronously in the course Slack channel (Done / Next / Blockers), one team
post per standup. Links are recorded, and the Slack messages hold the content; the December 2
post is also quoted below, as supplied by the team.

| Date and time (PT) | Posted as | Link                                                                            |
| ------------------ | --------- | ------------------------------------------------------------------------------- |
| 2026-12-02 18:06   | Team post | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1796263568508499) |
| 2026-12-05 22:07   | Team post | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1796537251129539) |

**Against the Project 3 minimum (at least 3 async standups per sprint per partner): not met yet.**
Sprint 2 has two standups so far; at least one more team standup, with an entry from each partner,
is needed before the sprint ends. Sprint 1's standups are in [sprint-1.md](sprint-1.md#standups).

### December 2

> Standup — December 2
>
> Chengling — Done: Reviewed and approved four PRs against their issues' acceptance criteria, CI
> results, and commit history: PR #22 (cross-spawn bump): approved; confirmed the lockfile matches
> the registry and agreed the missing resolved/integrity fields deserve their own issue. PR #18
> (/tdd-issue v1 + PostgreSQL MCP): approved; read DBHub's source to confirm the read-only claim.
> PR #19 (#9 queue schema): approved, with 1 non-blocking suggestion: map 23505 by constraint name.
> PR #20 (/tdd-issue v2 + HW5 records): approved, with 1 non-blocking suggestion: narrow the
> headless psql grant. Next: Review PR #24 (#16 deployment). Continue #13; after it merges, review
> draft PR #23 (#14) with /review-pr. Individual HW5 in docs/hw5/char-lv/. Blockers: None.
>
> Jiaying — Done: Applied both review suggestions and opened #25 for the lockfile follow-up: PR
> #19: 23505 mapped by constraint name (a8c6269). PR #20: psql grant narrowed to the test database
> (de5aa6a). Merged #22 → #18 → #19 → #20 in order; HW5 records moved to docs/hw5/jasmine-g-uo/ in
> first person. Opened PR #24 (#16): Vercel + Neon connected, build-time migrations behind a
> preview guard; preview deploy verified. Next: Get #24 reviewed and merged, then add the
> secret-scanning screenshot. After #13 merges, run /review-pr and security-reviewer on draft PR
> #23 (#14), then mark it ready. Submit HW5. Blockers: #23 is waiting on #13.

[#2]: https://github.com/Jasmine-G-uo/tablequeue/issues/2
[#3]: https://github.com/Jasmine-G-uo/tablequeue/issues/3
[#9]: https://github.com/Jasmine-G-uo/tablequeue/issues/9
[#10]: https://github.com/Jasmine-G-uo/tablequeue/issues/10
[#11]: https://github.com/Jasmine-G-uo/tablequeue/issues/11
[#12]: https://github.com/Jasmine-G-uo/tablequeue/issues/12
[#13]: https://github.com/Jasmine-G-uo/tablequeue/issues/13
[#14]: https://github.com/Jasmine-G-uo/tablequeue/issues/14
[#15]: https://github.com/Jasmine-G-uo/tablequeue/issues/15
[#16]: https://github.com/Jasmine-G-uo/tablequeue/issues/16
[#17]: https://github.com/Jasmine-G-uo/tablequeue/issues/17
[#18]: https://github.com/Jasmine-G-uo/tablequeue/pull/18
[#19]: https://github.com/Jasmine-G-uo/tablequeue/pull/19
[#20]: https://github.com/Jasmine-G-uo/tablequeue/pull/20
[#21]: https://github.com/Jasmine-G-uo/tablequeue/issues/21
[#22]: https://github.com/Jasmine-G-uo/tablequeue/pull/22
[#23]: https://github.com/Jasmine-G-uo/tablequeue/pull/23
[#24]: https://github.com/Jasmine-G-uo/tablequeue/pull/24
[#25]: https://github.com/Jasmine-G-uo/tablequeue/issues/25
[#27]: https://github.com/Jasmine-G-uo/tablequeue/pull/27
[#28]: https://github.com/Jasmine-G-uo/tablequeue/issues/28
[#29]: https://github.com/Jasmine-G-uo/tablequeue/pull/29
[#30]: https://github.com/Jasmine-G-uo/tablequeue/pull/30
[#31]: https://github.com/Jasmine-G-uo/tablequeue/pull/31
