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

| #   | Location          | Mutant                                                         | Verdict                                                                                                                                                                                                                                                                                            |
| --- | ----------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | `queue.ts:41:5`   | `typeof input === "number" &&` → `true &&` (validatePartySize) | **Equivalent.** `Number.isInteger` returns `false` for every non-number without coercion (`"3"`, `null`, `3n`, `new Number(3)`), so the result never changes. The check stays because TypeScript needs it to narrow `unknown` to `number`.                                                         |
| M2  | `queue.ts:144:7`  | `if (actor.role !== "staff")` → `if (false)` (callNext)        | **Killable: a real gap.** With a waiting entry, `transition` still refuses the guest (`ROLE_FOR.called` is staff), so the existing test passes. On an **empty** queue the mutant returns `queue_empty` to a guest instead of `forbidden`.                                                          |
| M3  | `queue.ts:100:11` | `seated: []` → `seated: ["Stryker was here"]` (NEXT_STATUSES)  | **Equivalent.** The array is never read. `NEXT_STATUSES` is read only in `transition` (`queue.ts:131`), after `!isActive(entry, serviceDay) \|\|`; a `seated`, `skipped`, or `cancelled` entry is never active, so the `\|\|` short-circuits before `NEXT_STATUSES[entry.status]` for every input. |
| M4  | `queue.ts:101:12` | `skipped: []` → `skipped: ["Stryker was here"]`                | **Equivalent.** Same reason as M3.                                                                                                                                                                                                                                                                 |
| M5  | `queue.ts:102:14` | `cancelled: []` → `cancelled: ["Stryker was here"]`            | **Equivalent.** Same reason as M3.                                                                                                                                                                                                                                                                 |

5 survivors is under the issue's limit of 15, so no follow-up issue is needed. Even a test that
cast an unknown string to `QueueStatus` as the target could not kill M3–M5: `ROLE_FOR[to]` is
then `undefined`, so the role check (`allowedRole !== null && actor.role !== allowedRole`)
returns `forbidden` before the status table is reached. `docs/mutation-report.md` uses the same
reasons.

## Plan

### Files

