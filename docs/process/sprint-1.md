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

Sprint 1 has two standups, one short of the Project 3 minimum of three per partner. We posted
them at milestones (mid-sprint and at the close) and set no fixed cadence. The retrospective below
turns this into an action item, and Sprint 2 posted four standups on a regular cadence
([sprint-2.md](sprint-2.md#standups)).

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
- The standups, review, and retrospective sections of this file were written up in Sprint 2
  under [#11]: the standups and review in [#32], the retrospective and feedback in the Sprint 2
  records pull request.

## Retrospective

### What went well

- **Every planned point shipped.** All four pull requests were opened on 2026-11-20 and reviewed by
  the partner the next day, and all four merged on 2026-11-22.
- **The partner reviews caught real defects before merge.** The [#5 review][r5] found that
  admins could bypass the protection on `main` and that the counter upsert in the plan had no
  conflict target, so PostgreSQL would reject it. The [#8 review][r8] found that the HW4 record
  did not say who wrote criteria 9–12 of [#3]. The admin bypass was closed in the repository
  settings, and the other two were fixed the same day ([`f3c9d66`][c-f3c9d66],
  [`5a17001`][c-5a17001]).
- **The TDD history is easy to audit.** In [#7] every red commit touches only `queue.test.ts`
  and every green commit only `queue.ts`; [#6] has one red → green cycle per criterion.
- **Spec before code.** The PRD and the plan were each revised after an independent review
  (`docs/reviews/`) before any feature branch started.

### What to improve

- **Standups.** Two standups, posted at milestones, left Sprint 1 one short of the minimum.
- **Stacked branches.** [#6] and [#7] were cut from an older tip of [#5], so each needed the
  updated [#5] merged in before it could merge (noted in the [#6][r6] and [#7][r7] reviews).
- **Review findings that outgrew their pull request.** Moving `serviceDayFor` out of the domain
  left the midnight boundary without a test ([#7 review][r7]), and the coverage gate counted only
  unit tests ([#6 review][r6]). Both needed issues of their own.
- **Reviews had no fixed structure.** The Sprint 1 reviews were lists of blocking and
  non-blocking items, so a reader could not see at a glance that every area (context, logic,
  tests, architecture, risk) had been checked.

### Action items

| Action                                                                                                   | Owner                           | Outcome in Sprint 2                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Post standups on a regular cadence: one team post with a Done / Next / Blockers section for each partner | Jiaying (Sprint 2 Scrum Master) | Done: four standups, 2026-12-02 to 2026-12-14 ([sprint-2.md](sprint-2.md#standups))                                                                                                                                                                                                                                                                                                                                                                                 |
| Make the midnight, UTC-vs-local, and DST tests for `serviceDayFor` criteria of [#9]                      | Jiaying                         | Done in [#19]                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Count integration-test coverage in the coverage gate ([#10], folded into [#17])                          | Chengling                       | Done in [#44]: one merged report and 80% gates on `src/lib/auth/**` and `src/lib/queue-service/**`                                                                                                                                                                                                                                                                                                                                                                  |
| Review every pull request with one checklist (C.L.E.A.R.) and a security sub-agent                       | Chengling ([#13])               | Partly: `/review-pr` and `security-reviewer` merged in [#27]. Chengling's reviews of [#23], [#24], [#30]–[#32], [#37]–[#40], and [#45] used the full C.L.E.A.R. format. Jiaying's approvals of [#27], [#29], [#41], [#43], and [#44] at merge time were short; each of those pull requests carries the automated C.L.E.A.R. review from CI, and Jiaying followed up with full post-merge C.L.E.A.R. reviews of [#41][j41], [#43][j43], and [#44][j44] on 2026-12-14 |
| Branch a stacked pull request from the latest tip of its base, and merge `main` in before merge          | Each pull request's author      | Followed: for example, [#29] retargeted to `main` when [#27] merged                                                                                                                                                                                                                                                                                                                                                                                                 |

## Feedback for each partner

**For Chengling, from Jiaying.** Your reviews of [#5][r5]–[#8][r8] on 2026-11-21 found problems that
CI could not catch. You read the branch-protection API and showed that admins could bypass `main`,
which our own security doc called the real backstop. You also caught that the counter upsert would
fail in PostgreSQL, and on [#8] you traced the issue's edit history to show that criteria 9–12 of
[#3] were added later, which kept the HW4 record accurate. Every blocking item came with a concrete
fix, so the follow-up took less than a day, and two of your suggestions became Sprint 2 work: the
service-day tests in [#9] and the merged coverage gate in [#17].

**For Jiaying, from Chengling.** You opened all four pull requests on the first day, so I could
review them together against their issues' acceptance criteria. The TDD history in [#7] was simple
to verify, and you disclosed the two commits that broke typecheck along with the commit that fixed
them. You answered every review item one by one ([reply on #5][reply5]) and pushed the fixes within
a day. One thing to try next time: branch stacked pull requests from the latest tip of their base,
which would have saved the extra merge round on [#6] and [#7].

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
[#19]: https://github.com/Jasmine-G-uo/tablequeue/pull/19
[#27]: https://github.com/Jasmine-G-uo/tablequeue/pull/27
[#29]: https://github.com/Jasmine-G-uo/tablequeue/pull/29
[#41]: https://github.com/Jasmine-G-uo/tablequeue/pull/41
[#43]: https://github.com/Jasmine-G-uo/tablequeue/pull/43
[j41]: https://github.com/Jasmine-G-uo/tablequeue/pull/41#issuecomment-7724230547
[j43]: https://github.com/Jasmine-G-uo/tablequeue/pull/43#issuecomment-7724230953
[j44]: https://github.com/Jasmine-G-uo/tablequeue/pull/44#issuecomment-7724231403
[#32]: https://github.com/Jasmine-G-uo/tablequeue/pull/32
[#44]: https://github.com/Jasmine-G-uo/tablequeue/pull/44
[#23]: https://github.com/Jasmine-G-uo/tablequeue/pull/23
[#24]: https://github.com/Jasmine-G-uo/tablequeue/pull/24
[#30]: https://github.com/Jasmine-G-uo/tablequeue/pull/30
[#37]: https://github.com/Jasmine-G-uo/tablequeue/pull/37
[#40]: https://github.com/Jasmine-G-uo/tablequeue/pull/40
[#45]: https://github.com/Jasmine-G-uo/tablequeue/pull/45
[#13]: https://github.com/Jasmine-G-uo/tablequeue/issues/13
[r5]: https://github.com/Jasmine-G-uo/tablequeue/pull/5#pullrequestreview-6007666108
[r6]: https://github.com/Jasmine-G-uo/tablequeue/pull/6#pullrequestreview-6007684720
[r7]: https://github.com/Jasmine-G-uo/tablequeue/pull/7#pullrequestreview-6007880787
[r8]: https://github.com/Jasmine-G-uo/tablequeue/pull/8#pullrequestreview-6007926787
[reply5]: https://github.com/Jasmine-G-uo/tablequeue/pull/5#issuecomment-7074290742
[c-f3c9d66]: https://github.com/Jasmine-G-uo/tablequeue/commit/f3c9d66108a5464c6afc1ec0cdbffa5ea4bb04f9
[c-5a17001]: https://github.com/Jasmine-G-uo/tablequeue/commit/5a17001002ca43ed1d20aab0676cf94fca075acc
[m5]: https://github.com/Jasmine-G-uo/tablequeue/commit/8780e98544964aff07cec95f4d46c23d7128ba37
[m6]: https://github.com/Jasmine-G-uo/tablequeue/commit/865ba78cb605f480d5d54d1069a8344b433aac71
[m7]: https://github.com/Jasmine-G-uo/tablequeue/commit/52d6428a7c45d5a91df451350e48f86a800f6020
[m8]: https://github.com/Jasmine-G-uo/tablequeue/commit/3debc486e253a43d6f893671afdd496bda3a6ff6
