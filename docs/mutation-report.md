# Mutation testing report: queue domain

- Issue: #35 · Plan: [plans/35-mutation-testing.md](plans/35-mutation-testing.md)
- Tool: Stryker `10.1.1` with `@stryker-mutator/vitest-runner` `10.1.1`, Vitest `5.1.1`
- Command: `npm run test:mutation` (config `stryker.config.mjs`, tests from
  `vitest.stryker.config.mts`)
- Mutated: `src/lib/queue/**/*.ts` without test files, which today is `src/lib/queue/queue.ts`
- Tests: the queue unit tests only (`src/lib/queue/**/*.test.ts`, 174 tests: 167 example tests in
  `queue.test.ts` and 7 property tests in `queue.property.test.ts` from #34; the property tests
  leave the score unchanged)
- Threshold: `thresholds.break = 95`; the run exits 1 below it

## Score

| File       | Score     | Mutants | Killed | Survived | Timed out | No coverage | Errors |
| ---------- | --------- | ------- | ------ | -------- | --------- | ----------- | ------ |
| `queue.ts` | **97.50** | 160     | 156    | 4        | 0         | 0           | 0      |

The first run, before any new test, scored 96.88 (155 killed, 5 survived). One survivor was a real
gap and is now killed by a test; the other four are equivalent mutants. A run takes about 6 s on a
developer machine (7 test-runner processes, 7.6 tests per mutant on average).

## Killed by a new test

| Mutant                                                                      | Test                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M2 `queue.ts:144` `if (actor.role !== "staff")` → `if (false)` (`callNext`) | `refuses a guest pressing call next when nobody is waiting, without revealing that` (`queue.test.ts`, "Wrong role"; commit `dbf266b`). With a waiting entry `transition` still refused the guest, so the old test passed; on a queue with nobody waiting the mutant answered a guest with `queue_empty` instead of `forbidden`. |

## Equivalent mutants (still surviving)

| Mutant                                                                            | Why no test can kill it                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 `queue.ts:41` `typeof input === "number" &&` → `true &&` (`validatePartySize`) | `Number.isInteger` returns `false` for every non-number without coercion (`"3"`, `null`, `3n`, `new Number(3)`), so the result never changes. The check stays because TypeScript needs it to narrow `unknown` to `number`.                                                         |
| M3 `queue.ts:100` `seated: []` → `seated: ["Stryker was here"]` (`NEXT_STATUSES`) | The array is never read. `NEXT_STATUSES` is read only in `transition` (`queue.ts:131`), after `!isActive(entry, serviceDay) \|\|`; a `seated`, `skipped`, or `cancelled` entry is never active, so the `\|\|` short-circuits before `NEXT_STATUSES[entry.status]` for every input. |
| M4 `queue.ts:101` `skipped: []` → `skipped: ["Stryker was here"]`                 | Same reason as M3.                                                                                                                                                                                                                                                                 |
| M5 `queue.ts:102` `cancelled: []` → `cancelled: ["Stryker was here"]`             | Same reason as M3.                                                                                                                                                                                                                                                                 |

Even a test that cast an unknown string to `QueueStatus` as the target could not kill M3–M5:
`ROLE_FOR[to]` is then `undefined`, so the role check
(`allowedRole !== null && actor.role !== allowedRole`) returns `forbidden` before the status table
is reached. The equivalent mutants are
left in the run (no `// Stryker disable` comments), so the score counts them.

## Updating this report

Run `npm run test:mutation` after changing `src/lib/queue/`. Stryker writes the full report to
`reports/mutation/mutation.html` (git-ignored). A new survivor is either killed by a test, committed
as `docs/claude/testing.md` describes, or added to the equivalent table above with a reason.
