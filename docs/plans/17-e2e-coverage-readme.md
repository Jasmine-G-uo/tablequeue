# #17 E2E test in CI, merged coverage, and README

## Explore findings

Branch `chore/17-e2e-coverage-readme` from `main` at `b658aba` (2026-12-09). #17 depends on #14
(PR #23, approved, not merged) and #15 (staff side, still being built). This branch starts with
the criteria that do not need either: 3 (one merged coverage report), 4 (70%+ gates on auth and
queue-service), and 5 (README). Criteria 1, 2, and 6 (the Playwright test, its CI job, and the
E2E command in `CLAUDE.md`) wait until #14 and #15 are on `main`.

### Coverage today

- `vitest.config.mts` has two projects, `unit` and `integration`, and one `coverage` block
  (`v8`, `include: ["src/lib/**"]`). `npm run test:coverage` is
  `vitest run --project unit --coverage`, so CI's coverage report never counts the integration
  project. The comments on the auth and queue-service thresholds say so ("not counted yet (#17)").
- Thresholds today, all at 90% for lines, functions, branches, and statements:
  `src/lib/queue/**`, `src/lib/auth/{validation,password,guards}.ts`, and
  `src/lib/queue-service/{service-day,http}.ts`. The files that only integration tests reach
  (`auth/config.ts`, `users.ts`, `throttle.ts`, `authenticate.ts`, `queue-service/entries.ts`)
  have no gate.
- Vitest 5.1.1 resolves each threshold glob on its own coverage map, built from the files that
  match it (`resolveThresholds` in `vitest/dist/chunks/cli-api.*.js`). Globs may overlap, so a
  module-wide glob can sit next to the existing file-list globs without changing them.
- One `vitest run --coverage` with no `--project` runs both projects and writes one report. The
  integration project's `globalSetup` migrates `TEST_DATABASE_URL` first.

Measured on `b658aba`, local PostgreSQL 17 (docker compose), a fresh test database:

| Module glob                | Run                  | Statements    | Branches      | Functions     | Lines         |
| -------------------------- | -------------------- | ------------- | ------------- | ------------- | ------------- |
| `src/lib/auth/**`          | unit only (CI today) | 54.55 (42/77) | 46.67 (21/45) | 56.52 (13/23) | 52.31 (34/65) |
| `src/lib/auth/**`          | unit + integration   | 92.21 (71/77) | 91.11 (41/45) | 86.96 (20/23) | 90.77 (59/65) |
| `src/lib/queue-service/**` | unit only (CI today) | 59.09 (13/22) | 66.67 (4/6)   | 60.00 (3/5)   | 55.56 (10/18) |
| `src/lib/queue-service/**` | unit + integration   | 100 (22/22)   | 100 (6/6)     | 100 (5/5)     | 100 (18/18)   |
| `src/lib/**` (all)         | unit only (CI today) | 68.05         | 70.53         | 71.74         | 65.47         |
| `src/lib/**` (all)         | unit + integration   | 94.67         | 93.68         | 93.47         | 94.24         |

- Unit: 13 files, 265 tests. Merged: 18 files, 290 tests. Every existing threshold still passes
  on the merged run.
- Still uncovered after merging: `auth/config.ts` 54.54% lines (line 30, the `jwtCallback` path
  with no user, and lines 76–87, the Auth.js `authorize` / `jwt` / `session` wiring, which only a
  real sign-in reaches); `auth/users.ts` line 37 (rethrow of a non-unique database error);
  `db/pool.ts` lines 30–31. Auth's lowest metric is functions, 86.96% (3 of 23 functions
  uncovered, about 4.3 points each).
- Under heavy machine load (load average 12–20 from other sessions), the bcrypt tests in
  `password.test.ts` and one throttle test in `authenticate.integration.test.ts` hit the 5 s
  default timeout. A rerun passed. CI has not shown this (the unit job takes about 30 s).

### CI today (`.github/workflows/ci.yml`)

