# Testing strategy

## TDD is mandatory

Every behavior change is built red → green → refactor:

1. **Descriptions first.** The issue's acceptance criteria are the test descriptions, written by
   the team. Commit them unchanged as `it.todo(...)` before any implementation:
   `test(<scope>): add test descriptions from issue (#n)`.
2. **Red.** Turn one todo into a real test, run it, and confirm it fails for the expected reason.
   Commit `test(<scope>): [red] <behavior> (#n)` with the failing output in the commit body.
   If the plan predicted that the test passes on its first run (an earlier criterion's code
   already covers it), show it is not empty instead: break the code in the working tree only,
   once for each mutant the plan lists, and confirm the test fails each time. Then restore the
   code and commit the test alone as
   `test(<scope>): pin <behavior>, passes on first run (#n)`, with each mutant and its failure in
   the body. A first-run pass the plan did not predict is a stop.
3. **Green.** Write the minimum code that passes. Commit `feat(<scope>): [green] <behavior> (#n)`.
4. **Refactor** while green, when there is something worth improving:
   `refactor(<scope>): <what> (#n)`.
5. Repeat for every acceptance criterion. An issue is done only when all of its criteria pass in
   CI.

Never write implementation before a failing test exists for it, never weaken or delete a test to
make it pass, and never mark a criterion done without a test that proves it.

## Test pyramid

| Level       | Tool                         | Scope                                                                                                                      |
| ----------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Unit        | Vitest `unit` project (node) | Domain rules, validation, auth helpers, components (jsdom opt-in)                                                          |
| Integration | Vitest `integration` project | Migrations, auth flows, queue-service against real PostgreSQL, race conditions                                             |
| E2E         | Playwright (`e2e/`, #17)     | Guest joins, staff calls and seats, guest sees the outcome; `npm run test:e2e` on the built app, CI job "E2E (Playwright)" |

## Rules for good tests

- Name tests by behavior, in the words of the acceptance criterion.
- Inject time: pass `now` and the service day; never read the system clock inside the domain.
- Cover edge cases from the PRD: the first entry of the day, empty queue, midnight boundary,
  leftover entries, wrong role, someone else's entry, every invalid transition (table test over
  status × target × role).
- Race tests use two pooled connections fired with `Promise.all` and assert exactly one winner.
- No snapshot tests for logic; assert observable results and error codes.
- Property tests (fast-check, #34) live next to the example tests as `*.property.test.ts` in the
  `unit` project: plain `fc.assert(fc.property(…))` in an `it`, default runs, no fixed seed (a
  failure prints the seed and path to replay). Oracles come from the PRD, never from the function
  under test, and each property's mutants must fail before it is committed.

## Coverage

Coverage counts `src/lib/**`. `npm run test:coverage` runs the unit and integration projects in
one Vitest run, so there is one report and code reached only against PostgreSQL counts too. Like
`npm run test:integration`, it needs the test database (`docker compose up -d`,
`TEST_DATABASE_URL` in `.env.local`). Each module adds its own threshold line in
`vitest.config.mts` (`"src/lib/queue/**"`: at least 70%, aim for ~90% branches). CI's
"Unit tests + coverage" job runs it against a PostgreSQL service and fails below any threshold.

## Mutation testing

Coverage shows which code the tests run; mutation testing shows whether they would notice it
changing. `npm run test:mutation` runs Stryker on the queue domain (`src/lib/queue/**/*.ts`,
test files excluded) with only the queue unit tests (`vitest.stryker.config.mts`, never the
integration project). It takes a few seconds; run it after changing `src/lib/queue/`.

- `thresholds.break` is **95** (`stryker.config.mjs`): the command exits non-zero below it.
- A surviving mutant is either killed by a test, committed as above (a test that passes on its
  first run is a `pin` with that mutant as its evidence), or listed as equivalent with a
  one-line reason in [`docs/mutation-report.md`](../mutation-report.md).
- It is not a CI job; the HTML report goes to the git-ignored `reports/mutation/`.

## Self-check before every commit

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

Add `npm run test:integration` when the change touches the database or auth.
