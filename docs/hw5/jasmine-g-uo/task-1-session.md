# Task 1: #9 built with `/tdd-issue` v1

Issue #9 (queue schema, service day, and shared queue helpers) was built end to end by
`/tdd-issue` v1 in two headless Claude Code sessions. The excerpts below are copied from the
sessions' stream-json logs: `…` marks a cut, and nothing inside a quote is reworded. Each one
ends with what it shows and the commit it produced. The findings are summarized in
[skill-v1-notes-task-1.md](skill-v1-notes-task-1.md).

| Session | Turns | Time      | Ended                                   |
| ------- | ----- | --------- | --------------------------------------- |
| 1       | 60    | ~7.3 min  | Stopped at criterion 5 (first-run pass) |
| 2       | 86    | ~11.3 min | All nine criteria done, nothing pushed  |

Both sessions ran from the #9 worktree's repo root:

```bash
claude -p "/tdd-issue 9" --output-format stream-json --verbose --permission-mode acceptEdits \
  --mcp-config .mcp.json \
  --allowedTools "Bash(docker exec project3-db-1 psql:*)" "Bash(test -f .env.local)" \
                 "mcp__tablequeue-db__search_objects" "mcp__tablequeue-db__execute_sql"
```

`--mcp-config` loads the project MCP server in print mode. `--allowedTools` grants what the
project's allow rules do not: `docker exec … psql` on the local database, the `.env.local`
existence check, and the two MCP tools. Session 2 resumed the same session with the same flags,
plus grants for the `TZ=UTC` and `TZ=Asia/Tokyo` test runs, and a prompt that restated what the plan had already
decided:

```text
Proceed per plan ("Expected first-run passes", decided in plan review Q1): run the mutants in the working tree only (…), restore serviceDayFor, commit criterion 5's test alone as test(queue-service): pin <behavior>, passes on first run (#9) with the mutant and its failure in the body. … Then continue with criteria 7-9, … exactly as the plan says. Stop for anything the plan does not decide.
```

---

## 1. Step 0: preconditions

```text
[Bash] gh issue view 9; …; git branch --show-current; git status --short; …; ls docs/plans/;
       test -f .env.local && echo ".env.local exists" || echo ".env.local missing"
…
[Bash] docker ps --format '{{.Names}} {{.Status}}' | grep project3; docker exec project3-db-1 psql
       -U tablequeue -d tablequeue_test -c "SELECT name FROM schema_migrations ORDER BY name;"
 001_users.sql
 002_login_attempts.sql
(2 rows)
```

**Shows:** step 0 as written, with `.env.local` checked by existence only. The database check is
the session's own: v1 gives no check that works from a second worktree (T1 5). v2 uses
`docker ps --filter publish=5433`.

## 2. Descriptions first

```text
Everything passes: 4 unit todos and 5 integration todos, 9 in total. Committing, staging files by name:
…
47f9c75 test(queue-service): add test descriptions from issue (#9)
```