- Six jobs: `lint`, `typecheck`, `unit` ("Unit tests + coverage": `npm run test:coverage`, uploads
  `coverage/`), `integration` ("Integration tests (PostgreSQL)": `postgres:17` service,
  `npm run db:migrate --if-present`, `npm run test:integration`), `build`, `audit`. On the last
  `main` run each job took 17–56 s.
- Branch protection on `main` requires these six check names exactly, including
  "Unit tests + coverage" and "Integration tests (PostgreSQL)". Renaming or removing either job
  would leave a required check that never reports, and every PR would be blocked until the owner
  changed the rule.

### README today

- Has the one-paragraph description, stack, a three-line "Getting started" (no Docker, no
  `.env.local`, no migrate), the scripts table, and "How we work". It says deployment "is planned
  for a later P3 sprint and is not set up yet", which #16 made untrue. No architecture diagram.
- The deployed production URL is written down in `docs/plans/16-deploy.md`:
  <https://tablequeue-ecru.vercel.app/> (returns 200 on 2026-12-09).
- The module diagram to turn into Mermaid is the ASCII one in `docs/plan.md` §2 (guest-ui and
  staff-ui → queue-service → queue-domain and db; queue-service → auth → db), plus the deploy
  layout from `docs/claude/architecture.md` AD-9 (Vercel, Neon pooled URL at run time, direct URL
  for migrations).
- Local setup facts: `docker-compose.yml` runs PostgreSQL 17 on host port 5433 and creates
  `tablequeue_test` from `db/init/`; `.env.example` lists `DATABASE_URL`, `TEST_DATABASE_URL`,
  `AUTH_SECRET`, `RESTAURANT_TIME_ZONE`, `AUTH_TRUST_HOST`; `npm run db:migrate` reads
  `.env.local`. The staff seed script arrives with #15.

### Open PRs that touch the same files

| PR                    | State                | Touches                                                   |
| --------------------- | -------------------- | --------------------------------------------------------- |
| #23 (#14, guest side) | approved, not merged | `vitest.config.mts` (three new 90% lines), `package.json` |
| #31 (#11)             | approved, not merged | `README.md` ("How we work" link)                          |
| #40 (#35, Stryker)    | approved, not merged | `README.md` (scripts table), `package.json`, `testing.md` |
| #39 (#34, fast-check) | approved, not merged | `package.json`, `testing.md`                              |

Merge `main` into this branch after #31 and #40 land and resolve `README.md` there. #23's new
threshold lines sit next to the ones this branch adds, so they merge as separate lines (plan.md
§2.1).

### For the E2E part (criteria 1, 2, 6, later)

The locators and waits in `docs/hw5/char-lv/mcp-demonstration.md` §4 come from a real Playwright
MCP run of the guest flow against the running app (register, join, staff call, seat, guest sees
the seated outcome), checked against the Playwright code each MCP call printed. Use them as the
starting point for the guest half of the test: `getByLabel("Email")`, `getByLabel("Party size")`,
`getByRole("button", { name: "Join the waitlist" })`, the "Your table is ready." heading, the
`status` live region, "You've been seated. Enjoy your meal.", `toHaveURL(/\/queue$/)` after
registering, and `toBeVisible({ timeout: 15_000 })` after each staff action. Don't hard-code the
queue number or "You're next.". The staff half has no recorded locators yet: walk it with the
Playwright MCP once #15 is merged.

## Plan

Scope of this pass: criteria 3, 4, and 5. Nothing here needs #14 or #15. Criteria 1, 2, and 6 are
planned at the end and start after both merge. Issue #10 is already closed as folded into #17.

### Decisions

