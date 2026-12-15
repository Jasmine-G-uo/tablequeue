# Sprint 2

- Milestone: [Sprint 2](https://github.com/Jasmine-G-uo/tablequeue/milestone/2)
- Board: [TableQueue project](https://github.com/users/Jasmine-G-uo/projects/1) — Backlog → Sprint Todo → In Progress → In Review → Done.
- Roles: Product Owner — Chengling; Scrum Master — Jiaying (swapped from Sprint 1).
- Dates: 2026-11-30 → 2026-12-14 (the milestone opened on 2026-11-30; the last merges were on
  2026-12-14). Work was ordered by dependencies.

## Planning

**Sprint goal** (wording confirmed in the Product Owner's [review of #32][r32]): a complete,
deployed TableQueue — the queue stored in PostgreSQL, guests who join, follow, and cancel, staff who
run the queue, a public URL with preview deployments, and an end-to-end test in CI — built with the
Claude Code tooling Project 3 asks for (custom skills, hooks, an MCP server, a security sub-agent,
and an AI review in CI).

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
collaboration record ([#31]), the Sprint 1 review and Sprint 2 plan ([#32]), and the Sprint 2
review and both retrospectives (the Sprint 2 records pull request). Each part can then be reviewed
and merged on its own.

Added during the sprint:

| Issue | Title                                                                                | Owner            | Points | Priority | Depends on            | Branch                           |
| ----- | ------------------------------------------------------------------------------------ | ---------------- | ------ | -------- | --------------------- | -------------------------------- |
| [#21] | Fix critical cross-spawn advisory failing the dependency audit                       | Jiaying          | 1      | high     | —                     | `chore/21-audit-fix`             |
| [#25] | Lockfile entries without resolved/integrity                                          | Chengling        | 1      | low      | —                     | `chore/25-lockfile-integrity`    |
| [#28] | HW5: `/review-pr` v1 → v2 and Playwright MCP                                         | Chengling        | 3      | high     | #13 (`/review-pr` v1) | `chore/28-review-pr-v2`          |
| [#33] | Run the CI AI review on Sonnet, once per PR                                          | Jiaying          | 1      | high     | #13                   | `chore/33-ci-review-once-sonnet` |
| [#34] | Property-based tests for the queue domain with fast-check                            | Jiaying          | 2      | medium   | —                     | `chore/34-property-tests`        |
| [#35] | Mutation testing for the queue domain with Stryker                                   | Jiaying          | 2      | medium   | —                     | `chore/35-mutation-testing`      |
| [#36] | Document auto-memory use and summarize OWASP in CLAUDE.md                            | Jiaying          | 1      | medium   | —                     | `docs/36-auto-memory`            |
| [#42] | Log refused requests and failed sign-ins (OWASP A09) (not in the Sprint 2 milestone) | Not yet assigned | 3      | medium   | —                     | `feature/<n>-security-logging`   |

[#21] blocked CI on every branch (`npm audit`), so it was fixed first. [#25] is a follow-up from
the [#22] review. HW5 is individual, so [#28] holds Chengling's HW5 next to [#12]; it branched
from [#13] and retargeted to `main` when [#27] merged. [#33] keeps the advisory AI review to one
run per pull request, with a re-run on request. [#34] and [#35] add property-based and mutation
testing to the queue domain. [#36] documents how auto-memory is used and adds the OWASP summary to
`CLAUDE.md`. [#42] came from the `security-reviewer` run on [#41] (finding 3) on the last day of
the sprint and is carried over as future work. [#26] (the record of how AI agents were directed,
1 point) was folded into [#11] and delivered in [#31].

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

### Progress

The final state of every issue and pull request is in the [Review](#review).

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

Shared files that several issues change, with the rule that keeps merges clean (drawn from the
issues and `docs/claude/workflow.md`; confirmed in the Product Owner's [review of #32][r32]):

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
| Bonus: property-based testing and mutation testing           | [#34], [#35]                                                      | `src/lib/queue/queue.property.test.ts`; `npm run test:mutation`, `docs/mutation-report.md`       |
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
| Blog post                    | Chengling                  | Claimed in a [comment on #32][claim32] (2026-12-09)                                        |
| Demo video                   | Chengling                  | Claimed in a [comment on #32][claim32] (2026-12-09)                                        |
| Individual reflections       | Each partner, their own    |                                                                                            |
| Showcase                     | Chengling                  | Claimed in a [comment on #32][claim32] (2026-12-09)                                        |
| HW5 (individual)             | Each partner, their own    | `docs/hw5/<github-handle>/` per person: [#20] (Jiaying), [#29] (Chengling)                 |
| Repository and hosting admin | Jiaying (repository owner) | Vercel and Neon settings, the CI review secret ([#13]), preview-branch cleanup after merge |
| Slack standups               | Each partner               | At least three each                                                                        |

## Standups

Standups were posted asynchronously in the course Slack channel, one team post per standup with a
Done / Next / Blockers section for each partner. Links are recorded here, and the Slack messages
hold the content; the December 2 post is quoted below.

| Date and time (PT) | Posted as                          | Link                                                                            |
| ------------------ | ---------------------------------- | ------------------------------------------------------------------------------- |
| 2026-12-02 18:06   | Team post, one section per partner | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1796263568508499) |
| 2026-12-05 22:07   | Team post, one section per partner | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1796537251129539) |
| 2026-12-09 15:11   | Team post, one section per partner | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1796857879233869) |
| 2026-12-14 16:00   | Team post, one section per partner | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1797292819364209) |

**Against the Project 3 minimum (at least 3 async standups per sprint per partner): met.** Each
partner has four standup entries in Sprint 2. Sprint 1's standups are in
[sprint-1.md](sprint-1.md#standups).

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

## Review

**Sprint goal: met, with two steps of [#16] still open.** The queue is stored in
PostgreSQL; guests join, follow, and cancel; staff call, seat, and skip from one screen; the app is
live at <https://tablequeue-ecru.vercel.app> with a preview deployment for every pull request; and
a Playwright test of the guest and staff flow runs in CI. The CI run on the last merge to `main`
([`4fd9f9b`][m45]) passed all seven jobs, "E2E (Playwright)" included
([run 49464512026](https://github.com/Jasmine-G-uo/tablequeue/actions/runs/49464512026)), and
Vercel reports the production deployment of that commit as successful.

### Points

|                                    | Issues                                                | Points |
| ---------------------------------- | ----------------------------------------------------- | ------ |
| Planned                            | [#9], [#11], [#12], [#13], [#14], [#15], [#16], [#17] | 37     |
| Planned and done                   | [#9], [#12], [#13], [#14], [#15], [#17]               | 32     |
| Planned, closes with these records | [#11]                                                 | 2      |
| Planned, still open                | [#16] (6 of 8 criteria met)                           | 3      |
| Added during the sprint and done   | [#21], [#25], [#28], [#33], [#34], [#35], [#36]       | 11     |
| Added, carried over as future work | [#42]                                                 | 3      |

Done by 2026-12-14: 43 points (32 planned and 11 added), and 45 once these records merge.

### Merged pull requests

Times are PT. Every pull request was approved by the other partner before merge, and each merged
with a merge commit.

| Issue               | Pull request | Author    | Opened | Partner review                                                            | Merged | Merge commit     |
| ------------------- | ------------ | --------- | ------ | ------------------------------------------------------------------------- | ------ | ---------------- |
| [#12] (part 1)      | [#18]        | Jiaying   | 11-30  | approved 12-02                                                            | 12-02  | [`023991c`][m18] |
| [#21]               | [#22]        | Jiaying   | 12-01  | approved 12-02                                                            | 12-02  | [`847783a`][m22] |
| [#9]                | [#19]        | Jiaying   | 11-30  | approved 12-02                                                            | 12-02  | [`0e411ba`][m19] |
| [#12] (part 2)      | [#20]        | Jiaying   | 12-01  | approved 12-02                                                            | 12-02  | [`f5dcaf9`][m20] |
| [#16] (setup)       | [#24]        | Jiaying   | 12-02  | approved 12-03; [C.L.E.A.R. review][r24] after merge, 12-05               | 12-03  | [`0f7b14d`][m24] |
| [#13]               | [#27]        | Chengling | 12-03  | approved 12-03                                                            | 12-05  | [`9da0b3d`][m27] |
| [#28]               | [#29]        | Chengling | 12-05  | approved 12-05                                                            | 12-06  | [`b658aba`][m29] |
| [#14]               | [#23]        | Jiaying   | 12-01  | early pass 12-03; [C.L.E.A.R. review][r23a] 12-05; [approved][r23b] 12-09 | 12-09  | [`3614113`][m23] |
| [#11] (AI record)   | [#31]        | Jiaying   | 12-06  | [approved][r31] 12-09 (C.L.E.A.R.)                                        | 12-09  | [`e9eaf8b`][m31] |
| [#34]               | [#39]        | Jiaying   | 12-06  | [approved][r39] 12-09 (C.L.E.A.R.)                                        | 12-09  | [`632d3a2`][m39] |
| [#33]               | [#37]        | Jiaying   | 12-06  | [approved][r37] 12-09 (C.L.E.A.R.)                                        | 12-09  | [`083ef4d`][m37] |
| [#36]               | [#38]        | Jiaying   | 12-06  | [approved][r38] 12-09 (C.L.E.A.R.)                                        | 12-09  | [`ba99f3f`][m38] |
| [#35]               | [#40]        | Jiaying   | 12-06  | [approved][r40] 12-09 (C.L.E.A.R.)                                        | 12-09  | [`aa23460`][m40] |
| [#16] (follow-ups)  | [#30]        | Jiaying   | 12-05  | [approved][r30] 12-09 (C.L.E.A.R.)                                        | 12-09  | [`80bbd4d`][m30] |
| [#25]               | [#43]        | Chengling | 12-14  | approved 12-14; [C.L.E.A.R. review][j43] after merge, 12-14               | 12-14  | [`54051c4`][m43] |
| [#15]               | [#41]        | Chengling | 12-14  | approved 12-14; [C.L.E.A.R. review][j41] after merge, 12-14               | 12-14  | [`3967998`][m41] |
| [#17] (part 1)      | [#44]        | Chengling | 12-14  | approved 12-14; [C.L.E.A.R. review][j44] after merge, 12-14               | 12-14  | [`01e3f6c`][m44] |
| [#11] (plan)        | [#32]        | Jiaying   | 12-06  | [approved][r32] 12-09 (C.L.E.A.R.)                                        | 12-14  | [`bf2387e`][m32] |
| [#17] (part 2, E2E) | [#45]        | Jiaying   | 12-14  | [approved][r45] 12-14 (C.L.E.A.R.)                                        | 12-14  | [`4fd9f9b`][m45] |

Who reviewed what: Chengling's reviews of Jiaying's pull requests used the full C.L.E.A.R. format
(marked above). Jiaying's approvals of [#27], [#29], [#41], [#43], and [#44] at merge time were
short; each of those pull requests carries the automated C.L.E.A.R. review from CI, and [#41] also
carries its `security-reviewer` result. Jiaying followed up with full post-merge C.L.E.A.R. reviews
of [#41][j41], [#43][j43], and [#44][j44] on 2026-12-14, each with the verdict Approve.

In review: the Sprint 2 records pull request ([#11], this file and `sprint-1.md`).

### What shipped

- **Queue foundation ([#9], Jiaying):** the queue tables with the per-day counter row and the
  one-active-entry index, `serviceDayFor` with its midnight, UTC-vs-local, and DST tests, the
  compare-and-set helper, and the error → HTTP mapping.
- **Guest side ([#14], Jiaying):** join, a status page that refreshes every 5 s and announces the
  call and the outcome to screen readers, cancel, and the design tokens and shared components the
  staff page reuses.
- **Staff side ([#15], Chengling):** the staff seed script, today's queue in number order, call
  next with `FOR UPDATE SKIP LOCKED` and race tests, seat and skip through the domain `transition`,
  routing by role at `/start`, and a tablet-first screen checked by hand at 768×1024 and 1024×768.
- **Deployment ([#16], Jiaying):** Vercel builds migrate their own Neon database before
  `next build`, each preview gets its own Neon branch behind a fail-closed guard ([#24]), and the
  migration lock wait is bounded with credentials redacted from errors ([#30]).
- **Claude Code tooling:** `/tdd-issue` v1 → v2 and the read-only PostgreSQL MCP server ([#12],
  Jiaying); `/review-pr`, the Prettier PostToolUse hook, the `npm test` Stop hook, the
  `security-reviewer` sub-agent, and the advisory AI review in CI ([#13], Chengling); `/review-pr`
  v2 and the Playwright MCP server ([#28], Chengling); the AI review on Sonnet once per pull
  request, with a re-run on request ([#33], Jiaying); the auto-memory doc and the OWASP summary in
  `CLAUDE.md` ([#36], Jiaying).
- **Testing:** one merged unit and integration coverage report with 80% gates on
  `src/lib/auth/**` and `src/lib/queue-service/**`, and the README with its Mermaid architecture
  diagram ([#44], Chengling); the Playwright guest-and-staff test and its CI job ([#45], Jiaying);
  fast-check property tests ([#34], Jiaying) and Stryker mutation testing with a break threshold of
  95 and a score of 97.50 ([#35], Jiaying).
- **Dependencies:** the cross-spawn advisory fix ([#21], Jiaying) and `resolved` and `integrity`
  restored on every lockfile entry ([#25], Chengling).

### Still open at the end of the sprint

- [#16], criteria 6–7: the hand check on the production URL, done while the demo video is
  recorded, and the secret-scanning evidence for `docs/claude/security.md`, now the repository's
  security settings read with `gh api` instead of a screenshot, added in a separate pull request
  (branch `docs/final-submission`).
  The production staff seed (criterion 5) ran on 2026-12-14, and staff sign-in on production was
  verified.
- "E2E (Playwright)" runs on every pull request but is not yet one of `main`'s required checks
  (noted in [#45]).
- [#42] (logging refused requests and failed sign-ins), carried over as future work.

## Retrospective

### What went well

- **Parallel development held up.** [#14] and [#15] were built in separate worktrees on the [#9]
  helpers. The staff side reused the guest side's time-zone reader byte for byte
  ([`9ec1a09`][c-9ec1a09]) and its status announcer, so the two screens behave the same way.
- **The Sprint 1 action items paid off.** Standups ran on a regular cadence (four per partner), and
  `/review-pr` gave Chengling's reviews one structure: the C.L.E.A.R. reviews on [#23], [#24],
  [#30]–[#32], [#37]–[#40], and [#45] each build on the earlier ones.
- **Reviews and the security agent caught real problems before merge.** The [#23 review][r23a] found
  that a missing time-zone setting would answer a signed-out visitor with a 500, where the PRD
  requires a 401; it was fixed test-first before merge. The [#24 review][r24] found the unbounded
  wait on the migration lock and the unredacted error output, which became [#30]. The
  `security-reviewer` run on [#41] found the missing A09 logging, now [#42].
- **We went past the minimum on testing.** Property-based tests ([#34]) and mutation testing ([#35])
  cover the queue domain, and the coverage gates are 80% on auth and queue-service and 90% on the
  queue domain, above the required 70%.

### What to improve

- **Review batches.** [#30], [#31], [#32], and [#37]–[#40] were opened on 2026-12-05 and
  2026-12-06 and waited for review together until 2026-12-09.
- **The end-of-sprint crunch.** [#41], [#43], [#44], and [#45] were opened and merged on
  2026-12-14, the last day. Each was reviewed within hours of opening.
- **Owner steps left to the end.** The last three criteria of [#16] waited until the last day:
  the staff seed ran on 2026-12-14; the hand check and the secret-scanning evidence are still open.
- **One review format for both directions.** Chengling's reviews of Jiaying's pull requests
  ([#23], [#24], [#30]–[#32], [#37]–[#40], [#45]) used the full C.L.E.A.R. format. Jiaying's
  approvals of Chengling's pull requests ([#27], [#29], [#41], [#43], [#44]) at merge time were
  short; each of those carries the automated C.L.E.A.R. review from CI, and Jiaying followed up with
  full post-merge C.L.E.A.R. reviews of [#41][j41], [#43][j43], and [#44][j44] on 2026-12-14. Using
  `/review-pr` in both directions before merge would give every pull request the same written
  record at the time it merges.

### Action items

| Action                                                                                                       | Owner                                              |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| Add "E2E (Playwright)" to `main`'s required checks                                                           | Jiaying (repository admin)                         |
| Finish [#16]: the production hand check (with the demo video) and the secret-scanning evidence from `gh api` | Jiaying ([#16])                                    |
| Open a feature pull request as a draft once its first criteria pass, and stagger ready-for-review requests   | Both partners                                      |
| Both partners review with `/review-pr` (C.L.E.A.R.), within one day of "ready for review"                    | Both partners; the Scrum Master checks in standups |

Future work that has no owner yet: [#42] (OWASP A09 logging); a CI step that fails when a lockfile
entry lacks `resolved` or `integrity` (a follow-up listed in [#43]); pinning GitHub Actions by
commit SHA (listed in the [#37] and [#45] reviews).

## Feedback for each partner

**For Chengling, from Jiaying.** Your C.L.E.A.R. reviews made the feature pull requests safer. On
[#23][r23a] you found that the time-zone check ran before the sign-in guard, so a signed-out visitor
could get a 500 where the PRD requires a 401, and that the time-zone error repeated the raw setting;
both were fixed test-first before merge. Your [second review of #24][r24] found the unbounded lock
wait and the unredacted errors that became [#30], and on [#18] you read DBHub's source before you
agreed that the server is read-only. Your own pull requests were thorough: [#41] names every
criterion in a `describe` title, tests the call-next race with a held row lock, and includes a
tablet hand check that caught called rows looking like waiting rows, and [#43] traced 459 bare
lockfile entries back to the first setup commit. One suggestion: open a large feature like [#15] as
a draft earlier, so the partner can do an early pass like the one you did on [#23] and the final
review does not land on the last day.

**For Jiaying, from Chengling.** [#23] was a large pull request (16 criteria) that was easy to
review: every red commit touches only tests, every green commit only code, and the body maps each
review comment to the commit that fixed it. When you declined two of my suggestions, you gave the
reason (sharing the day's queue keeps the guest and staff views consistent), and I agreed with both.
You also built a large part of the pipeline: the Vercel and Neon deployment with its fail-closed
preview guard ([#24], [#30]), the once-per-PR AI review ([#37]), property and mutation tests for the
queue domain ([#39], [#40]), and the Playwright test and CI job that finished [#17] ([#45]). One
suggestion: your approvals of my pull requests ([#27], [#29], [#41], [#43], [#44]) at merge time
were shorter than my reviews of yours. Your post-merge C.L.E.A.R. reviews of [#41][j41], [#43][j43],
and [#44][j44] gave them the full checks; running `/review-pr` before merge would give both
directions the same record at the time each pull request merges.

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
[#26]: https://github.com/Jasmine-G-uo/tablequeue/issues/26
[#33]: https://github.com/Jasmine-G-uo/tablequeue/issues/33
[#34]: https://github.com/Jasmine-G-uo/tablequeue/issues/34
[#35]: https://github.com/Jasmine-G-uo/tablequeue/issues/35
[#36]: https://github.com/Jasmine-G-uo/tablequeue/issues/36
[#42]: https://github.com/Jasmine-G-uo/tablequeue/issues/42
[#32]: https://github.com/Jasmine-G-uo/tablequeue/pull/32
[#37]: https://github.com/Jasmine-G-uo/tablequeue/pull/37
[#38]: https://github.com/Jasmine-G-uo/tablequeue/pull/38
[#39]: https://github.com/Jasmine-G-uo/tablequeue/pull/39
[#40]: https://github.com/Jasmine-G-uo/tablequeue/pull/40
[#41]: https://github.com/Jasmine-G-uo/tablequeue/pull/41
[#43]: https://github.com/Jasmine-G-uo/tablequeue/pull/43
[#44]: https://github.com/Jasmine-G-uo/tablequeue/pull/44
[#45]: https://github.com/Jasmine-G-uo/tablequeue/pull/45
[m18]: https://github.com/Jasmine-G-uo/tablequeue/commit/023991c084535eb8e8f235901b7484010d53c2f1
[m19]: https://github.com/Jasmine-G-uo/tablequeue/commit/0e411ba95427b22f2e9c20bcefdfb86595e9a6a1
[m20]: https://github.com/Jasmine-G-uo/tablequeue/commit/f5dcaf9fe3dcfd5d531cebd8097e5ea11301b088
[m22]: https://github.com/Jasmine-G-uo/tablequeue/commit/847783a0ec6ab8ee7d4d1240e45adc732cd85e9b
[m23]: https://github.com/Jasmine-G-uo/tablequeue/commit/3614113124c0d0029a8485bb50ef93848714be6f
[m24]: https://github.com/Jasmine-G-uo/tablequeue/commit/0f7b14d3ce690355f19cc0e31af2d0c45b6c187e
[m27]: https://github.com/Jasmine-G-uo/tablequeue/commit/9da0b3d124fd490aa48f658701567d6e639a568c
[m29]: https://github.com/Jasmine-G-uo/tablequeue/commit/b658aba29ecd918ea5a27b9dd878151276539a7c
[m30]: https://github.com/Jasmine-G-uo/tablequeue/commit/80bbd4d20c0ce3e465b2e21b14cccac88bd3fb2d
[m31]: https://github.com/Jasmine-G-uo/tablequeue/commit/e9eaf8bc5fb629c11f6771a2011bc5f3111608cd
[m32]: https://github.com/Jasmine-G-uo/tablequeue/commit/bf2387e16f39d3b91365482df69778d13426fd79
[m37]: https://github.com/Jasmine-G-uo/tablequeue/commit/083ef4d99d74c448e9b562c124ebef3f37a37f48
[m38]: https://github.com/Jasmine-G-uo/tablequeue/commit/ba99f3fa6711839287a5247890e4bb610353d699
[m39]: https://github.com/Jasmine-G-uo/tablequeue/commit/632d3a25aab1863213ddda41452bc8db545b8189
[m40]: https://github.com/Jasmine-G-uo/tablequeue/commit/aa234603be889bb5547556a4282c21ebd1669356
[m41]: https://github.com/Jasmine-G-uo/tablequeue/commit/39679984bf43a4a6a2fe3245d7aab3b5fffd59d2
[m43]: https://github.com/Jasmine-G-uo/tablequeue/commit/54051c48649de97c35dfd6b1c29d785c3632edc0
[m44]: https://github.com/Jasmine-G-uo/tablequeue/commit/01e3f6c425e550a08ceb043e7c9d9775f1497a7d
[m45]: https://github.com/Jasmine-G-uo/tablequeue/commit/4fd9f9b9a95d19938602725aa94f48998460da49
[r23a]: https://github.com/Jasmine-G-uo/tablequeue/pull/23#pullrequestreview-6207972356
[r23b]: https://github.com/Jasmine-G-uo/tablequeue/pull/23#pullrequestreview-6269711837
[r24]: https://github.com/Jasmine-G-uo/tablequeue/pull/24#pullrequestreview-6208076502
[r30]: https://github.com/Jasmine-G-uo/tablequeue/pull/30#pullrequestreview-6269711387
[r31]: https://github.com/Jasmine-G-uo/tablequeue/pull/31#pullrequestreview-6269712352
[r32]: https://github.com/Jasmine-G-uo/tablequeue/pull/32#pullrequestreview-6270202233
[r37]: https://github.com/Jasmine-G-uo/tablequeue/pull/37#pullrequestreview-6269712700
[r38]: https://github.com/Jasmine-G-uo/tablequeue/pull/38#pullrequestreview-6269713131
[r39]: https://github.com/Jasmine-G-uo/tablequeue/pull/39#pullrequestreview-6269713685
[r40]: https://github.com/Jasmine-G-uo/tablequeue/pull/40#pullrequestreview-6269714080
[r45]: https://github.com/Jasmine-G-uo/tablequeue/pull/45#pullrequestreview-6344512083
[claim32]: https://github.com/Jasmine-G-uo/tablequeue/pull/32#issuecomment-7568311171
[c-9ec1a09]: https://github.com/Jasmine-G-uo/tablequeue/commit/9ec1a090af7498cd08430c0dbba12e2fb5989ca0
[j41]: https://github.com/Jasmine-G-uo/tablequeue/pull/41#issuecomment-7724230547
[j43]: https://github.com/Jasmine-G-uo/tablequeue/pull/43#issuecomment-7724230953
[j44]: https://github.com/Jasmine-G-uo/tablequeue/pull/44#issuecomment-7724231403
