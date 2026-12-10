# Working with AI agents

This record covers how I directed the AI agents that worked on my Project 3 issues. It has two
parts:

- a **decision log** for Sprint 2 (issues [#9], [#12], [#14], [#16], [#21]): the situations where
  I set direction, what I decided, and where the result landed;
- an index of the **session logs**, which show the agents' own work in Sprint 1 and in HW5.

**The decision-log entries are summaries, not transcripts.** Each one restates the exchange in my
words: the situation, the direction I gave, what the agents did, and the PR or issue where the
result can be checked. The session logs are different: they quote trimmed excerpts copied from the
agent sessions, each followed by an annotation.

The setup in Sprint 2: a coordinating assistant ran two Claude Code agents per issue, a **writer**
that plans and implements and a separate, read-only **reviewer**. I made the scope, design and
merge decisions; my project partner reviews every pull request on GitHub.

## Decision log (Sprint 2)

### 1. Writer/reviewer loop before any code reaches GitHub

**Situation.** I wanted each pull request to arrive at partner review already free of the issues a
reviewer would send back.

**Direction.** The writer drafts a plan; the reviewer reviews it until nothing is blocking; only
then does the writer implement, and the reviewer reviews the code. The writer may push and open the
pull request only after the reviewer approves. Merging stays with me.

**Result.** Every one of my Sprint 2 PRs was approved by the reviewer before it was pushed. For
example, the [#9] plan took two rounds and the code one ([#19]). [#21] had no plan file; its
one-line plan was in the issue, and the reviewer reviewed the change ([#22]). The partner's
reviews of [#18], [#19], [#20], [#22] and [#24] found no blocking issues.

### 2. Design options before UI code

**Situation.** [#14] needed the first real UI, and generated UI tends to look generic.

**Direction.** No UI code until I had chosen a design. The agents had to follow the
frontend-design skill, produce distinct options with palettes, type scales, wireframes and contrast
ratios, and show phone and desktop layouts.

**Result.** Seven option rounds, each checked by the reviewer for WCAG AA contrast before I saw it.
I rejected options I found too loud or hard to read, and asked for a calm pale base with a thick
progress ring. When I reviewed the ring, I noticed that the number in its centre (the queue number)
read like a count of parties ahead; the final design shows the count of parties ahead in the centre
and the queue number only when the guest is called ([#23]).

### 3. Manual testing finds what tests did not

**Situation.** All 16 criteria of [#14] were green, but I tried the app locally before asking for
review.

**Direction.** I reported two problems: the home page told desktop users to use their phone, and a
failed registration cleared the email field. Fix both test-first.

**Result.** Two red/green pairs on [#23]: a test that bans device-specific copy, and tests that the
email (never the password) survives a refused register or sign-in.

### 4. Fail-closed deployment and supply-chain checks

**Situation.** [#16] runs database migrations during every Vercel build, so a misconfigured preview
could migrate the production database.

**Direction.** A preview build must refuse to run unless it can show it is not targeting
production. I added the production host to the preview environment so the guard can compare.

**Result.** The reviewer reproduced two ways around the first guard (a missing environment marker
and a pasted connection string); both were fixed test-first. It also showed that a recommended
helper package would pull a process-spawning library into every serverless function, so it was
dropped. My partner then suggested checking the runtime database URL too; I asked for it, and it
landed test-first before merge ([#24]).

### 5. Security advisory handled as its own change

**Situation.** A new critical advisory in a transitive dev dependency turned the audit job red on
every branch.

**Direction.** Fix it in a separate, lockfile-only pull request on `main`, tracked as issue [#21],
not inside feature work.

**Result.** [#22] bumped one package after the reviewer compared the old and new package contents;
the remaining lockfile gap became [#25].

### 6. Accurate records

**Situation.** Course records and PR descriptions are read by graders and teammates.

**Direction.** Records must be accurate and professional: state what each agent and each person
did, no overclaiming, no personal data, and requirements checked line by line against the
assignment. When HW5 turned out to be an individual assignment, move my records to their own folder
and write them in the first person.

**Result.** The reviewer caught an example email in the [#14] plan that resembled a real person's
name; it was replaced before anything was pushed ([#23]). My HW5 records live in
[`docs/hw5/jasmine-g-uo/`](../hw5/jasmine-g-uo/README.md), with an index of what to read for each
part ([#12], [#20]).

### 7. Pre-review gates before anything is pushed

**Situation.** Once [#27] merged (delivering [#13]), the project had `/review-pr` and the
`security-reviewer` agent. On [#23], my partner's Playwright run of the guest flow had found three
problems: the screen-reader status still said the table was ready after seating, `next dev` logged
a prerender error, and two bcrypt tests timed out on a slower machine. Our own final checks in the
real app then found a fourth: a message that never appeared after a stale Leave.

**Direction.** Before any push, the writer runs `security-reviewer` and the `/review-pr`
C.L.E.A.R. checklist, in a session that did not write the change, on the local diff. When the
change has a UI, the writer also walks the real app in a browser, and the reviewer repeats the walk
before approving. Each finding is fixed test-first or recorded with a reason.

**Result.** On [#23], `/review-pr` approved with five non-blocking items and `security-reviewer`
found nothing blocking; two of its non-blocking findings were fixed test-first. The writer walked
the whole guest flow in `next dev` and in a production build at phone and desktop widths, and the
reviewer ran its own Playwright walk before approving. On [#30], both gates ran on the local diff
before review and found nothing blocking; their non-blocking findings were fixed test-first or
recorded with reasons in the pull request.

## Session logs

Annotated excerpts from the agent sessions. Each log says how it was trimmed; quoted text is
copied, not reworded.

| Log                                                    | Sprint | What it shows                                                                                                                                                                                            |
| ------------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [HW4 session log](../hw4/session-log.md)               | 1      | Spec brainstorming, subagent reviews of the PRD and plan, CLAUDE.md and permission checks, context management, Explore → Plan → Implement → Commit for auth, TDD for the queue domain, and review fixes. |
| [HW5 task 1](../hw5/jasmine-g-uo/task-1-session.md)    | 2      | `/tdd-issue` v1 building all nine criteria of [#9] in two headless sessions, including two predicted first-run passes (criteria 5 and 6) pinned with mutants.                                            |
| [HW5 task 2](../hw5/jasmine-g-uo/task-2-session.md)    | 2      | `/tdd-issue` v1 building criteria 1–7 of [#14], run with an appended scope prompt because v1 had no way to stop early.                                                                                   |
| [HW5 task 3](../hw5/jasmine-g-uo/task-3-v2-session.md) | 2      | `/tdd-issue` v2's first real run, building criteria 8–16 of [#14], stopping after criterion 8 with questions and then finishing.                                                                         |

[#9]: https://github.com/Jasmine-G-uo/tablequeue/issues/9
[#12]: https://github.com/Jasmine-G-uo/tablequeue/issues/12
[#13]: https://github.com/Jasmine-G-uo/tablequeue/issues/13
[#14]: https://github.com/Jasmine-G-uo/tablequeue/issues/14
[#16]: https://github.com/Jasmine-G-uo/tablequeue/issues/16
[#18]: https://github.com/Jasmine-G-uo/tablequeue/pull/18
[#19]: https://github.com/Jasmine-G-uo/tablequeue/pull/19
[#20]: https://github.com/Jasmine-G-uo/tablequeue/pull/20
[#21]: https://github.com/Jasmine-G-uo/tablequeue/issues/21
[#22]: https://github.com/Jasmine-G-uo/tablequeue/pull/22
[#23]: https://github.com/Jasmine-G-uo/tablequeue/pull/23
[#24]: https://github.com/Jasmine-G-uo/tablequeue/pull/24
[#25]: https://github.com/Jasmine-G-uo/tablequeue/issues/25
[#27]: https://github.com/Jasmine-G-uo/tablequeue/pull/27
[#30]: https://github.com/Jasmine-G-uo/tablequeue/pull/30