| File                                 | What                                                                                                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`, `package-lock.json`  | `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` exactly `10.1.1` (dev); script `test:mutation`                                                                                               |
| `stryker.config.mjs`                 | Stryker config (below)                                                                                                                                                                                    |
| `vitest.stryker.config.mts`          | Dedicated Vitest config: node, `include: ["src/lib/queue/**/*.test.ts"]`, `exclude: ["**/*.integration.test.ts"]` as a safety net, the `@` alias; no projects, no `globalSetup`, no React plugin          |
| `.gitignore`                         | `/.stryker-tmp/` and `/reports/` (root-anchored, so `docs/` files are never caught)                                                                                                                       |
| `eslint.config.mjs`, `tsconfig.json` | `.stryker-tmp/**` in ESLint `globalIgnores`; `.stryker-tmp` in `tsconfig` `exclude`, so a sandbox left by an interrupted run never breaks lint or typecheck; `stryker.config.mjs` in `tsconfig` `include` |
| `src/lib/queue/queue.test.ts`        | One pin test that kills M2                                                                                                                                                                                |
| `docs/mutation-report.md`            | The score report (criterion 6)                                                                                                                                                                            |
| `docs/claude/testing.md`             | "Mutation testing" section (criterion 7)                                                                                                                                                                  |
| `README.md`                          | Scripts table row for `npm run test:mutation`, "Stryker mutation testing of src/lib/queue (break 95)", and a link to `docs/mutation-report.md`                                                            |

### Decisions

| Topic              | Decision                                                                                                                                                                                                                                 | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Versions           | Exact `10.1.1` for both (`--save-exact`), installed with `npx npm@11.19.1 install --save-dev --save-exact`.                                                                                                                              | The issue pins `10.1.1`: it is `latest`, its peers (`vitest >=2.0.0`) and engines (node `>=22`) are met, and the runner and core must stay on the same version (the runner's peer is `core 10.1.1` exactly). npm 11.19.1 is CI's version (`workflow.md`).                                                                                                                                                                                                                                                                                                                                         |
| Selecting tests    | Dedicated `vitest.stryker.config.mts` passed as `vitest.configFile`. It is standalone (not `mergeConfig` of the main file), so it has no `projects`, and the `integration` project and its `globalSetup` can never load.                 | The installed runner has no project option (Explore). A standalone file makes "integration never runs" true by construction.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| What is mutated    | `mutate: ["src/lib/queue/**/*.ts", "!src/lib/queue/**/*.test.ts"]`. The negation also excludes `*.property.test.ts` from #34.                                                                                                            | Criterion 2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Config file        | `stryker.config.mjs` with `// @ts-check` and a JSDoc `PartialStrykerOptions` type, `export default config` through a named `const` (ESLint `import/no-anonymous-default-export`).                                                        | `tsconfig` `include` lists only `*.ts`, `*.tsx`, and `*.mts`, so `stryker.config.mjs` is added to it by name; with `allowJs` and `@ts-check`, `npm run typecheck` then checks the config. `StrykerOptions` has an index signature (plugin options), so a misspelled top-level key is not caught, but nested option objects are strict: in the trial copy, `thresholds: { brake: 95 }` gave `TS2561: … 'brake' does not exist in type 'DeepPartial<MutationScoreThresholds>'. Did you mean to write 'break'?`. The same typo is shown once in the working tree on the branch (build order step 3). |
| Other options      | `testRunner: "vitest"`, `coverageAnalysis: "perTest"` (the default), `reporters: ["clear-text", "progress", "html", "json"]`, `clearTextReporter: { reportTests: false, logTests: false }`, `cleanTempDir: "always"`, `incremental` off. | `reportTests` and `logTests` off keep the output to the survivors and the score table (the trial printed every test name). `"always"` removes the sandbox after a failed run too. HTML and JSON go to the git-ignored `reports/` for local reading.                                                                                                                                                                                                                                                                                                                                               |
| Threshold          | `thresholds: { high: 97, low: 95, break: 95 }`.                                                                                                                                                                                          | After the pin, the expected score is 156 / 160 = **97.5** (only the 4 equivalent mutants survive). `break: 95` leaves room for about 4 more survivors (each mutant is ~0.6 points), so the run fails if new queue code arrives without tests that would notice it changing, but not on one stray equivalent mutant. `high`/`low` only colour the report.                                                                                                                                                                                                                                          |
| Equivalent mutants | Stay in the run and are listed in `docs/mutation-report.md`; no `// Stryker disable` comments.                                                                                                                                           | The issue asks for them to be listed with a reason. Disabling them would hide them from the score and add tool comments to domain code.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Script             | `"test:mutation": "stryker run"`.                                                                                                                                                                                                        | Criterion 3; Stryker finds `stryker.config.mjs` on its own and prints the score table and the final score.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| CI job             | None.                                                                                                                                                                                                                                    | Optional in the issue and not a criterion. A run takes seconds locally, so a developer runs it when touching `src/lib/queue/`; testing.md says so.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Report location    | `docs/mutation-report.md` (not `docs/reports/`).                                                                                                                                                                                         | Avoids any doubt with the git-ignored `/reports/` folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### TDD shape for this issue