**Shows:** the nine criteria committed unchanged as `it.todo` in four test files, after the full
self-check. → [`47f9c75`](https://github.com/Jasmine-G-uo/tablequeue/commit/47f9c7555c8f33fb7cc81d4315fac03e5e82c4e1)

## 3. Criterion 1: red for the expected reason, then green

```text
 FAIL  |integration| src/lib/queue-service/schema.integration.test.ts > queue schema (PostgreSQL) > **Tables:** Migration `003_queue.sql` creates `queue_entries` …
error: relation "queue_entries" does not exist
…
dc552b6 test(db): [red] queue tables, columns, and checks (#9)
…
35948df feat(db): [green] create queue_entries and queue_counters (#9)
```

**Shows:** a missing table, one of the expected red reasons the skill lists. →
[`dc552b6`](https://github.com/Jasmine-G-uo/tablequeue/commit/dc552b65708358b457dd9d90d52c22fa981cf61a),
[`35948df`](https://github.com/Jasmine-G-uo/tablequeue/commit/35948df0bd711ca76336345b147467cda3379d64)

## 4. Criterion 2: one migration, several green steps

```text
[Bash] docker exec project3-db-1 psql -U tablequeue -d tablequeue_test -c "DROP TABLE IF EXISTS
       queue_entries, queue_counters; DELETE FROM schema_migrations WHERE name = '003_queue.sql';" && npx vitest run …
DROP TABLE
DELETE 1
      Tests  2 passed | 1 todo (3)
```

From the green commit's body:

```text
003 had already run on the local test database, so before the test run
its tables and schema_migrations row were dropped there (plan "Local
database reset") and globalSetup re-applied the edited file.
```

**Shows:** criteria 1–3 all edit `003_queue.sql`, which the migration runner applies only once,
so every later green step reset the test database. The procedure came from #9's plan; v2 makes it
a skill step (T1 6, 24). → [`2945bd8`](https://github.com/Jasmine-G-uo/tablequeue/commit/2945bd84c8802379df88bc87074a93ee39b63364)

## 5. Criterion 4: a red commit where typecheck fails on purpose

```text
This is the expected failure: the module `./service-day` doesn't exist yet. Self-check (typecheck should fail too, but only on this missing module):
…
src/lib/queue-service/service-day.test.ts(2,31): error TS2307: Cannot find module './service-day' or its corresponding type declarations.
```

**Shows:** v1's red-commit rule in use: lint and format pass, and the only failures are the new
test's expected ones. → [`355d54c`](https://github.com/Jasmine-G-uo/tablequeue/commit/355d54c3b238b9dc284f96d446d4494501d49c3b)

## 6. The MCP check after criterion 3

Once the migration was complete, the session applied it to the dev database and inspected the
schema through the read-only `tablequeue-db` server: two `search_objects` calls and two
`execute_sql` queries. The calls and results are in [mcp-demonstration.md](mcp-demonstration.md).

## 7. The stop at criterion 5

Session 1's final message (trimmed):

```text
I've stopped at criterion 5 as the skill requires: its test passed on the first run, so there is no red step yet. Your reply decides what happens next.
…
**What happened at criterion 5:** the test (`2026-11-21T03:00Z` in `America/Los_Angeles` gives `"2026-11-20"`) passed immediately. The plan predicted this in "Expected first-run passes": 23:59 in Los Angeles in November is already the next day in UTC, so criterion 4's test covers the same case, and any `Intl`-based implementation handles it. …

**If you reply "proceed per plan"**, I'll follow the plan's agreed steps for first-run passes:
1. **Mutation check:** temporarily swap in three wrong versions of `serviceDayFor` in the working tree (never committed), using the UTC date, a fixed −8 hour offset, and the machine's local date. Each has to make the expected test fail.
…
```

**Shows:** the stop rule working, with a report complete enough to decide on. The pass had been
predicted and its handling agreed in plan review, so the stop only cost a second session. v2 pins
predicted passes and keeps the stop for unpredicted ones (T1 7, 17).

## 8. The resume: mutation checks and a restore by hand

```text
     × **UTC vs local date:** An instant that is already the next day in UTC but still the same day in `America/Los_Angeles` gets the local date. 0ms
AssertionError: expected '2026-11-21' to be '2026-11-20' // Object.is equality
…
[Bash] git restore src/lib/queue-service/service-day.ts
This command requires approval
…
The permission settings require approval for `git restore`, so I'll write the committed content back with the Write tool instead, then confirm with `git diff` that it matches the commit exactly:
…
Both runs pass (the "Start at" times show 21:03 UTC and 06:03 Tokyo time, so `TZ` really took effect). Self-check, then commit:
```

**Shows:** each mutant failed its test, so the first-run tests are not empty, and the code does not
depend on the machine's time zone, which here is the criteria's own zone (T1 16). The restore had
to be done by hand; v2 uses `git checkout -- <file>`, which the allow rules cover (T1 26). →
[`3c92a37`](https://github.com/Jasmine-G-uo/tablequeue/commit/3c92a37f2a667782b20cd9c4ee6ac8f006b564c8),
[`5ec80cd`](https://github.com/Jasmine-G-uo/tablequeue/commit/5ec80cd57c047b94766af80688d35f38a847beba)

## 9. A denied loop, and the tool's own option

```text
[Bash] for i in 1 2 3 4 5; do npx vitest run --project integration src/lib/queue-service/entries.integration.test.ts 2>&1 | grep "Tests "; done
This Bash command contains multiple operations. The following part requires approval: grep "Tests "; done
…
The loop command needed approval, so I'll use Vitest's own repeat option (`--repeats`) instead to run each test several times in a row:
```

**Shows:** the race tests' repeat check, moved from a shell loop to `vitest --repeats=9`. Each of the task's eight denials gave a specific reason (the part of a compound command that needed approval, or a command outside the allow rules); v2 lists them and the allowed alternatives (T1 23). → [`71920a7`](https://github.com/Jasmine-G-uo/tablequeue/commit/71920a7622fc6873d55d63e6d813b442f911940d)

## 10. The coverage gate finds dead code after the last criterion

```text
ERROR: Coverage for branches (83.33%) does not meet "src/lib/queue-service/{service-day,http}.ts" threshold (90%)
…
No threshold error at the end; the gate passes. Committing the refactor, staging only `service-day.ts`:
```

**Shows:** the threshold was added only at the end, so an unreachable `?? ""` written in a green
step surfaced outside its criterion's cycle. The code was fixed and the threshold kept. v2 adds the
coverage line in the module's first green commit (T1 11, 27). →
[`6f332b0`](https://github.com/Jasmine-G-uo/tablequeue/commit/6f332b048ca43813be0e96246d06abf63620091b),
[`f42939c`](https://github.com/Jasmine-G-uo/tablequeue/commit/f42939ca7a766424bbe5ef25cfa2673a484aaf18)

## 11. The final report

Session 2's final message (trimmed):

```text
All 9 criteria of issue #9 are built test-first and the plan's wrap-up steps are done. Everything is in local commits on `feature/9-queue-schema`; I haven't pushed or touched GitHub. The working tree is clean.
…
**Three things the plan didn't spell out, and what I did:**
1. **The coverage gate failed at first** (`service-day.ts` branches at 83.33%, below 90%). … I didn't lower the threshold.
…
3. **In `docs/plan.md`'s Status line**, … I changed "(Sprint 1)" to "(Sprint 2)", since #9 is a Sprint 2 issue. …
```

**Shows:** the run ended where v1 says it should: the criteria → commits table in the plan file,
the last self-check, the open items, and no change on GitHub. v2 makes "report every change the
plan did not name" a rule (T1 29). →
[`37fc741`](https://github.com/Jasmine-G-uo/tablequeue/commit/37fc7413c4542c4d023e1f55b56e4bdfc5800cc0)
