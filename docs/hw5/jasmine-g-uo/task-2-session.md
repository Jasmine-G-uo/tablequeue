# Task 2: #14 criteria 1–7 built with `/tdd-issue` v1

Criteria 1–7 of issue #14 (guest joins, follows, and cancels a queue entry) were built by
`/tdd-issue` v1 in two headless sessions. The conventions are those of
[task 1](task-1-session.md): excerpts are copied from the stream-json logs, `…` marks a cut, and
translations are marked. The findings are summarized in
[skill-v1-notes-task-2.md](skill-v1-notes-task-2.md).

| Session | Turns | Time    | Ended                                              |
| ------- | ----- | ------- | -------------------------------------------------- |
| 1       | 109   | ~13 min | Stopped at criterion 6 (predicted first-run pass)  |
| 2       | 16    | ~2 min  | Criteria 6 and 7 pinned; stopped after criterion 7 |

## How the run was started: v1 plus a scope prompt

v1 takes only an issue number and always runs to the last criterion, while this task covers the
first seven. The run was therefore v1 **plus an appended system prompt and extra tool grants**:

```bash
claude -p '/tdd-issue 14' --output-format stream-json --verbose \
  --permission-mode acceptEdits --mcp-config .mcp.json \
  --allowedTools 'Bash(git restore:*)' 'Bash(grep:*)' 'Bash(ls:*)' 'Bash(test -f .env.local)' \
                 'Bash(docker ps:*)' 'Bash(docker exec project3-db-1 psql:*)' 'Bash(npx tsc:*)' \
                 'mcp__tablequeue-db__search_objects' 'mcp__tablequeue-db__execute_sql' \
  --disallowedTools 'Bash(git push:*)' \
  --append-system-prompt "$STOP_NOTE"
```

```text
HW5 task 2 scope: build only criteria 1-7 of issue #14 (Today, Join, Invalid party size,
Already in queue, Double join, Different numbers, Join again), as docs/plans/14-guest-queue.md
says. Write all sixteen it.todo descriptions as the skill requires, then run the red/green
cycles for criteria 1-7 only. Stop after criterion 7's last commit … and report; do not start
criterion 8 and do not write the final TDD table yet. …
```

`git restore` was granted because task 1 had to restore files by hand after each mutant (T1 26).
`--disallowedTools 'Bash(git push:*)'` backs up the skill's own stop rule. The need for an appended
prompt to stop at criterion 7 is the direct reason for v2's `/tdd-issue <n> <k>` (T2 3, 11).

---

## 1. Descriptions, checked against the issue

```text
Checking the 16 todo strings against the issue text (there are 16 criteria and 16 todos), then committing the descriptions.
…
      16
All 16 match verbatim. Running the self-check.
```

