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

## Plan

### Decisions

| Topic                  | Choice                                                                                                                                   | Why                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `restaurant_id`        | `uuid NOT NULL`, no `restaurants` table; the app uses one fixed id                                                                       | AD-2: a single seeded constant; a table with one row adds nothing the criteria test                                  |
| `guest_id`             | `uuid NOT NULL REFERENCES users(id)`                                                                                                     | Ids are UUIDs (§2.1); an entry cannot point at a missing user                                                        |
| `service_day`          | `date`, read back as `to_char(service_day, 'YYYY-MM-DD')`                                                                                | Real date type in the DB; the domain gets the ISO string it expects                                                  |
| Constraint names       | Explicit: `queue_entries_number_key`, `queue_entries_one_active_per_guest`, `queue_counters_pkey`, `…_party_size_check`, …               | #14 maps a `23505` on `queue_entries_one_active_per_guest` to `already_in_queue`; tests assert the constraint name   |
| Next-number allocation | **Not in #9.** The counter table is created here; the `INSERT … ON CONFLICT … RETURNING` join belongs to #14                             | No #9 criterion allocates a number; #15's tests insert rows directly                                                 |
| Compare-and-set        | `compareAndSetStatus(db, { id, from, to, now })`: one `UPDATE … WHERE id = $1 AND status = $2 RETURNING …`; zero rows → `conflict`       | Plan §2.3 / AD-4. Takes a `Queryable`, so #15's call-next can run it inside its `FOR UPDATE SKIP LOCKED` transaction |
| Who checks the rules   | The caller runs domain `transition` first (role, ownership, expiry, status table), then `compareAndSetStatus` with `from = entry.status` | One source of truth for the rules (AD-1); the database only makes the change atomic                                  |
| Service errors         | `ServiceError = QueueError \| { code: "conflict" } \| { code: "unauthenticated" }`, `ServiceResult<T>`                                   | The issue: `conflict` and `unauthenticated` come from the service layer, not the domain                              |
| `serviceDayFor`        | `Intl.DateTimeFormat("en-US", { timeZone, year, month, day }).formatToParts(now)` → `YYYY-MM-DD`                                         | No dependency; `formatToParts` does not rely on a locale's date order                                                |
| HTTP mapping           | `toHttpError(error)` → `{ status, body: { code, fields? } }`, built on a `Record<code, status>` so a new code fails typecheck            | PRD §6.2; `Record` makes "each code maps to one status" exhaustive at compile time                                   |
| Coverage               | New line `"src/lib/queue-service/{service-day,http}.ts"` at 90% (the unit-tested files), like auth's                                     | `testing.md`: each module adds its own threshold line; DB files are integration-only (follow-up #10)                 |

### Files

| File                                                | New/changed | What                                                                                    |
| --------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------- |
| `db/migrations/003_queue.sql`                       | new         | `queue_entries`, `queue_counters`, constraints, partial unique index                    |
| `src/lib/queue-service/schema.integration.test.ts`  | new         | Criteria 1–3 against real PostgreSQL                                                    |
| `src/lib/queue-service/service-day.ts` + `.test.ts` | new         | `serviceDayFor(now, timeZone)`; criteria 4–6 (unit, pure)                               |
| `src/lib/queue-service/errors.ts`                   | new         | `ServiceError`, `ServiceResult<T>` (types only)                                         |
| `src/lib/queue-service/entries.ts`                  | new         | `compareAndSetStatus`, `loadQueue`, the row → `QueueEntry` select list; `"server-only"` |
| `src/lib/queue-service/entries.integration.test.ts` | new         | Criteria 7–8, including the race test                                                   |
| `src/lib/queue-service/http.ts` + `.test.ts`        | new         | `toHttpError`; criterion 9 (unit, pure)                                                 |
| `vitest.config.mts`                                 | changed     | Coverage threshold line for the unit-tested queue-service files                         |
| `docs/plan.md`                                      | changed     | §2.3 HTTP-mapping record, change log v4                                                 |
| `docs/plans/9-queue-schema.md`                      | changed     | This file: TDD commit table, MCP check result                                           |

### `003_queue.sql` (final shape)

