# #9 Queue schema, service day, and shared queue helpers

- Issue: #9 · Branch: `feature/9-queue-schema` (stacked on `chore/12-tdd-skill-v1`, PR #18, as
  #12's Delivery allows; retargets `main` once #18 merges) · Modules: db, queue-service
- Spec: PRD §4.1, §6.2 · Design: [plan.md §2.2–2.3](../plan.md), AD-4, AD-6
- Built with `/tdd-issue` v1 (HW5 task 1); the read-only database MCP checks the schema after the
  migration runs (HW5 MCP demonstration)

## Goal

Lay the foundation that the guest side (#14) and the staff side (#15) both build on: the queue
tables, the service day, the compare-and-set status update, loading a day's entries as domain
objects, and the error → HTTP mapping. After #9 merges, #14 and #15 can be built in parallel from
`main` without either one changing the schema or the shared helpers.

## Explore findings

_Read-only exploration before any code. Sources: issues #9, #14, #15, `CLAUDE.md` and its imports,
`docs/plan.md`, `docs/PRD.md`, `src/lib/queue/`, `src/lib/db/`, `src/lib/auth/`, `db/`,
`scripts/migrate.mjs`, `test/`, `vitest.config.mts`, `.github/workflows/ci.yml`, the local Docker
database, and `.claude/skills/tdd-issue/SKILL.md`._

### What exists today

- **Database access (#2):** `src/lib/db/pool.ts` exports `Queryable` (anything with a
  parameterized `query`), `Database` (a pool that can lend a connection), `withTransaction`, and
  `getPool()`. Library code takes a `Queryable`, so tests pass their own pool or client. Queries
  alias snake_case columns to camelCase in SQL (`password_hash AS "passwordHash"`, `users.ts`).
- **Migrations:** `scripts/migrate.mjs` applies `db/migrations/*.sql` in name order and records
  each file in `schema_migrations`. **A file is applied once:** editing `003_queue.sql` after it
  has run changes nothing in that database. `001_users.sql` (users, `uuid` ids,
  `gen_random_uuid()`, role check) and `002_login_attempts.sql` exist.
- **Integration tests:** `*.integration.test.ts` under `src/`, `globalSetup` migrates
  `TEST_DATABASE_URL`, files run one at a time, each test truncates its tables
  (`test/db.ts`: `createTestPool()` with `max: 4`, `truncate()`). CI runs them against a fresh
  `postgres:17` service after `npm run db:migrate`.
- **Domain (#3):** `src/lib/queue/queue.ts` defines `QueueEntry`, `QueueStatus`, `QueueError`,
  `Result<T>`, and the pure functions. `QueueError` has no `conflict` or `unauthenticated`; the
  issue says those come from the service layer.
- **Guards (#2):** `requireGuest` / `requireStaff` already return `401 unauthenticated` and
  `403 forbidden`; the HTTP mapping must agree with them.
- **Config:** `.env.example` already lists `RESTAURANT_TIME_ZONE=America/Los_Angeles`, and CI sets
  it. No restaurant id constant exists yet. No `src/lib/queue-service/` yet.
- **Local database:** one container (`project3-db-1`, started from the main checkout) serves every
  worktree on port 5433. `tablequeue` (dev, what the MCP server reads) and `tablequeue_test`
  (integration) both have only `001` and `002` applied. This worktree has no `.env.local` and the
  host has no `psql`; commands pass the local URLs inline (as `docs/claude/mcp.md` allows) and
  use `docker exec project3-db-1 psql …` when SQL is needed outside a test.

### Facts that shape the design

- **`pg` turns a `date` column into a JS `Date` at local midnight** by default, which would make
  `serviceDay` a `Date` (and shift it by the machine's time zone). The domain needs an ISO string,
  so queries select `to_char(service_day, 'YYYY-MM-DD')`. A test pins this (criterion 8).
- **`number` is not a PostgreSQL keyword** (`pg_get_keywords()`), so the column can keep the
  domain's name unquoted.
- **Node 24 ships full ICU:** `Intl.DateTimeFormat(..., { timeZone })` handles
  `America/Los_Angeles` including DST, so `serviceDayFor` needs no dependency.
- **One migration, several criteria:** criteria 1–3 are all `003_queue.sql`. Built one criterion
  at a time, the file grows in each green step, and because the runner applies a file once, the
  local test database must drop what `003` created before the next run (see "Local database
  reset"). CI always starts from an empty database, so it is unaffected.
- **Criteria 5 and 6 follow from criterion 4's implementation.** 23:59 in Los Angeles in November
  is already the next day in UTC, so criterion 4's test already contains the UTC-vs-local case,
  and any implementation that reads the time zone through `Intl` also handles DST. Criteria 5 and
  6 will almost certainly pass on their first run (see "Expected first-run passes").