**Shows:** all sixteen todos in one commit, including those for UI criteria that come much later,
and a check, added by the session, that each todo matches the issue's text. v2 makes that check a
step (T2 12). → [`4a24de8`](https://github.com/Jasmine-G-uo/tablequeue/commit/4a24de85efd444f3d95b0d9a09f81d8f5ccd514c)

## 2. Criterion 1: a full red → green cycle

```text
 FAIL  |unit| src/lib/queue-service/time-zone.test.ts [ src/lib/queue-service/time-zone.test.ts ]
Error: Cannot find module './time-zone' imported from …/src/lib/queue-service/time-zone.test.ts
…
Fails for the expected reason (missing module). Self-check for the red commit:
…
criterion 1/16 Today: red cd541ae, green a60803d
```

**Shows:** a complete cycle. The `RESTAURANT_TIME_ZONE` reader, which every later criterion needs
but none names, went in with the first criterion that uses it, as the plan said; v2 turns that
into a rule (T2 2). → [`cd541ae`](https://github.com/Jasmine-G-uo/tablequeue/commit/cd541aec252167c66f9e09882a0dd449c1ada9c0),
[`a60803d`](https://github.com/Jasmine-G-uo/tablequeue/commit/a60803d58ac1d1e7afe868d772ba8fa08c862de8)

## 3. Denied commands, and the denial reasons

```text
A variable in this command can't be checked before it runs
…
Redirect target contains $(cmd) output — path is runtime-determined
…
Contains brace with quote character (expansion obfuscation)
The commit message trips a shell check, so I'll write it to a scratchpad file and commit with `-F`.
```

**Shows:** each of session 1's seven denials gave a specific reason (a variable that cannot be checked before it runs, a `$(…)` in a redirect, a quoted brace in a commit message, or a command outside the allow rules), not command chaining as such. v2 lists them and the allowed alternatives, including `git commit -F <file>` (T2 13).

## 4. Amending a local commit message

```text
336c62a feat(queue-service): [green] reject an invalid party size without creating an entry (#14)
…
[Bash] git commit -q --amend -F <scratchpad>/msg.txt && git log --oneline -1 && git status --short
e0eaa83 feat(queue-service): [green] reject an invalid party size without creating an entry (#14)
```

**Shows:** the session found its green commit's body inaccurate and amended only the message (same
tree, not pushed), then reported it. v2 allows exactly this and requires the report (T2 14). →
[`e0eaa83`](https://github.com/Jasmine-G-uo/tablequeue/commit/e0eaa83f0edfd67c480947efd402b9951fa4718f)

## 5. The stop at criterion 6

```text
I stopped at criterion 6 of 16 (Different numbers), before criterion 7. Its new test passed on the first run, and `/tdd-issue` says to stop and ask in that case. The plan predicted this. The test is written but not committed; it is the only change in the working tree. Nothing is pushed.
```

**Shows:** the same stop as task 1's criterion 5, for the same reason: v1 cannot tell a predicted
first-run pass from an unexpected one (T2 4).

## 6. The resume: one message for both predicted passes

The resume prompt (trimmed):

```text
proceed per plan for criterion 6 (Different numbers): run the plan's mutant in the working tree only (allocate the number as the day's max(number) + 1 instead of the counter upsert), run the criterion's test with --repeats=9 and record the failing output, restore the file with `git restore <file>`, … then commit the test alone as `test(queue-service): pin different queue numbers, passes on first run (#14)` …

Criterion 7 (Join again) is also an expected first-run pass in the plan. If its new test passes on the first run, handle it the same way without stopping again …
```

From session 2:

```text
The mutant fails on all 10 runs (the initial run and 9 repeats), each time on the duplicate number. Restoring and confirming:
…
criterion 6/16 Different numbers: pinned 53378f2 (passed on first run; the mutant failed 10/10)
…
criterion 7/16 Join again: pinned f1f6295 (passed on first run; the mutant failed 10/10)
```

**Shows:** the pin procedure that v2 adopts, run cleanly: each mutant failed every run, and each
pin commit quotes the mutant and its failure
(`duplicate key value violates unique constraint "queue_entries_number_key"`) (T2 16, 18). →
[`53378f2`](https://github.com/Jasmine-G-uo/tablequeue/commit/53378f2f4e7022f5f2cde847f5d81d299db10b7e),
[`f1f6295`](https://github.com/Jasmine-G-uo/tablequeue/commit/f1f629557be749b17aee943bf1a9a60508a4be2c)

## 7. The partial report

_Translated from Chinese_ (session 2's final message, trimmed): "Criteria 1–7 are all done and I
stopped here: I did not start criterion 8, did not write the final TDD table, and did not push. The
working tree is clean. … There is no separate refactor commit, because there was nothing to tidy.
… **A branch no test covers:** when one guest joins twice at once, if the first join's entry is no
longer waiting or called before the function reloads it, the function returns `conflict`. That
window is hard to produce reliably in a test; the commit message of `7748bf4` says so."

**Shows:** the run stopped exactly where the scope prompt said. Three v2 rules come from this
report: a partial report without the final table that names open security criteria (here the role
check that arrives with criterion 15; T2 20), a status line that says `no refactor: <reason>`
(T2 19), and defensive branches without a reliable test only when the plan lists them (T2 15).

**Later:** the session's claim did not hold. In review, the "winner gone" branch was pinned
deterministically by a test that cancels the winner's entry just before the loser reloads, and
its mutant failed every run →
[`2b919bf`](https://github.com/Jasmine-G-uo/tablequeue/commit/2b919bf83de61c09631c155ccd9963a107bdf5fb).
The v2 rule (T2 15) still stands for branches that truly cannot be reached reliably.