Every column of plan §2.2's `QueueEntry`, plus what #14 (join, status page, cancel) and #15
(list with time joined, call next, seat/skip) need. Neither needs a column beyond §2.2.

```sql
-- Queue entries and per-day number counters. PRD §4.1, plan §2.2–2.3, AD-4.
CREATE TABLE queue_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  guest_id uuid NOT NULL REFERENCES users (id),
  party_size integer NOT NULL CONSTRAINT queue_entries_party_size_check CHECK (party_size BETWEEN 1 AND 20),
  service_day date NOT NULL,
  number integer NOT NULL CONSTRAINT queue_entries_number_check CHECK (number >= 1),
  status text NOT NULL DEFAULT 'waiting' CONSTRAINT queue_entries_status_check
    CHECK (status IN ('waiting', 'called', 'seated', 'skipped', 'cancelled')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  -- added in criterion 2's green step:
  CONSTRAINT queue_entries_number_key UNIQUE (restaurant_id, service_day, number)
);

-- added in criterion 3's green step:
CREATE UNIQUE INDEX queue_entries_one_active_per_guest
  ON queue_entries (restaurant_id, guest_id, service_day)
  WHERE status IN ('waiting', 'called');

CREATE TABLE queue_counters (
  restaurant_id uuid NOT NULL,
  service_day date NOT NULL,
  last_number integer NOT NULL CHECK (last_number >= 1),
  CONSTRAINT queue_counters_pkey PRIMARY KEY (restaurant_id, service_day)
);
```

The unique `(restaurant_id, service_day, number)` index also serves "today's entries by number",
so no extra index is needed for loading the queue.

### Interfaces (queue-service)

```ts
// service-day.ts (pure)
serviceDayFor(now: Date, timeZone: string): string; // "2026-11-20"

// errors.ts
type ServiceError = QueueError | { code: "conflict" } | { code: "unauthenticated" };
type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: ServiceError };

// entries.ts (server-only; takes a Queryable so it runs on a pool or inside a transaction)
compareAndSetStatus(
  db: Queryable,
  change: { id: string; from: QueueStatus; to: QueueStatus; now: Date },
): Promise<ServiceResult<QueueEntry>>; // ok → the updated entry; zero rows → conflict
loadQueue(db: Queryable, restaurantId: string, serviceDay: string): Promise<QueueEntry[]>;
// every status of that restaurant and day, ordered by number

// http.ts (pure)
toHttpError(error: ServiceError): {
  status: 400 | 401 | 403 | 404 | 409;
  body: { code: ServiceError["code"]; fields?: Record<string, string> };
};
```

`compareAndSetStatus` sets `status_changed_at = $now`, never `joined_at`. `loadQueue` returns all
statuses (not only active ones) because `nextQueueNumber` counts every number of the day and the
guest page shows a final outcome; `activeQueue` / `partiesAhead` filter as before.

### HTTP mapping

| Code                 | Status | Source        | Body                                                     |
| -------------------- | ------ | ------------- | -------------------------------------------------------- |
| `unauthenticated`    | 401    | service/guard | `{ code }`                                               |
| `forbidden`          | 403    | domain/guard  | `{ code }`                                               |
| `not_found`          | 404    | domain        | `{ code }`                                               |
| `invalid_transition` | 409    | domain        | `{ code }` (no `from`/`to`: the UI does not need them)   |
| `conflict`           | 409    | service       | `{ code }`                                               |
| `already_in_queue`   | 409    | domain        | `{ code }` (#14 decides how the existing entry is shown) |
| `queue_empty`        | 409    | domain        | `{ code }`                                               |
| `invalid_party_size` | 400    | domain        | `{ code, fields: { partySize: "invalid_party_size" } }`  |

`invalid_party_size` is today the only queue validation code. "Other validation errors → 400 with
field codes" is kept by the `Record`: a new validation code must be added to the map (typecheck
fails otherwise) and to the field table. Auth form errors (`invalid_email`, …) stay in the auth
server actions and are not part of this map.

**Change to `docs/plan.md` §2.3** (committed right after criterion 9's green step, as
`docs(plan): record HTTP mapping for already_in_queue and queue_empty (#9)`), a new bullet:

> - **HTTP mapping** (`src/lib/queue-service/http.ts`, #9): `unauthenticated` → 401,
>   `forbidden` → 403, `not_found` → 404, `invalid_transition` and `conflict` → 409,
>   `invalid_party_size` → 400 with field codes (`{ partySize: "invalid_party_size" }`).
>   PRD §6.2 does not list `already_in_queue` or `queue_empty`; both map to **409**: the request
>   is well-formed and allowed, but conflicts with the current state of the queue (the guest
>   already holds an active entry; nothing is waiting). 400 stays for malformed input and 404 for
>   entries the caller may not see.

plus a change-log line `v4 (#9): HTTP mapping recorded in §2.3; queue-service helpers
(serviceDayFor, compareAndSetStatus, loadQueue, toHttpError)`.

### Acceptance criteria → tests

Each criterion's text becomes one `it.todo` (verbatim, per `/tdd-issue`) in the file below, then
one red → green (→ refactor) cycle in issue order.

| #   | Criterion         | Test file (project)                         | Test idea                                                                                                                                                                                                                                                                                                                                                                                             | Expected red                                                              |
| --- | ----------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | Tables            | `schema.integration.test.ts` (integration)  | `information_schema.columns` for `queue_entries` lists the nine §2.2 columns with their types, all `NOT NULL`; inserts with `party_size` 1 and 20 succeed, 0 and 21 fail `23514`; status `'pending'` fails `23514`; `pg_constraint` shows `queue_counters_pkey` on `(restaurant_id, service_day)` and a duplicate counter row fails `23505`                                                           | `relation "queue_entries" does not exist` (42P01)                         |
| 2   | Unique number     | `schema.integration.test.ts` (integration)  | Two guests, same restaurant/day/number → second insert rejects with `23505`, constraint `queue_entries_number_key`; same number on another day or restaurant is accepted (control)                                                                                                                                                                                                                    | AssertionError: promise resolved instead of rejecting (no constraint yet) |
| 3   | One active entry  | `schema.integration.test.ts` (integration)  | For `waiting` and for `called`: a second open entry for the same guest/restaurant/day rejects `23505`, constraint `queue_entries_one_active_per_guest`; after updating the first to `seated` (and to `skipped`, `cancelled`), a new `waiting` entry is accepted                                                                                                                                       | AssertionError: promise resolved instead of rejecting (no index yet)      |
| 4   | Service day       | `service-day.test.ts` (unit)                | `2026-11-21T07:59:00Z` (23:59 PST) → `"2026-11-20"`; `2026-11-21T08:00:00Z` (00:00 PST) → `"2026-11-21"`                                                                                                                                                                                                                                                                                              | `Failed to load url ./service-day` / TS2307                               |
| 5   | UTC vs local date | `service-day.test.ts` (unit)                | `2026-11-21T03:00:00Z` (UTC already 21st, 19:00 PST on the 20th) → `"2026-11-20"`                                                                                                                                                                                                                                                                                                                     | **Expected to pass on first run** (see below)                             |
| 6   | DST change        | `service-day.test.ts` (unit)                | Spring forward 2026-03-08: `09:59Z` (01:59 PST) and `10:00Z` (03:00 PDT) → `03-08`; the next midnight `2026-03-09T06:59Z` → `03-08`, `07:00Z` → `03-09`. Fall back 2026-11-01: `08:59Z` (01:59 PDT) and `09:00Z` (01:00 PST) → `11-01`; `2026-11-02T07:59Z` → `11-01`, `08:00Z` → `11-02`                                                                                                             | **Expected to pass on first run** (see below)                             |
| 7   | Compare-and-set   | `entries.integration.test.ts` (integration) | (a) `called → seated` with `from: "called"` returns the updated entry, `statusChangedAt = now`; (b) stale: entry is `waiting`, `from: "called"` → `{ code: "conflict" }`, row unchanged (status and `status_changed_at`); (c) the race test below                                                                                                                                                     | `Failed to load url ./entries` / TS2307                                   |
| 8   | Today's entries   | `entries.integration.test.ts` (integration) | Insert entries for yesterday, today (mixed statuses, inserted out of number order), tomorrow, and another restaurant; `loadQueue` returns only today's for this restaurant, ordered by number, `toEqual` full `QueueEntry` objects (`serviceDay` is the string `"2026-11-20"`, `joinedAt` a `Date`); `activeQueue`, `partiesAhead`, `nextQueueNumber` from #3 give the expected answers on the result | `TypeError: loadQueue is not a function` / TS2305                         |
| 9   | HTTP mapping      | `http.test.ts` (unit)                       | `it.each` over all eight codes → status; `invalid_party_size` body has `fields.partySize`; other bodies have no `fields`; 401/403 agree with `requireGuest`'s statuses                                                                                                                                                                                                                                | `Failed to load url ./http` / TS2307                                      |

Integration test data: each test truncates `queue_entries, queue_counters, users` and inserts its
guests with plain SQL (`INSERT INTO users (email, password_hash) … RETURNING id`), so no bcrypt
runs. Restaurant ids and service days are constants in the test file.

### Race test (criterion 7c)

Two connections are checked out of the test pool, so the two updates really run on two backends:

```ts
const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
try {
  // entry is `called`; staff seats it while the guest cancels it
  const results = await Promise.all([
    compareAndSetStatus(a, { id, from: "called", to: "seated", now: t1 }),
    compareAndSetStatus(b, { id, from: "called", to: "cancelled", now: t2 }),
  ]);
  // exactly one ok; the other is { ok: false, error: { code: "conflict" } }
  // the row's status and status_changed_at are the winner's
} finally {
  a.release();
  b.release();
}
```

`Promise.all` alone may let the two updates run one after the other, which still checks the
outcome but not the overlap. A second case forces the overlap: `a` runs `BEGIN` and its update
(holding the row lock), `b`'s update starts and is shown to be waiting (poll
`pg_stat_activity.wait_event_type = 'Lock'` for `b`'s `pg_backend_pid()`), then `a` commits and
`b` resolves to `conflict`. Under READ COMMITTED, PostgreSQL re-checks `b`'s `WHERE status = $from`
against the committed row, which is exactly the behavior AD-4 relies on.

### Expected first-run passes (criteria 5 and 6)

Criterion 4's own test already includes a UTC-vs-local instant, and the obvious `Intl`
implementation handles DST, so 5 and 6 will very likely pass as soon as they are written. A
"fake it" green for 4 (a fixed −8 h offset that ignores `timeZone`) would keep 6 red, but it is
code we would delete one step later; it is not planned.

`/tdd-issue` v1 says to **stop and report** when a new test passes on its first run. The plan
follows that, and proposes this resolution for the owner to confirm (precedent: the role table
in #3 and the `signInAction` tests in #2):

1. Show that the tests can fail: a temporary mutation in the working tree, never committed.
   `now.toISOString().slice(0, 10)` (UTC date) must make criterion 5 fail; a fixed −8 h offset
   must make criterion 6 fail.
2. Commit each criterion's tests alone as `test(queue-service): pin <behavior>, passes on first
run (#9)`, with the mutation and its failing output in the body, and mark them "first-run
   pass" in the TDD table.

### TDD order and commits

Issue order. Commit scopes: `db` for the migration criteria, `queue-service` for the rest.

1. `docs(plan): plan queue schema, service day, and shared helpers (#9)` (this file)
2. `test(queue-service): add test descriptions from issue (#9)` — nine `it.todo`, four files
3. Criteria 1–3: `test(db): [red] …` → `feat(db): [green] …` (each green grows `003_queue.sql`
   and resets the local test database first)
4. After criterion 3's green: migrate the dev database and run the MCP check (below)
5. Criterion 4: red → green; criteria 5–6: first-run handling above
6. Criteria 7–8: red → green (→ refactor, e.g. sharing the select list)
7. Criterion 9: red → green, then `docs(plan): record HTTP mapping for already_in_queue and
queue_empty (#9)`
8. `test(queue-service): gate coverage for service-day and http (#9)`
9. `docs(plan): record TDD commits (#9)` — criteria → SHA table here, in #3's format

Self-check before every commit (`/tdd-issue`): `npm run lint && npm run format:check &&
npm run typecheck && npm test`, plus `npm run test:integration` from step 3 on, run with
`TEST_DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue_test` inline.

### Local database reset (only while `003_queue.sql` is unmerged)

Before running integration tests after a green step changed `003_queue.sql`:

```bash
docker exec project3-db-1 psql -U tablequeue -d tablequeue_test -c \
  "DROP TABLE IF EXISTS queue_entries, queue_counters; DELETE FROM schema_migrations WHERE name = '003_queue.sql';"
```

Only the throwaway test database, only the objects `003` creates. `globalSetup` then re-applies
the current file. The same command against `tablequeue` is needed only if `003` changes after the
MCP check (for example in review).

### MCP check (HW5 demonstration)

After criterion 3's green step, when `003_queue.sql` is final:

1. `DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue npm run db:migrate`
   from this worktree (the MCP server reads the dev database, whose schema is whatever branch
   migrated last).
2. Through the `tablequeue-db` MCP server (read-only):
   - `search_objects` for tables: `queue_entries` and `queue_counters` exist, with their columns.
   - `search_objects` for indexes on `queue_entries` and `queue_counters`.
   - `execute_sql`: `SELECT conname, contype, pg_get_constraintdef(oid) FROM pg_constraint WHERE
conrelid IN ('queue_entries'::regclass, 'queue_counters'::regclass)` → `queue_counters_pkey`
     is `PRIMARY KEY (restaurant_id, service_day)`, plus the unique number and check constraints.
   - `execute_sql`: `SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'queue_entries'`
     → `queue_entries_one_active_per_guest` is `UNIQUE … (restaurant_id, guest_id, service_day)
WHERE status IN ('waiting','called')`.
3. Capture: the tool calls and their results go into the HW5 evidence folder (outside the repo),
   and a short "MCP check" section here records the queries and what they showed. The MCP check
   looks; the integration tests are what prove the constraints work.

### Risks

| Risk                                                                                                                  | Mitigation                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Edited `003` silently not re-applied locally, so a green step "passes" on an old schema or fails for the wrong reason | Reset step above before each integration run that follows a `003` change; CI always migrates from empty      |
| Shared local container: another worktree's integration run truncates or migrates `tablequeue_test` mid-run            | Run integration tests from one worktree at a time; #14/#15 start after #9 merges                             |
| `pg` returns `date` as a JS `Date`                                                                                    | `to_char(service_day, 'YYYY-MM-DD')` in every select; criterion 8 asserts the string                         |
| Race test passes without real overlap                                                                                 | Second, forced-overlap case that waits until `b` is blocked on the row lock                                  |
| Criteria 5–6 pass on first run                                                                                        | Stop and report per the skill; mutation check as evidence (above)                                            |
| A non-UUID id reaching `compareAndSetStatus` raises `22P02` (500)                                                     | Ids come from rows looked up through the session (plan §2.3), never from the client; #14/#15 own that lookup |
| Scope creep into #14/#15 (number allocation, join, call next)                                                         | Not in #9: no criterion asks for it                                                                          |

### Verification

- Self-check above before every commit; integration suite green locally against real PostgreSQL.
- `npm run test:coverage` meets the new queue-service threshold and the existing ones.
- MCP check shows both tables, the counter's primary key, and the partial unique index.
- CI green on the PR (lint, typecheck, unit, integration, build, audit).

## Open questions for the owner

1. **First-run passes (criteria 5, 6):** accept the stop → mutation check → `test(...)` commit
   handling above?
2. **Growing `003_queue.sql` per criterion** with the local test-database reset, rather than
   separate `004`/`005` files (the issue names `003_queue.sql` for the tables)?
3. **Restaurant id constant:** #14 and #15 both need one fixed `RESTAURANT_ID` (and the time zone
   from `RESTAURANT_TIME_ZONE`). No #9 criterion asks for it, so it is not planned here; whichever
   of #14/#15 starts first adds it in `src/lib/queue-service/restaurant.ts`, or #9 adds it as a
   one-line constant if you prefer.
4. **No `restaurants` table** (`restaurant_id uuid` without a foreign key), per AD-2. OK?
