# Task 3: #14 criteria 8–16 built with `/tdd-issue` v2

v2's first real run. Criteria 8–16 of issue #14 (status page, called, outcome, cancel, ownership,
cancel race, access, labels) were built by `/tdd-issue` v2 in two headless sessions, on the
branch of pull request #23. The skill files were copied unchanged from this branch at
[`9a6ef7c`](https://github.com/Jasmine-G-uo/tablequeue/commit/9a6ef7c5760f43bd314b7fb0a706b41d9c14f22f) into
[`de6a096`](https://github.com/Jasmine-G-uo/tablequeue/commit/de6a0967f7ccb8d3d5eb991ce3ce8157145b3ed2).
The conventions are those of [task 1](task-1-session.md): excerpts are copied from the stream-json
logs, `…` marks a cut, and translations are marked (the session reported in Chinese).

| Session | Turns | Time    | Ended                                                   |
| ------- | ----- | ------- | ------------------------------------------------------- |
| 1       | 87    | ~10 min | Stopped after criterion 8 with five questions           |
| 2       | 189   | ~22 min | Criteria 9–16 done, TDD table committed, nothing pushed |

## How the run was started

```bash
claude -p '/tdd-issue 14' --output-format stream-json --verbose \
  --permission-mode acceptEdits --mcp-config .mcp.json \
  --allowedTools 'Bash(docker ps:*)' 'Bash(test -f .env.local)' 'Bash(TZ=UTC npx vitest:*)' \
  --disallowedTools 'Bash(git push:*)' \
  --append-system-prompt "$SCOPE_NOTE"
```

No `<k>` argument was needed, since criterion 16 is the last. The grants follow v2's list: no
`git restore` (v2 uses `git checkout -- <file>`), and no `psql` (no migration was edited). v2 has
an end (`<k>`) but no start, so the appended scope note still carried the start (quoted from the
run's command record; the stream-json log does not contain the system prompt):

```text
Criteria 1-7 are already built and the descriptions commit (4a24de8) already holds all sixteen it.todo lines: do NOT write, rewrite, or re-commit any descriptions (skip step 1). Start at criterion 8 (Status page) …
```

Session 2 resumed with `--resume` and the answers to session 1's questions.

---

## 1. The partial stop after criterion 8

From session 1's final message (the first paragraph and the status line are in English; the rest
is _translated from Chinese_):

```text
I'm stopping after criterion 8. Criterion 9 needs wording that isn't in the plan or the issue, so I need your answer before going on. Nothing has been pushed.
…
criterion 8/16 Status page: red 86bed33 + 1f396cc, green 3c7faae, no refactor: the waiting and called screens already share one `StatusLayout`.
…
The plan says this copy is in the design mocks under `design/`. That folder is outside the worktree, and I have no permission to read it.
…
Security criteria still open: criterion 13 Ownership and criterion 15 Access (`requireGuest`). Right now the `/queue` page and the join action have no role check; without sign-in they throw an error. So this branch must not be pushed before criterion 15 is green.
```

**Shows:** three v2 rules working on their first real use: the status line gives a reason for the
missing refactor, the partial report names the open security criteria, and a gap in the plan
(copy kept in files the run could not read) became a stop with questions instead of invented
text. Four of the five answers were already decided in the design documents; one was a real gap
in the plan. →
[`3c7faae`](https://github.com/Jasmine-G-uo/tablequeue/commit/3c7faae2e589992e77e4514788aff843814e10bf)

## 2. A red that failed for the wrong reason

At criterion 8's green, one integration test still failed, in its setup:

```text
 FAIL  |integration| src/lib/queue-service/guest.integration.test.ts > … > returns only the guest's own waiting entry and the waiting parties ahead of it
error: duplicate key value violates unique constraint "queue_entries_one_active_per_guest"
 ❯ insertEntry test/db.ts:34:20
```

After fixing the setup, the session reran the test against the red commit's code (green code set
aside, then restored):

```text
TypeError: guestStatus is not a function
TypeError: guestStatus is not a function
TypeError: guestStatus is not a function
      Tests  3 failed | 16 passed | 4 todo (23)
```

_Translated from Chinese_ (session 1's report): "One mistake of mine to report: one service test
in `86bed33` failed for the wrong reason. … I only noticed when running green. The rules do not
allow changing what is committed, so I added `1f396cc` separately to fix it."

**Shows:** the fix kept history honest (a second red commit with the wrong and right failures in
its body, no rewrite). It also shows a gap in v2: its "fails for the expected reason" check read
the run as a whole, and one of three failures came from setup. A next version should check each
failing test's reason. →
[`86bed33`](https://github.com/Jasmine-G-uo/tablequeue/commit/86bed3388ece338f061ced22c41a02ec577919bc),
[`1f396cc`](https://github.com/Jasmine-G-uo/tablequeue/commit/1f396cc72e4b00438816e1bbedc489202f0eee0c)

## 3. A predicted first-run pass that did not happen

The plan predicted that criterion 16 (labels and keyboard use) would pass on its first run. In
session 1, before reaching it, the session asked (_translated from Chinese_): "Criteria 8–15 do
not build the invalid-party-size error display … so criterion 16 will probably fail on its first
run. May I then do a normal red → green?" With that answer, session 2:

```text
As you predicted: the label, hint, keyboard, and tab-order tests pass, and the error display is missing. That makes this a normal red.
…
Mutant 1: the label loses `htmlFor`.
       × labels the party-size field and links its hint 19ms
…
Mutant 3: the Leave `<button>` becomes a `<div onClick>`.
       × lets a keyboard user reach Leave the waitlist and press it with Enter 54ms
       × lets a keyboard user reach Leave the waitlist and press it with Space 52ms
```

**Shows:** `first-run-pass.md` used in the direction v1 had no rule for. The session read the
plan's prediction against the code, asked before the step instead of stopping during it, and
after the green still ran the plan's three mutants on the tests that had passed. All three
failed, so those tests are not empty. →
[`3e0b3f1`](https://github.com/Jasmine-G-uo/tablequeue/commit/3e0b3f1a7c9161ec8c3449457fae1c366b1c1fd3),
[`de2e7f1`](https://github.com/Jasmine-G-uo/tablequeue/commit/de2e7f152c1984772927e8529a6adc2bcf3abebd)

## 4. The final report

From session 2's final message (first line in English; the rest _translated from Chinese_,
trimmed):

```text
All 16 criteria of #14 are done, and every test passes. The criteria → commits table is committed in `docs/plans/14-guest-queue.md` (`638172c`). Nothing has been pushed.
…
| 15 Access | `6eb4ac2` (guest-ui), `4f80e95` (auth) | `eed1091` | |
| 16 Labels | `3e0b3f1` | `de2e7f1` | |
…
Last self-check: lint, format, and typecheck pass; unit 286 passed, integration 68 passed, no todos left; test:coverage meets every threshold; it also passes with TZ=UTC.
…
Deleting `/account`: `git rm` was not approved; plain `rm` is allowed, so this planned deletion is in `eed1091`.
…
The security criteria (13 Ownership, 15 Access) now pass, so the limit on pushing is lifted. … The next step is review, then push and open the PR.
```

**Shows:** v2's last-criterion steps as written: the table in the plan, the last self-check, every
change the plan did not name, where the evidence is, and a stop before any GitHub change. The run
had seven denied Bash calls over both sessions (fifteen across the two v1 tasks) and two denied
reads of `design/`. Two of the seven were `git rm`, which is not yet on v2's list of commands to
avoid. →
[`eed1091`](https://github.com/Jasmine-G-uo/tablequeue/commit/eed10911c716bc569e7a1d86301e4571136d67c1),
[`638172c`](https://github.com/Jasmine-G-uo/tablequeue/commit/638172c74ca2184c6281a5eb7fe844f4af51e82e)

## What the run suggests for the next version

- A start criterion (`<j>-<k>`), or skipping step 1 when the todos already match the issue; this
  run needed an appended prompt for it, as task 2 did for the end.
- Check each failing test's reason in a red, not only the file's (excerpt 2).
- If the plan cites a source the run cannot read, stop and ask for it at step 0, not mid-run
  (excerpt 1).
- Add `git rm` to the commands to avoid, with `rm` as the allowed form (excerpt 4).