Most criteria are tooling and docs (dependencies, config, script, threshold, report, testing.md,
checks). They are verified by commands whose output is quoted in this plan, as for the config and
docs parts of #13. **No `it.todo` is written:** no criterion is a behavior of the app that a test
can describe, and criterion 4's tests are additions to the existing #3 criteria in
`queue.test.ts` (the pin goes inside the existing `describe` "Wrong role: A guest can't call,
seat, or skip, …", whose title is a #3 criterion).

**Criterion 4, expected first-run pass.** The test that kills M2 passes on its first run, because
the code is already correct; only the test was missing. Per `testing.md` it is committed as a pin:

- Test: `it("refuses a guest pressing call next when nobody is waiting, without revealing that", …)`:
  `callNext([], guestAnn, NOW, TODAY)` and `callNext` on a list with only a called entry and
  yesterday's waiting entry both equal `{ ok: false, error: { code: "forbidden" } }`, and the
  list is unchanged (`structuredClone` before, `toEqual` after), like the existing
  "refuses a guest pressing call next" test.
- Mutant to show before the commit: **M2**, `queue.ts:144` `if (actor.role !== "staff")` →
  `if (false)`, made in the working tree only. Expected failure: received
  `{ ok: false, error: { code: "queue_empty" } }`, expected `forbidden`. Then
  `git checkout -- src/lib/queue/queue.ts`.
- Evidence (partner review): (1) with M2 applied, the test fails **3 runs in a row**, all three
  quoted in the commit body; (2) after the restore it passes and `git status` shows only
  `queue.test.ts` changed; (3) `npm run test:mutation` with the committed test shows M2 killed
  (156 killed, 4 survived).

If the real run on the branch shows different survivors than the trial (for example a different
count after #39 merges), this table is updated in a `docs(plan)` commit before any further test,
and each new killable survivor gets its own pin listing that mutant.

### Build order

Self-check (`lint`, `format:check`, `typecheck`, `npm test`) before every commit; also
`npm run test:coverage` for the pin commit.

1. `docs(explore): Stryker findings for mutation testing (#35)` and
   `docs(plan): plan mutation testing for the queue domain (#35)`: this file.
2. `chore(deps): add Stryker 10.1.1 core and Vitest runner (#35)`: `package.json`,
   `package-lock.json` only; body records `npm audit --audit-level=high` before and after.
3. `chore(test): run Stryker on the queue domain with test:mutation (#35)`: `stryker.config.mjs`,
   `vitest.stryker.config.mts`, the script, `.gitignore`, ESLint and tsconfig changes. Body quotes
   the first score table (expected 96.88, 5 survived) and the TS2561 that `npm run typecheck`
   gives for a working-tree `brake` typo (then `git checkout -- stryker.config.mjs`).
4. Threshold demonstration, **working tree only**: set `break: 99`, run `npm run test:mutation`,
   keep the exit code and the error line, then `git checkout -- stryker.config.mjs`.
5. `test(queue): pin guest call next on an empty queue, passes on first run (#35)`: the test,
   with M2 and its failure in the body.
6. `docs(test): mutation score report for the queue domain (#35)`: `docs/mutation-report.md` from
   the final run (score; killed / survived / timed-out / no-coverage counts; M1, M3–M5 with
   reasons; M2 killed by the pin commit).
7. `docs(claude): mutation testing in testing.md and README (#35)`: the testing.md section, and
   the README scripts row with the report link.
8. `docs(plan): record mutation testing results (#35)`: the threshold demonstration output, the
   run time, the criteria → commit table.

### Verification

| #   | Criterion          | Check                                                                                                                                                                            |
| --- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Dependencies       | `package.json` shows `"10.1.1"` (no caret) for both; lockfile diff adds packages only; `npm audit --audit-level=high` exits 0 before and after                                   |
| 2   | Config             | `stryker.config.mjs` `mutate` globs; the run lists only `queue.ts`; the dry run reports only `queue.test.ts` tests; no `TEST_DATABASE_URL` in the shell and the run still passes |
| 3   | Script             | `npm run test:mutation` prints the score table and `Final mutation score of …`                                                                                                   |
| 4   | Survivors          | Final run: 4 survivors, all listed as equivalent; M2 killed by the pin commit                                                                                                    |
| 5   | Threshold          | `break: 95` committed; working-tree `break: 99` run exits 1 with the "under breaking threshold" line, quoted in this plan                                                        |
| 6   | Report and ignores | `docs/mutation-report.md`; `git check-ignore .stryker-tmp/x reports/mutation/mutation.html` prints both; `git status` clean after a run                                          |
| 7   | testing.md         | "Mutation testing" section with `npm run test:mutation` and `break: 95`; README scripts row and report link (partner review)                                                     |
| 8   | Checks             | `lint`, `format:check`, `typecheck`, `npm test`, `test:coverage`, `test:integration` (own database), `build` locally; CI green on the PR                                         |

## Results

### Commits

| Step | Criterion            | Commit      | What                                                                              |
| ---- | -------------------- | ----------- | --------------------------------------------------------------------------------- |
| 1    | —                    | `f0c5263`   | `docs(explore)`: Stryker findings                                                 |
| 1    | —                    | `7a2de46`   | `docs(plan)`: plan                                                                |
| 1    | —                    | `8ef75ca`   | `docs(plan)`: plan review (B1, B2, N1–N3)                                         |
| 2    | 1 Dependencies       | `4d4f7d5`   | `chore(deps)`: Stryker core and Vitest runner `10.1.1`                            |
| 3    | 2, 3, 5, 6 (ignores) | `2fc4210`   | `chore(test)`: config, dedicated Vitest config, script, ignores, `break`          |
| 5    | 4 Survivors          | `dbf266b`   | `test(queue)`: pin, kills M2                                                      |
| 6    | 6 Report             | `fbdddab`   | `docs(test)`: `docs/mutation-report.md`                                           |
| 7    | 7 testing.md         | `8a222bd`   | `docs(claude)`: testing.md section and README row                                 |
| 8    | —                    | `829d2c5`   | `docs(plan)`: results                                                             |
| —    | 6 (sandbox)          | `5c24344`   | `fix(test)`: `ignorePatterns` (security-reviewer)                                 |
| —    | 8 Checks             | `a818acc`   | `docs(plan)`: pre-push gates and reviews                                          |
| —    | —                    | this commit | `chore(test)`: code-review nits (README score, more `ignorePatterns`, this table) |

### Runs

- **First run** (`2fc4210`, `TEST_DATABASE_URL` and `DATABASE_URL` unset):
  `Found 1 of 215 file(s) to be mutated`, 160 mutants, dry run `Ran 166 tests` (only
  `queue.test.ts`); 155 killed, 5 survived, score 96.88. The survivors were exactly M1–M5 from the trial.
- **Typecheck of the config** (working tree, `thresholds.brake`):
  `stryker.config.mjs(17,36): error TS2561: Object literal may only specify known properties, but 'brake' does not exist in type 'DeepPartial<MutationScoreThresholds>'. Did you mean to write 'break'?`.
  The file was not committed yet, so the typo was reverted by editing it back instead of with
  `git checkout`.
- **Threshold demonstration** (working tree only, `break: 99`, then
  `git checkout -- stryker.config.mjs`): exit code 1,

  ```text
  All files |  96.88 |   96.88 |      155 |         0 |          5 |        0 |        0 |
  ERROR MutationTestReportHelper Final mutation score 96.88 under breaking threshold 99, setting exit code to 1 (failure).
  ```

- **Pin** (`dbf266b`): with M2 applied, 3 of 3 runs failed with `"code": "queue_empty"` received
  and `"forbidden"` expected; restored, 167 passed.
- **Final run**: 160 mutants, 156 killed, 4 survived (M1, M3, M4, M5), 0 timed out, 0 no
  coverage, **score 97.50**:
  `Final mutation score of 97.50 is greater than or equal to break threshold 95`. About 6 s wall
  time, 7 test-runner processes, 7.6 tests per mutant.
- `npm test` went from 265 to 266 tests; `src/lib/queue/**` coverage stays at 100%.

### Pre-push gates and reviews

- **Gates** (local, branch head after the review fix): `npm run lint`, `npm run format:check`,
  `npm run typecheck`, `npm test` (266 passed), `npm run test:coverage` (thresholds pass,
  `src/lib/queue/**` 100%), `npm run test:integration` (25 passed, on a separate local test
  database), `npm run build`, `npm audit --audit-level=high` (exit 0; 5 moderate, dev-only, as in
  Explore), and `npm run test:mutation` (97.50, survivors M1, M3, M4, M5) all pass. CI is checked
  on the pull request.
- **security-reviewer** on `git diff origin/main...HEAD`: no blocking findings. Non-blocking:
  Stryker does not read `.gitignore` and copies the whole project into `.stryker-tmp/`, so an
  interrupted run could leave a copy of `.env.local` there. Fixed with `ignorePatterns` for
  `.env*`, `.vercel`, `*.pem`, `.claude`, and `.playwright-mcp`; a run with
  `--cleanTempDir false` and a dummy `.env.*` file showed none of them in the sandbox. The 5
  moderate advisories are accepted and listed in the pull request.
- **C.L.E.A.R. review** (fresh read-only session, checklist of `/review-pr`): Approve. One
  non-blocking finding: the Results did not record the final gates. This section does.