| Topic                          | Decision                                                                                                                                                                                                                                                                                                                                                                     | Why                                                                                                                                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One report (criterion 3)       | `npm run test:coverage` becomes `vitest run --coverage --passWithNoTests` (no `--project`): both projects in one run, one `coverage/` directory, thresholds checked once on the merged data                                                                                                                                                                                  | Vitest already merges the projects' coverage in one run. No blob reports, no merge step, nothing new to maintain                                                                                                                                      |
| Where CI runs it               | The `unit` job keeps its id and its required name "Unit tests + coverage", gains the same `postgres:17` service as the integration job (`TEST_DATABASE_URL` is already in the workflow `env`), and runs `npm run test:coverage`. It still uploads `coverage/`. The `integration` job stays as it is                                                                          | Both required check names keep reporting, so no branch-protection change and no blocked PRs. The gate stays in the job whose name says coverage. Cost: the integration tests run twice, about 30 s more CI time                                       |
| Rejected: blob reports         | Unit and integration jobs write `--reporter=blob`, a third job runs `vitest --merge-reports --coverage`                                                                                                                                                                                                                                                                      | The third job's name is not a required check, so a coverage drop would show red but not block a merge until the owner adds it: weaker than today, where the 90% lines block                                                                           |
| Rejected: rename the jobs      | One "Tests + coverage (PostgreSQL)" job instead of `unit` + `integration`                                                                                                                                                                                                                                                                                                    | Needs the owner to change the required checks first. Can be a follow-up                                                                                                                                                                               |
| Migrations in the coverage job | None as a separate step: the integration project's `globalSetup` migrates `TEST_DATABASE_URL` before any test runs                                                                                                                                                                                                                                                           | Same as local `npm run test:integration`                                                                                                                                                                                                              |
| Gates (criterion 4)            | Add `"src/lib/auth/**"` and `"src/lib/queue-service/**"` at **N%** for lines, functions, branches, and statements. N is chosen by the user (recommended 80; see below). The three existing 90% lines stay exactly as they are; only their comments change (integration coverage is counted now)                                                                              | Module-wide globs pick up the integration-only files (`config.ts`, `users.ts`, `throttle.ts`, `authenticate.ts`, `entries.ts`) and every file #14 and #15 add. Globs are resolved independently, so the 90% lines keep guarding the unit-tested files |
| Choosing N                     | 70 is the course minimum. Today's lowest merged metric is auth functions at 86.96%; one more uncovered auth function takes it to about 82.6%, two to about 78.3%                                                                                                                                                                                                             | 80 clears the minimum with room and still fails on a real drop. 85 would fail on the first new untested auth function. queue-service is at 100%                                                                                                       |
| Proof the gate fails           | With the new thresholds, run the old unit-only coverage (`vitest run --project unit --coverage`): auth (about 52–57%) and queue-service (about 56–67%) fall below N and Vitest exits 1. Paste that output into the commit body, then show the merged run passing                                                                                                             | The unit-only run is exactly the drop the gate must catch (integration coverage lost), with no code broken to get there                                                                                                                               |
| Local command                  | `npm run test:coverage` now needs the local database (`docker compose up -d`, `TEST_DATABASE_URL` in `.env.local`), like `npm run test:integration`. No unit-only coverage script                                                                                                                                                                                            | A unit-only run would fail the new auth and queue-service gates, so it would only mislead. `/tdd-issue` already runs `test:coverage` in modules with a threshold; with the database up it works unchanged                                             |
| README (criterion 5)           | Rewrite `README.md`: what the app does and for whom; the deployed URL <https://tablequeue-ecru.vercel.app/>; a Mermaid architecture diagram; run locally (Node 24, `npm ci`, `docker compose up -d`, `.env.local` from `.env.example` with a generated `AUTH_SECRET`, `npm run db:migrate`, `npm run dev`); tests and the test database; every script; deployment; CI; links | The current README has no Docker, no env file, no migrate step, no diagram, and says deployment is not set up                                                                                                                                         |
| Diagram content                | `flowchart`: guest phone and staff tablet → Vercel (Next.js App Router: guest pages, staff pages, auth pages, Auth.js route) → `src/lib` modules from plan.md §2 (queue-service → queue-domain, queue-service → auth, both → db) → Neon PostgreSQL through the pooled `DATABASE_URL`; the build's `db:migrate` through `DATABASE_URL_UNPOOLED`; GitHub Actions CI beside it  | Matches plan.md §2 and AD-9, so the README and the plan say the same thing. Simple `flowchart` + `subgraph` syntax that GitHub renders                                                                                                                |
| README conflicts               | #31 and #40 change `README.md`. Merge `main` after they land and keep both additions (the AI-collaboration link, `test:mutation` and the mutation score)                                                                                                                                                                                                                     | Both are approved; resolving once on this branch is less work than asking them to rebase                                                                                                                                                              |
| Staff seed in the README       | No seed step in the README yet; add the `npm run db:seed-staff` step (planned in #15 as `STAFF_EMAIL` / `STAFF_PASSWORD`) when #15 is on `main`                                                                                                                                                                                                                              | Don't document a script that does not exist yet                                                                                                                                                                                                       |

### Files

| File                       | Change                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------- |
| `package.json`             | `test:coverage` runs both projects                                                             |
| `.github/workflows/ci.yml` | `unit` job: `postgres:17` service; same name and artifact upload                               |
| `vitest.config.mts`        | two module-wide threshold lines; comments on the existing auth and queue-service lines updated |
| `CLAUDE.md`                | the `test:coverage` line says "unit + integration (needs the test database)"                   |
| `docs/claude/testing.md`   | Coverage section: one merged report, module-wide gates, the local database requirement         |
| `README.md`                | rewritten as above                                                                             |
| `docs/plans/17-…md`        | this plan; then the verification record                                                        |

### Commit sequence

1. `chore(test): count the integration project in the coverage report (#17)`: `package.json`,
   `ci.yml`, the threshold comments in `vitest.config.mts`, `CLAUDE.md`, `testing.md`. Body: the
   merged run's summary (290 tests, every existing threshold met).
2. `chore(test): gate auth and queue-service at N% on merged coverage (#17)`: the two threshold
   lines. Body: the unit-only run failing on both globs (exit 1) and the merged run passing.
3. `docs(readme): describe the app, local setup, scripts, deployment, and architecture (#17)`.
4. `docs(plan): record verification for criteria 3-5 (#17)`.

Self-check before each commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test`, plus `npm run test:coverage` (and so `test:integration`) for commits 1 and 2. Local
runs use a separate test database so they don't collide with other worktrees sharing port 5433.

### Verification

- Locally: merged `npm run test:coverage` exits 0; unit-only coverage with the new thresholds
  exits 1 naming `src/lib/auth/**` and `src/lib/queue-service/**`.
- CI (after the user approves a push): "Unit tests + coverage" runs both projects, its log lists
  `|unit|` and `|integration|` files, and the `coverage` artifact holds one report covering
  `entries.ts`, `users.ts`, `throttle.ts`, and `authenticate.ts`.
- The Mermaid diagram renders in GitHub's file view of the branch.
- After merging `main` with #23: its three new 90% lines and the module-wide lines all pass.

### Later: criteria 1, 2, and 6 (after #14 and #15 merge)

- Merge `main` into this branch; rerun the merged coverage, since #14 and #15 add files under
  both gated globs.
- Add `@playwright/test` (pinned, lockfile with `npx npm@11.19.1 install`), `playwright.config.ts`
  (`webServer`: `npm run start` on a built app, `baseURL`), `e2e/guest-and-staff.spec.ts`, and a
  `test:e2e` script. Keep Playwright files out of Vitest's `include`.
- The test: register a new guest (unique email per run), join with party size 2, sign in as the
  seeded staff in a second browser context, call next, seat, then check the guest page shows
  "You've been seated. Enjoy your meal." Guest locators and waits from
  `docs/hw5/char-lv/mcp-demonstration.md` §4 (a real Playwright MCP run); staff locators from a
  new Playwright MCP walk of the merged staff page. No fixed queue number.
- CI: an `e2e` job with the `postgres:17` service, `npm run db:migrate`, `npm run db:seed-staff`
  (throwaway `STAFF_EMAIL` / `STAFF_PASSWORD` in the workflow env), `npm run build`,
  `npx playwright install --with-deps chromium`, `npm run test:e2e`, and the Playwright report as
  an artifact on failure. It fails the pipeline when the test fails; making it block merges needs
  the owner to add it to the required checks.
- `CLAUDE.md` gets the `npm run test:e2e` line (criterion 6), and the README's scripts table and
  setup get `db:seed-staff` and `test:e2e`.
- Partner review before merge; `Closes #17` only when all six criteria pass in CI.

## Implementation (criteria 3–5)

The user chose **N = 80** (2026-12-09). Base: `main` at `b658aba`.

| Phase     | Commit                                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Explore   | [`1ece0f1`](https://github.com/Jasmine-G-uo/tablequeue/commit/1ece0f13be963ff2507bdab0ee7a9050b288a10b) findings              |
| Plan      | [`99d1fd5`](https://github.com/Jasmine-G-uo/tablequeue/commit/99d1fd535acb6c161ddc9022a162741a35f0985a) plan                  |
| Implement | [`0005b79`](https://github.com/Jasmine-G-uo/tablequeue/commit/0005b792501ee216f955101ab8f0473ef9349264) one merged report (3) |
| Implement | [`0114ddc`](https://github.com/Jasmine-G-uo/tablequeue/commit/0114ddc1a9495921ba82fbf18ffc3d4e46e76b09) 80% module gates (4)  |
| Implement | [`5436612`](https://github.com/Jasmine-G-uo/tablequeue/commit/5436612d81ef4f1a443d6b9d77d69e77043f1374) README (5)            |

### Change from the plan

- **`sequence.groupOrder`** (unit 0, integration 1) in `vitest.config.mts`. The first merged
  `npm run test:coverage` runs failed on bcrypt-heavy tests in `authenticate.integration.test.ts`
  hitting the 5 s timeout: by default Vitest runs both projects at once, so the unit project's
  bcrypt tests and the integration project's compete for the same 4 cores. With `groupOrder`
  the unit files finish first (0–5.9 s) and the integration files start after (6.1 s), still in
  one run with one report. No test or timeout changed. Under heavy load from other sessions (load
  average 8–16) the same integration tests also time out when run alone with
  `npm run test:integration` on `main`, so some of this is the machine. CI runners have not
  shown it.
- The new threshold lines sit between the existing auth and queue-service lines, not at the end,
  so #23's lines appended at the end merge without a textual conflict.

### Verification

- `npm run test:coverage` (both projects, PostgreSQL 17, separate local test database): 18 files,
  290 tests passed, exit 0; statements 94.67%, branches 93.68%, functions 93.47%, lines 94.24%;
  every threshold met.
- The gate fails on a drop, two ways (output in the body of `0114ddc`):
  - unit-only coverage, `npx vitest run --project unit --coverage`: exit 1, all four metrics
    below 80% for both `src/lib/auth/**` and `src/lib/queue-service/**`;
  - merged run with two untested functions added to `queue-service/restaurant.ts` (working tree
    only, restored): exit 1, functions 71.42% and branches 60% for `src/lib/queue-service/**`.
- `ci.yml` parses; the `unit` job ("Unit tests + coverage") now has the `postgres:17` service,
  and all six required check names are unchanged.
- Self-check (`lint`, `format:check`, `typecheck`, `npm test`) passed before each commit.
- Every relative link in `README.md` resolves.

### Not verified yet

- **CI:** nothing is pushed. After the push, check that "Unit tests + coverage" runs both
  projects and passes, and that its `coverage` artifact covers `entries.ts`, `users.ts`,
  `throttle.ts`, and `authenticate.ts`.
- **Mermaid diagram:** checked by hand only (quoted labels, `-->|"…"|` edge labels). Running
  Mermaid's parser locally was not allowed in this session; look at `README.md` in GitHub's
  rendered view after the push.

### Next

- Merge `main` after #31 and #40 land and keep both of their README additions (the
  AI-collaboration link; `test:mutation` with the mutation score). After #23: keep its three 90%
  lines and rerun `npm run test:coverage`.
- After #15: add `npm run db:seed-staff` to the README setup, then criteria 1, 2, and 6 as planned
  above.
- Possible follow-up for the owner: merge the `unit` and `integration` jobs into one
  "Tests + coverage (PostgreSQL)" job, which needs the required checks updated first.
