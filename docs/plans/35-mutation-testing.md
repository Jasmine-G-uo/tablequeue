# #35 Mutation testing for the queue domain with Stryker

- Issue: #35 · Branch: `chore/35-mutation-testing` from `main` (`b658aba`)
- Requirements: Project 3 bonus item "Mutation testing with Stryker"; Testing & TDD;
  `docs/claude/testing.md`
- Module under test: queue-domain (`src/lib/queue/queue.ts`, tests in `queue.test.ts`)

## Explore findings

### What the repository has today

- `src/lib/queue/` holds two files: `queue.ts` (148 lines, pure, no imports) and `queue.test.ts`
  (166 of the 265 tests in the `unit` project). Line, branch, function, and statement coverage
  of `src/lib/queue/**` is 100%, gated at 90% in `vitest.config.mts`.
- `vitest.config.mts` defines two projects in one file: `unit` (node, jest-dom through
  `vitest.setup.ts`, React plugin) and `integration` (real PostgreSQL through
  `globalSetup: ./test/integration-global-setup.ts`, which throws without `TEST_DATABASE_URL`).
  Running Vitest on this config without a project filter would start the integration
  `globalSetup`.
- `.gitignore` ignores `/coverage`, `.next`, env files, and so on; nothing for Stryker.
  `.prettierignore` lists generated files. Prettier 3 also reads `.gitignore`, so a git-ignored
  folder is skipped by `format:check`. ESLint 9 (flat config) does not read `.gitignore`; its
  `globalIgnores` lists `.next/**`, `out/**`, `build/**`, `coverage/**`. `tsconfig.json` includes
  `**/*.ts` and `**/*.mts` and excludes only `node_modules`.
- CI (`ci.yml`) runs lint, typecheck, unit + coverage, integration, build, and `npm audit` (high
  level) on every pull request. A mutation job is optional for this issue and is not added (see
  Decisions).
- PR #39 (#34, fast-check) is open and also changes `package.json`, `package-lock.json`, and
  `docs/claude/testing.md` (a bullet under "Rules for good tests"), and adds
  `src/lib/queue/queue.property.test.ts`. Our testing.md section goes after "Coverage", so the
  text does not overlap. If #39 merges first, `origin/main` is merged in and the lockfile is
  regenerated with `npx npm@11.19.1 install` (never hand-merged), per `workflow.md`. The property
  test file would then match the Stryker test glob below, which is intended: it is a queue unit
  test and can kill mutants too.

### Stryker 10.1.1 (checked in a throwaway copy of the repository, not on this branch)

- `npm view`: `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` `10.1.1` are `latest`
  (published 2026-10-23); both need node `>=22.0.0` (we run 24); the runner's peers are
  `vitest >=2.0.0` and `@stryker-mutator/core 10.1.1`. Installed here: Vitest `5.1.1`.
- Installing both with `npx npm@11.19.1 install --save-dev --save-exact` **adds 170 packages to
  the lockfile and changes or removes none**.
- `npm audit --audit-level=high` still exits 0 (no high or critical). The full audit goes from 1
  low (`minimatch`, already on `main`) to 5 moderate: `minimatch` (Stryker core pulls
  `minimatch@10.2.6`, which more advisories cover), `qs` through `typed-rest-client` (Stryker's
  dashboard reporter client), and the two Stryker packages that depend on them. No fix is
  available for the `minimatch` path. These are dev-only and run only on a developer machine;
  the criterion ("nothing new" at `--audit-level=high`) holds.
- **The Vitest runner works with Vitest 5.1.** The runner chooses Vitest's modern test-name
  separator for `>=5.0.0-0` (`vitest-test-runner.js`), and a full run completed (below).
- **Runner options** (`vitest-runner/src-generated/vitest-runner-options.ts`): `configFile`,
  `dir`, `related` (default `true`), and `pool`. **There is no project option**: the runner calls
  `createVitest("test", { config: configFile, … })` and adds its setup file to every project of
  that config. So the queue tests are selected with a **dedicated Vitest config**, not a project
  filter.
- **Temp folders:** Stryker copies the project into `.stryker-tmp/sandbox-*` and writes
  `reports/mutation/mutation.{html,json}`. `cleanTempDir` defaults to `true` (delete after a
  successful run); `"always"` also deletes it after a failed run. In the trial a run below the
  break threshold still removed the sandbox, but an interrupted run would leave it, and a leftover
  sandbox holds copies of `src/**/*.ts` that `tsc` (`**/*.ts`) and ESLint would then check.
- **Trial run** (dedicated config below, all mutators, `break: 80`): 160 mutants in `queue.ts`,
  **155 killed, 5 survived, 0 timed out, 0 no coverage, 0 errors; score 96.88**; 7.5 tests per
  mutant on average; about 7 s wall time on this machine. With `break: 99` the same run printed
  `Final mutation score 96.88 under breaking threshold 99, setting exit code to 1 (failure).` and
  exited 1.

### The 5 surviving mutants

| #   | Location          | Mutant                                                         | Verdict                                                                                                                                                                                                                                    |
| --- | ----------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1  | `queue.ts:41:5`   | `typeof input === "number" &&` → `true &&` (validatePartySize) | **Equivalent.** `Number.isInteger` returns `false` for every non-number without coercion (`"3"`, `null`, `3n`, `new Number(3)`), so the result never changes. The check stays because TypeScript needs it to narrow `unknown` to `number`. |
| M2  | `queue.ts:144:7`  | `if (actor.role !== "staff")` → `if (false)` (callNext)        | **Killable: a real gap.** With a waiting entry, `transition` still refuses the guest (`ROLE_FOR.called` is staff), so the existing test passes. On an **empty** queue the mutant returns `queue_empty` to a guest instead of `forbidden`.  |
| M3  | `queue.ts:100:11` | `seated: []` → `seated: ["Stryker was here"]` (NEXT_STATUSES)  | **Equivalent.** `to` is a `QueueStatus`; no status equals `"Stryker was here"`, so `includes(to)` stays false for every valid target.                                                                                                      |
| M4  | `queue.ts:101:12` | `skipped: []` → `skipped: ["Stryker was here"]`                | **Equivalent.** Same reason as M3.                                                                                                                                                                                                         |
| M5  | `queue.ts:102:14` | `cancelled: []` → `cancelled: ["Stryker was here"]`            | **Equivalent.** Same reason as M3.                                                                                                                                                                                                         |

5 survivors is under the issue's limit of 15, so no follow-up issue is needed. M3–M5 could only
be killed by a test that passes a string outside `QueueStatus` with a type cast, which tests
nothing the app can do.
