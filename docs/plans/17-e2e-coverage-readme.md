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
