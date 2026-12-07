# Sprint 1

- Dates: 2026-11-20 → 2026-11-30 (closed when Sprint 2 was planned: the
  [Sprint 2 milestone](https://github.com/Jasmine-G-uo/tablequeue/milestone/2) and its issues
  were opened on 2026-11-30, from 11:33 PT).
- Milestone: [Sprint 1](https://github.com/Jasmine-G-uo/tablequeue/milestone/1)
- Board: [TableQueue project](https://github.com/users/Jasmine-G-uo/projects/1) — Backlog → Sprint Todo → In Progress → In Review → Done.
- Roles: Product Owner — Jiaying; Scrum Master — Chengling (swapped from Project 2).

## Planning

**Sprint goal:** a shared, enforceable foundation (spec, plan, Claude Code rules, permissions, CI)
plus the first two independent modules — guest accounts and the queue domain rules — built
test-first.

| Issue | Title                                                       | Points | Priority | Branch                   |
| ----- | ----------------------------------------------------------- | ------ | -------- | ------------------------ |
| #1    | Set up project spec, Claude Code rules, permissions, and CI | 3      | high     | `chore/1-project-setup`  |
| #2    | Guest registration and sign-in                              | 5      | high     | `feature/2-auth`         |
| #3    | Queue domain logic (TDD)                                    | 5      | high     | `feature/3-queue-domain` |
| #4    | HW4 session log and reflection                              | 2      | medium   | `docs/4-hw4-reflection`  |

Total: 15 points.

Dependencies: #2, #3, and #4 branch from #1 and do not depend on each other, so they can be
reviewed in any order once #1 is approved.

Working agreement for the sprint:

- One branch and one focused pull request per issue; the other partner reviews before merge.
- Acceptance criteria in each issue are the failing tests to start from; an issue closes only when
  all of them pass in CI.
- Standups are posted asynchronously in the course Slack channel: at least three per partner during
  the sprint, each with Done / Next / Blockers and links.

## Standups

Standups were posted asynchronously in the course Slack channel (Done / Next / Blockers), one
team post per standup. Only the links are recorded here; the Slack messages hold the content.

| Date and time (PT) | Posted as | Link                                                                            |
| ------------------ | --------- | ------------------------------------------------------------------------------- |
| 2026-11-24 11:00   | Team post | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1795546812394289) |
| 2026-11-30 09:42   | Team post | [Slack](https://aicodingneusj.slack.com/archives/C0CB4SELD0A/p1796060544744989) |

**Against the Project 3 minimum (at least 3 async standups per sprint per partner): not met.**
Sprint 1 has two standups, so at most two per partner. Sprint 2 keeps its standup links in
[sprint-2.md](sprint-2.md#standups).

## Review

**Sprint goal: met.** All four planned issues (15 of 15 points) were closed by their merged pull
requests. The pull requests were stacked on the setup branch, each reviewed by the other partner,
and merged in order with merge commits, so the red/green history is kept.

| Issue | Pull request | Opened (PT) | Partner review (PT)                     | Merged (PT) | Merge commit    |
| ----- | ------------ | ----------- | --------------------------------------- | ----------- | --------------- |
| [#1]  | [#5]         | 2026-11-20  | changes requested 11-21, approved 11-22 | 2026-11-22  | [`8780e98`][m5] |
| [#2]  | [#6]         | 2026-11-20  | approved 11-21                          | 2026-11-22  | [`865ba78`][m6] |
| [#3]  | [#7]         | 2026-11-20  | approved 11-21                          | 2026-11-22  | [`52d6428`][m7] |
| [#4]  | [#8]         | 2026-11-20  | changes requested 11-21, approved 11-22 | 2026-11-22  | [`3debc48`][m8] |

What was delivered:

- **[#1] Setup ([#5]):** `docs/PRD.md` and `docs/plan.md`, each revised after an independent review
  (`docs/reviews/`); `CLAUDE.md` from the raw `/init` output through two iterations, with imported
  rule files; `.claude/settings.json` allow and deny rules; CI with six required jobs (lint and
  Prettier, typecheck, unit tests with coverage, integration tests on PostgreSQL, build,
  `npm audit`); issue and pull-request templates with the AI disclosure; `main` protected for
  everyone, admins included.
- **[#2] Guest registration and sign-in ([#6]):** Explore and Plan committed to
  [`docs/plans/2-auth.md`](../plans/2-auth.md), then one TDD cycle per acceptance criterion:
  email normalization and validation, salted hashes, the guest role and `email_taken`, one
  `invalid_credentials` code, sign-in throttling, and the 401 / 403 guards.
- **[#3] Queue domain logic ([#7]):** the pure module `src/lib/queue/`, built test-first with a
  red and a green commit for each of the 12 criteria, plus a status × target × actor table test
  added after review ([`docs/plans/3-queue-domain.md`](../plans/3-queue-domain.md)).
- **[#4] HW4 session log and reflection ([#8]):** [`docs/hw4/`](../hw4/README.md) — the annotated
  session log, the reflection, and an index from each HW4 requirement to its evidence.

Review outcomes and follow-ups:

- [#6] and [#7] were approved on the first review. [#5] and [#8] had changes requested — the
  branch-protection admin bypass on `main`, and the provenance of criteria 9–12 of [#3] — and
  were approved after fix commits. Every review comment was answered with a fix commit or a reply.
- Two follow-up issues were opened during the review round: [#9] (queue persistence, later
  rewritten as the Sprint 2 queue-schema foundation) and [#10] (integration-test coverage, from
  the [#6] review; later folded into [#17]).
- Not finished in Sprint 1: the standups, review, and retrospective sections of this file. The
  standups and review were completed in Sprint 2 under [#11]; the retrospective and the feedback
  for each partner will be added in a later pull request under [#11].

[#1]: https://github.com/Jasmine-G-uo/tablequeue/issues/1
[#2]: https://github.com/Jasmine-G-uo/tablequeue/issues/2
[#3]: https://github.com/Jasmine-G-uo/tablequeue/issues/3
[#4]: https://github.com/Jasmine-G-uo/tablequeue/issues/4
[#5]: https://github.com/Jasmine-G-uo/tablequeue/pull/5
[#6]: https://github.com/Jasmine-G-uo/tablequeue/pull/6
[#7]: https://github.com/Jasmine-G-uo/tablequeue/pull/7
[#8]: https://github.com/Jasmine-G-uo/tablequeue/pull/8
[#9]: https://github.com/Jasmine-G-uo/tablequeue/issues/9
[#10]: https://github.com/Jasmine-G-uo/tablequeue/issues/10
[#11]: https://github.com/Jasmine-G-uo/tablequeue/issues/11
[#17]: https://github.com/Jasmine-G-uo/tablequeue/issues/17
[m5]: https://github.com/Jasmine-G-uo/tablequeue/commit/8780e98544964aff07cec95f4d46c23d7128ba37
[m6]: https://github.com/Jasmine-G-uo/tablequeue/commit/865ba78cb605f480d5d54d1069a8344b433aac71
[m7]: https://github.com/Jasmine-G-uo/tablequeue/commit/52d6428a7c45d5a91df451350e48f86a800f6020
[m8]: https://github.com/Jasmine-G-uo/tablequeue/commit/3debc486e253a43d6f893671afdd496bda3a6ff6
