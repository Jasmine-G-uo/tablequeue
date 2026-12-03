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
  (integration) both have only `001` and `002` applied. This worktree had no `.env.local` at
  first (now created outside this session, see "Before `/tdd-issue`"), and the host has no `psql`, so SQL
  outside a test uses `docker exec project3-db-1 psql …`.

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

_Revised after plan review rounds 1 and 2 (see the end of this file)._

### Before `/tdd-issue` (preconditions)

The skill stops unless the tree is clean and the database is configured. Both were fixed before
the descriptions commit:

1. **Lockfile:** the worktree's first `npm install` ran with the global npm 11.6.1, which rewrote
   `package-lock.json` (dropped every `"libc"` field) and left `node_modules` without the
   `@rolldown` platform binding, so Vitest could not start. Fixed with
   `git restore package-lock.json && npx npm@11.19.1 ci`, the same incident and fix as #12
   (`docs/plans/12-tdd-skill.md`). Never run a bare `npm install` here.
2. **`.env.local`:** it was created outside this session from `.env.example` with the local Docker values.
   Claude checks it with `test -f .env.local` only and never opens it. From then on
   `npm run test:integration` and `npm run db:migrate` read their URLs from it; no inline URLs.
3. **`git status`** is clean before `/tdd-issue 9` starts.

Checked after the fix: 201 unit tests and 16 integration tests pass, tree clean.

### Decisions

| Topic                  | Choice                                                                                                                                                       | Why                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `restaurant_id`        | `uuid NOT NULL`, no `restaurants` table; the app uses the one exported `RESTAURANT_ID`                                                                       | AD-2: a single seeded constant; a table with one row adds nothing the criteria test (confirmed in review)                        |
| `RESTAURANT_ID`        | Exported constant in `src/lib/queue-service/restaurant.ts`, a fixed UUID; no test (a constant, not behavior), added in its own `chore` commit                | #14 and #15 start in parallel after #9; if either added it, both would                                                           |
| Restaurant time zone   | **Not in #9** (plan review round 2). The `RESTAURANT_TIME_ZONE` reader moves to #14, or to whichever of #14/#15 starts first                                 | No #9 criterion asks for it, and `/tdd-issue` writes todos only from the issue's criteria; the owner did not add one             |
| `guest_id`             | `uuid NOT NULL REFERENCES users(id)`                                                                                                                         | Ids are UUIDs (§2.1); an entry cannot point at a missing user                                                                    |
| `service_day`          | `date`, read back as `to_char(service_day, 'YYYY-MM-DD')`                                                                                                    | Real date type in the DB; the domain gets the ISO string it expects                                                              |
| Defaults               | No `DEFAULT` on `status`, `joined_at`, `status_changed_at`; only `id DEFAULT gen_random_uuid()` (as in `users`)                                              | AD-6: the app passes `now`; a database-clock default would mix two clocks. Minimum schema the criteria test                      |
| Constraint names       | Explicit: `queue_entries_number_key`, `queue_entries_one_active_per_guest`, `queue_counters_pkey`, `queue_entries_party_size_check`, `…_status_check`        | #14 maps a `23505` on `queue_entries_one_active_per_guest` to `already_in_queue`; tests assert the constraint name               |
| Next-number allocation | **Not in #9.** The counter table is created here; the `INSERT … ON CONFLICT … RETURNING` join belongs to #14                                                 | No #9 criterion allocates a number; #15's tests insert rows directly                                                             |
| Shared select list     | Exported `QUEUE_ENTRY_COLUMNS`: the column list with camelCase aliases and `to_char(service_day, …) AS "serviceDay"`                                         | #14 (join `RETURNING`, guest lookup) and #15 (call-next `SELECT … FOR UPDATE SKIP LOCKED`) reuse it without editing `entries.ts` |
| Compare-and-set        | `compareAndSetStatus(db, { id, from, to, now })`: one `UPDATE … WHERE id = $1 AND status = $2 RETURNING …`; zero rows → `conflict`                           | Plan §2.3 / AD-4. Takes a `Queryable`, so #15's call-next can run it inside its transaction                                      |
| Who checks the rules   | The caller runs domain `transition` first (role, ownership, expiry, status table), then `compareAndSetStatus` with `from = entry.status`                     | One source of truth for the rules (AD-1); the database only makes the change atomic                                              |
| Service errors         | `ServiceError = QueueError \| { code: "conflict" } \| { code: "unauthenticated" }`, `ServiceResult<T>`                                                       | The issue: `conflict` and `unauthenticated` come from the service layer, not the domain                                          |
| `serviceDayFor`        | `Intl.DateTimeFormat("en-US", { timeZone, year, month, day }).formatToParts(now)` → `YYYY-MM-DD`                                                             | No dependency; `formatToParts` does not rely on a locale's date order                                                            |
| HTTP mapping           | `toHttpError(error)` → `{ status, body }`, built on a `Record<code, status>` so a new code fails typecheck; `already_in_queue` carries the guest's own entry | PRD §6.2 and US-02 ("is shown their existing entry"); decided here so #14 does not edit `http.ts`                                |
| Coverage               | New line `"src/lib/queue-service/{service-day,http}.ts"` at 90% (the unit-tested files), like auth's                                                         | `testing.md`: each module adds its own threshold line; DB files are integration-only until #17 counts integration coverage       |

### Files

| File                                                | New/changed | What                                                                            |
| --------------------------------------------------- | ----------- | ------------------------------------------------------------------------------- |
| `db/migrations/003_queue.sql`                       | new         | `queue_entries`, `queue_counters`, constraints, partial unique index            |
| `src/lib/queue-service/schema.integration.test.ts`  | new         | Criteria 1–3 against real PostgreSQL                                            |
| `src/lib/queue-service/service-day.ts` + `.test.ts` | new         | `serviceDayFor(now, timeZone)`; criteria 4–6 (unit, pure)                       |
| `src/lib/queue-service/errors.ts`                   | new         | `ServiceError`, `ServiceResult<T>` (types only)                                 |
| `src/lib/queue-service/entries.ts`                  | new         | `QUEUE_ENTRY_COLUMNS`, `compareAndSetStatus`, `loadQueue`; `"server-only"`      |
| `src/lib/queue-service/entries.integration.test.ts` | new         | Criteria 7–8, including the race test                                           |
| `src/lib/queue-service/http.ts` + `.test.ts`        | new         | `toHttpError`; criterion 9 (unit, pure)                                         |
| `src/lib/queue-service/restaurant.ts`               | new         | `RESTAURANT_ID` (constant only)                                                 |
| `vitest.config.mts`                                 | changed     | Coverage threshold line for the unit-tested queue-service files                 |
| `docs/plan.md`                                      | changed     | §2.3 HTTP-mapping and service-error record; Status v4, Last updated, change log |
| `docs/plans/9-queue-schema.md`                      | changed     | This file: TDD commit table, MCP check result                                   |

### `003_queue.sql` (final shape)

Every column of plan §2.2's `QueueEntry`, which is all that #14 (join, status page, cancel) and
#15 (list with time joined, call next, seat/skip) need.

```sql
-- Queue entries and per-day number counters. PRD §4.1, plan §2.2–2.3, AD-4.
CREATE TABLE queue_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  guest_id uuid NOT NULL REFERENCES users (id),
  party_size integer NOT NULL
    CONSTRAINT queue_entries_party_size_check CHECK (party_size BETWEEN 1 AND 20),
  service_day date NOT NULL,
  number integer NOT NULL,
  status text NOT NULL
    CONSTRAINT queue_entries_status_check
    CHECK (status IN ('waiting', 'called', 'seated', 'skipped', 'cancelled')),
  joined_at timestamptz NOT NULL,
  status_changed_at timestamptz NOT NULL,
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
  last_number integer NOT NULL,
  CONSTRAINT queue_counters_pkey PRIMARY KEY (restaurant_id, service_day)
);
```

The unique `(restaurant_id, service_day, number)` index also serves "today's entries by number",
so no extra index is needed for loading the queue. `number >= 1` / `last_number >= 1` checks were
dropped in review: no criterion tests them, and the numbers come from the counter upsert (#14).

### Interfaces (queue-service)

```ts
// restaurant.ts
const RESTAURANT_ID: string; // one fixed UUID (AD-2)

// service-day.ts (pure)
serviceDayFor(now: Date, timeZone: string): string; // "2026-11-20"

// errors.ts
type ServiceError = QueueError | { code: "conflict" } | { code: "unauthenticated" };
type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: ServiceError };

// entries.ts (server-only; takes a Queryable so it runs on a pool or inside a transaction)
const QUEUE_ENTRY_COLUMNS: string; // `id, restaurant_id AS "restaurantId", …, to_char(service_day, 'YYYY-MM-DD') AS "serviceDay", …`
compareAndSetStatus(
  db: Queryable,
  change: { id: string; from: QueueStatus; to: QueueStatus; now: Date },
): Promise<ServiceResult<QueueEntry>>; // ok → the updated entry; zero rows → conflict
loadQueue(db: Queryable, restaurantId: string, serviceDay: string): Promise<QueueEntry[]>;
// every status of that restaurant and day, ordered by number

// http.ts (pure)
toHttpError(error: ServiceError): {
  status: 400 | 401 | 403 | 404 | 409;
  body: { code: ServiceError["code"]; fields?: Record<string, string>; entry?: QueueEntry };
};
```

- **`QUEUE_ENTRY_COLUMNS`** is a constant SQL fragment, never built from input; values always go
  through `$n` parameters. It uses bare column names, so it is for single-table queries on
  `queue_entries` (`SELECT`, `UPDATE … RETURNING`, `INSERT … RETURNING`); in a join the names
  would be ambiguous. Its aliases make each row already `QueueEntry`-shaped (`pg` returns
  `timestamptz` as `Date`, `integer` as `number`), so queries type rows as `db.query<QueueEntry>`
  and no separate mapper function is needed.
- **`compareAndSetStatus`** sets `status_changed_at = $now`, never `joined_at`. An id that does
  not exist also matches zero rows and returns **`conflict`, not `not_found`**: the helper cannot
  tell the two apart, and it never needs to, because callers first load the entry through the
  session (guest) or the staff list, and the domain `transition` returns `not_found` there.
- **`loadQueue`** returns all statuses (not only active ones) because `nextQueueNumber` counts
  every number of the day and the guest page shows a final outcome; `activeQueue` /
  `partiesAhead` filter as before.

### HTTP mapping

| Code                 | Status | Source        | Body                                                    |
| -------------------- | ------ | ------------- | ------------------------------------------------------- |
| `unauthenticated`    | 401    | service/guard | `{ code }`                                              |
| `forbidden`          | 403    | domain/guard  | `{ code }`                                              |
| `not_found`          | 404    | domain        | `{ code }`                                              |
| `invalid_transition` | 409    | domain        | `{ code }` (no `from`/`to`: the UI does not need them)  |
| `conflict`           | 409    | service       | `{ code }`                                              |
| `already_in_queue`   | 409    | domain        | `{ code, entry }`: the guest's own active entry         |
| `queue_empty`        | 409    | domain        | `{ code }`                                              |
| `invalid_party_size` | 400    | domain        | `{ code, fields: { partySize: "invalid_party_size" } }` |

- `already_in_queue` passes the domain error's `entry` through. It is the caller's own entry
  (found by the session's guest id), so it reveals nothing about another guest, and US-02 asks
  that the guest "is shown their existing entry". Its `joinedAt` / `statusChangedAt` are `Date`s,
  which `JSON.stringify` turns into ISO strings; how the client reads them is #14's concern.
- `invalid_party_size` is today the only queue validation code. "Other validation errors → 400
  with field codes" is kept by the `Record`: a new validation code must be added to the map
  (typecheck fails otherwise) and to the field table. Auth form errors (`invalid_email`, …) stay
  in the auth server actions and are not part of this map.

**Change to `docs/plan.md`** (committed after criterion 9's green step and the `RESTAURANT_ID`
commit, so it describes only code that exists by then, as
`docs(plan): record HTTP mapping and service errors in §2.3 (#9)`): Status → v4 (#9), Last
updated → the commit date, a change-log line, and two new §2.3 bullets:

> - **Service errors** (`src/lib/queue-service/errors.ts`, #9): queue-service returns
>   `ServiceResult<T>`, whose `ServiceError` is a domain `QueueError`, `{ code: "conflict" }`, or
>   `{ code: "unauthenticated" }`. `compareAndSetStatus` (zero rows → `conflict`), `loadQueue`,
>   and the `QUEUE_ENTRY_COLUMNS` select list live in `entries.ts`; `RESTAURANT_ID` in
>   `restaurant.ts`; `serviceDayFor` in `service-day.ts`.
> - **HTTP mapping** (`src/lib/queue-service/http.ts`, #9): `unauthenticated` → 401,
>   `forbidden` → 403, `not_found` → 404, `invalid_transition` and `conflict` → 409,
>   `invalid_party_size` → 400 with field codes (`{ partySize: "invalid_party_size" }`).
>   PRD §6.2 does not list `already_in_queue` or `queue_empty`; both map to **409**: the request
>   is well-formed and allowed, but conflicts with the current state of the queue (the guest
>   already holds an active entry; nothing is waiting). `already_in_queue` returns the guest's
>   own entry. 400 stays for malformed input and 404 for entries the caller may not see.

### Acceptance criteria → tests

Each criterion's text becomes one `it.todo` (verbatim, per `/tdd-issue`) in the file below, then
one red → green (→ refactor) cycle in issue order. Red reasons are what we expect; each red
commit quotes the message Vitest and `tsc` actually printed.

| #   | Criterion         | Test file (project)                         | Test idea                                                                                                                                                                                                                                                                                                                                                                                                                                         | Expected red                                                                                                 |
| --- | ----------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 1   | Tables            | `schema.integration.test.ts` (integration)  | `information_schema.columns` for `queue_entries` lists the nine §2.2 columns with their types, all `NOT NULL`; one insert per status (`waiting`, `called`, `seated`, `skipped`, `cancelled`) succeeds and `'pending'` fails `23514`; `party_size` 1 and 20 succeed, 0 and 21 fail `23514`; `pg_constraint` shows `queue_counters_pkey` on `(restaurant_id, service_day)` and a duplicate counter row fails `23505`                                | Missing table: 42P01 `relation "queue_entries" does not exist`, or an AssertionError on an empty column list |
| 2   | Unique number     | `schema.integration.test.ts` (integration)  | Two guests, same restaurant/day/number → second insert rejects with `23505`, constraint `queue_entries_number_key`; same number on another day or restaurant is accepted (control)                                                                                                                                                                                                                                                                | AssertionError: promise resolved instead of rejecting (no constraint yet)                                    |
| 3   | One active entry  | `schema.integration.test.ts` (integration)  | For `waiting` and for `called`: a second open entry for the same guest/restaurant/day rejects `23505`, constraint `queue_entries_one_active_per_guest`; after updating the first to `seated` / `skipped` / `cancelled`, a new `waiting` entry is accepted. Controls: the guest's `waiting` and `called` entries from yesterday do not block a `waiting` entry today (PRD §4.1 leftovers), and an open entry at another restaurant does not either | AssertionError: promise resolved instead of rejecting (no index yet)                                         |
| 4   | Service day       | `service-day.test.ts` (unit)                | `America/Los_Angeles`: `2026-11-21T07:59:00Z` (23:59 PST) → `"2026-11-20"`, `2026-11-21T08:00:00Z` (00:00 PST) → `"2026-11-21"`. Other zones, so the machine's own zone cannot satisfy the test: `2026-11-20T16:00:00Z` → `"2026-11-21"` in `Asia/Tokyo` (01:00 JST), `"2026-11-20"` in `UTC` and in Los Angeles                                                                                                                                  | Missing module: `Failed to resolve import "./service-day"` (or similar) and TS2307                           |
| 5   | UTC vs local date | `service-day.test.ts` (unit)                | `2026-11-21T03:00:00Z` (UTC already the 21st, 19:00 PST on the 20th) → `"2026-11-20"`                                                                                                                                                                                                                                                                                                                                                             | **Expected to pass on first run** (see below)                                                                |
| 6   | DST change        | `service-day.test.ts` (unit)                | Spring forward 2026-03-08: `09:59Z` (01:59 PST) and `10:00Z` (03:00 PDT) → `03-08`; the next midnight `2026-03-09T06:59Z` → `03-08`, `07:00Z` → `03-09`. Fall back 2026-11-01: `08:59Z` (01:59 PDT) and `09:00Z` (01:00 PST) → `11-01`; `2026-11-02T07:59Z` → `11-01`, `08:00Z` → `11-02`                                                                                                                                                         | **Expected to pass on first run** (see below)                                                                |
| 7   | Compare-and-set   | `entries.integration.test.ts` (integration) | (a) `called → seated` with `from: "called"` returns the updated entry, `statusChangedAt = now`, `joinedAt` unchanged; (b) stale: entry is `waiting`, `from: "called"` → `{ code: "conflict" }`, row unchanged (status and `status_changed_at`); (c) the race tests below                                                                                                                                                                          | Missing module: `Failed to resolve import "./entries"` (or similar) and TS2307                               |
| 8   | Today's entries   | `entries.integration.test.ts` (integration) | Insert entries for yesterday, today (mixed statuses, inserted out of number order), tomorrow, and another restaurant; `loadQueue(db, restaurantId, day)` returns only today's for this restaurant, ordered by number, `toEqual` full `QueueEntry` objects (`serviceDay` is the string `"2026-11-20"`, `joinedAt` a `Date`); `activeQueue`, `partiesAhead`, `nextQueueNumber` from #3 give the expected answers on the result                      | `TypeError: loadQueue is not a function` and TS2305 (`entries.ts` exists after criterion 7)                  |
| 9   | HTTP mapping      | `http.test.ts` (unit)                       | `it.each` over all eight codes → status; `invalid_party_size` body has `fields.partySize`; `already_in_queue` body has the entry; other bodies are `{ code }` only; 401/403 agree with `requireGuest`'s statuses                                                                                                                                                                                                                                  | Missing module: `Failed to resolve import "./http"` (or similar) and TS2307                                  |

Integration test data: each test truncates `queue_entries, queue_counters, users` and inserts its
guests with plain SQL (`INSERT INTO users (email, password_hash) … RETURNING id`), so no bcrypt
runs. Entries are inserted with explicit `status`, `joined_at`, and `status_changed_at` through a
small helper in the test file. "This restaurant" and "another restaurant" are UUID constants in
the test files (`RESTAURANT_ID` is added after the criteria, so the tests do not depend on it).

### Race tests (criterion 7c)

Two connections are checked out of the test pool, so the two updates really run on two backends.

**Promise.all** (the issue's design): the entry is `called`; staff seats it while the guest
cancels it.

```ts
const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
try {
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

**Forced overlap**: `Promise.all` alone may let the two updates run one after the other, which
checks the outcome but not the overlap. This case makes `b` wait on `a`'s row lock:

```ts
const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
let aInTransaction = false;
let pending: Promise<ServiceResult<QueueEntry>> | undefined;
try {
  const bPid = (await b.query("SELECT pg_backend_pid() AS pid")).rows[0].pid; // before b's update
  await a.query("BEGIN");
  aInTransaction = true;
  expect((await compareAndSetStatus(a, { id, from: "called", to: "seated", now: t1 })).ok).toBe(
    true,
  );
  pending = compareAndSetStatus(b, { id, from: "called", to: "cancelled", now: t2 });
  await waitUntilBlocked(pool, bPid, { timeoutMs: 5000 }); // polls pg_stat_activity.wait_event_type = 'Lock'
  await a.query("COMMIT");
  aInTransaction = false;
  expect(await pending).toEqual({ ok: false, error: { code: "conflict" } });
} finally {
  if (aInTransaction) await a.query("ROLLBACK");
  await pending?.catch(() => {}); // let b's update settle before b goes back to the pool
  a.release();
  b.release();
}
```

`waitUntilBlocked` is a test helper that throws after the timeout instead of hanging. If the test
fails while `a` is still inside `BEGIN`, the `finally` rolls it back, so no connection returns to
the pool mid-transaction (which would also leave `b` blocked). Under READ COMMITTED, PostgreSQL
re-checks `b`'s `WHERE status = $from` against the committed row, which is exactly the behavior
AD-4 relies on.

### Expected first-run passes (criteria 5 and 6)

Criterion 4's test already includes a UTC-vs-local instant (23:59 PST is the next day in UTC), so
criterion 5 passing is unavoidable, and the obvious `Intl` implementation also handles DST. A
"fake it" green for 4 (a fixed −8 h offset) would keep 6 red, but it is code we would delete one
step later, and criterion 4's Tokyo case now rules it out anyway.

Decided in plan review (Q1):

1. **Keep the skill's stop.** When 5 or 6 passes on its first run, Claude stops and reports; the
   human replies "proceed per plan".
2. **Mutation check**, in the working tree only, never committed. Each mutant replaces the body of
   `serviceDayFor`, and the whole `service-day.test.ts` runs:
   - UTC date (`now.toISOString().slice(0, 10)`) → criterion 5 must fail;
   - fixed −8 h offset → criterion 6 must fail (the midnight after spring forward);
   - system local date (`getFullYear()` / `getMonth()` / `getDate()`) → criterion 4's Tokyo case
     must fail. This mutant matters because this machine's zone is `America/Los_Angeles`, so
     without a non-LA case it would pass every test locally and fail only in CI (UTC).
3. **Commit** each criterion's tests alone, without a `[red]` tag, as
   `test(queue-service): pin <behavior>, passes on first run (#9)`. The body says why (criterion
   4 already covers it) and quotes each mutant and its failing output. The TDD table marks them
   "first-run pass", as #2 and #3 did.
4. Also run `service-day.test.ts` once with `TZ=UTC` and once with `TZ=Asia/Tokyo` to show the
   result does not depend on the machine's zone.

### TDD order and commits

Issue order. Commit scopes: `db` for the migration criteria, `queue-service` for the rest.

1. `docs(explore): findings for queue schema, service day, and shared helpers (#9)`
2. `docs(plan): plan queue schema, service day, and shared helpers (#9)`
3. `docs(plan): address plan review round 1 (#9)` (this revision)
4. `test(queue-service): add test descriptions from issue (#9)`: nine `it.todo` in four files
5. Criteria 1–3: `test(db): [red] …` → `feat(db): [green] …`. Each green grows `003_queue.sql`,
   runs the local test-database reset first, and says so in its body.
6. After criterion 3's green: migrate the dev database and run the MCP check (below)
7. Criterion 4: red → green; criteria 5–6: first-run handling above
8. Criteria 7–8: red → green (→ refactor)
9. Criterion 9: red → green
10. `chore(queue-service): add RESTAURANT_ID constant (#9)`, then
    `docs(plan): record HTTP mapping and service errors in §2.3 (#9)`
11. `test(queue-service): gate coverage for service-day and http (#9)`
12. From-empty run (below), then `docs(plan): record TDD commits (#9)`: criteria → SHA table
    here, in #3's format

Self-check before every commit (`/tdd-issue`): `npm run lint && npm run format:check &&
npm run typecheck && npm test`, plus `npm run test:integration` from step 5 on.

### Local database reset (only while `003_queue.sql` is unmerged)

Before running integration tests after a green step changed `003_queue.sql`:

```bash
docker exec project3-db-1 psql -U tablequeue -d tablequeue_test -c \
  "DROP TABLE IF EXISTS queue_entries, queue_counters; DELETE FROM schema_migrations WHERE name = '003_queue.sql';"
```

Only the throwaway test database, only the objects `003` creates. `globalSetup` then re-applies
the current file. The same command against `tablequeue` is needed only if `003` changes after the
MCP check (for example in review).

**From-empty run (step 12):** before the last self-check, run the reset once more and then the
whole integration suite, so the final `003_queue.sql` is shown to apply in one pass on a database
without it, as it will in CI.

### MCP check (HW5 demonstration)

After criterion 3's green step, when `003_queue.sql` is final:

1. `npm run db:migrate` from this worktree (it uses `DATABASE_URL` from `.env.local`, the dev
   database `tablequeue`). The MCP server reads that database, whose schema is whatever branch
   migrated last; leaving the unmerged `003` there is fine for other worktrees until #9 merges.
2. Through the `tablequeue-db` MCP server (read-only):
   - `search_objects` for tables: `queue_entries` and `queue_counters` exist, with their columns.
   - `search_objects` for indexes on `queue_entries` and `queue_counters`.
   - `execute_sql` on `pg_constraint` for both tables (`conname`, `contype`,
     `pg_get_constraintdef(oid)`): `queue_counters_pkey` is the primary key on
     `(restaurant_id, service_day)`, plus the unique number and check constraints.
   - `execute_sql` on `pg_indexes` for `queue_entries`: `queue_entries_one_active_per_guest` is a
     unique index on `(restaurant_id, guest_id, service_day)` with
     `WHERE status IN ('waiting', 'called')`.
3. Capture: the tool calls and their results go into the HW5 evidence folder (outside the repo),
   and a short "MCP check" section here records the queries and what they showed. The MCP check
   looks; the integration tests are what prove the constraints work.

### Risks

| Risk                                                                                                                  | Mitigation                                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edited `003` silently not re-applied locally, so a green step "passes" on an old schema or fails for the wrong reason | Reset step before each integration run that follows a `003` change; from-empty run at the end; CI always migrates from empty                                                                                         |
| Shared local container: another worktree's integration run truncates or migrates `tablequeue_test` mid-run            | Run integration tests from one worktree at a time; #14/#15 start after #9 merges                                                                                                                                     |
| `pg` returns `date` as a JS `Date`                                                                                    | `to_char(service_day, 'YYYY-MM-DD')` in `QUEUE_ENTRY_COLUMNS`; criterion 8 asserts the string                                                                                                                        |
| Service-day tests pass because the machine is in Los Angeles                                                          | Non-LA cases in criterion 4, the system-local-time mutant, and `TZ=UTC` / `TZ=Asia/Tokyo` runs                                                                                                                       |
| Race test passes without real overlap                                                                                 | Forced-overlap case that waits (with a timeout) until `b` is blocked on the row lock                                                                                                                                 |
| Criteria 5–6 pass on first run                                                                                        | Stop and report per the skill; mutation check as evidence (above)                                                                                                                                                    |
| A non-UUID id reaching `compareAndSetStatus` raises `22P02` (500)                                                     | Ids come from rows looked up through the session (plan §2.3), never from the client; #14/#15 own that lookup                                                                                                         |
| **For #14:** its "Join again" test inserts a `skipped` entry directly and creates no counter row                      | The counter upsert would then return 1 and collide with `queue_entries_number_key`. #14 must seed `queue_counters` in that test (or allocate past the day's highest number). Recorded here so #14's plan picks it up |
| Scope creep into #14/#15 (number allocation, join, call next)                                                         | Not in #9: no criterion asks for it                                                                                                                                                                                  |

### Verification

- Self-check above before every commit; integration suite green locally against real PostgreSQL,
  including the from-empty run.
- `npm run test:coverage` meets the new queue-service threshold and the existing ones.
- MCP check shows both tables, the counter's primary key, and the partial unique index.
- CI green on the PR (lint, typecheck, unit, integration, build, audit).

## Plan review (round 1)

An independent review found six blocking problems; all are fixed above.

| Item                                                                                                   | Change                                                                                                                            |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Shared select list and `RESTAURANT_ID` were private or missing, so #14 and #15 would both edit #9 code | `QUEUE_ENTRY_COLUMNS` and `RESTAURANT_ID` exported (time-zone reader: see round 2)                                                |
| Criterion 3 did not check that yesterday's entry leaves the guest free to join                         | Controls for a leftover `waiting` / `called` entry and for another restaurant                                                     |
| Criterion 1 did not show that all five states are accepted                                             | One insert per state                                                                                                              |
| Service-day tests could pass with an implementation that ignores `timeZone` on this LA machine         | Tokyo / UTC cases in criterion 4, system-local mutant, `TZ=` runs                                                                 |
| Two skill preconditions failed (dirty tree, no `.env.local`)                                           | "Before `/tdd-issue`" section; lockfile restored with npm 11.19.1, `.env.local` created outside this session; inline URLs removed |
| Explore and Plan were one commit                                                                       | Split into `docs(explore)` and `docs(plan)` before this commit                                                                    |

Nits taken: untested `number` / `last_number` checks and `DEFAULT 'waiting'` / `DEFAULT now()`
dropped; red reasons quote the actual message; forced-overlap case rolls back in `finally`, reads
`b`'s pid first, and polls with a timeout; follow-up issue corrected to #17; `docs/plan.md`
Status and Last updated; `already_in_queue` returns the guest's entry; `conflict` for a missing
id documented; #14 counter heads-up in Risks; from-empty run; `ServiceError` / `ServiceResult`
recorded in plan §2.3. Not taken: a separate `toQueueEntry` mapper, because the SQL aliases
already produce `QueueEntry`-shaped rows (see Interfaces).

Decisions on the open questions (owner may override): Q1 first-run passes handled as above; Q2
one growing `003_queue.sql` with the reset and a from-empty run; Q3 `RESTAURANT_ID` in #9 (the
time-zone reader: see round 2); Q4 `restaurant_id uuid` with no `restaurants` table.

## Plan review (round 2)

One blocking item: the planned criterion 10 (`restaurantTimeZone()`) is not in the issue, and
`/tdd-issue` writes one verbatim `it.todo` per issue criterion and adds no behavior the criteria
do not ask for. Decision (not editing the issue; the owner may still choose otherwise): criterion
10 and the reader are dropped from #9 and move to #14, or to whichever of #14/#15 starts first.
`RESTAURANT_ID` stays as a constant.

Nits taken: the `docs/plan.md` bullets are committed only after the code they describe exists;
the forced-overlap race test waits for `b`'s pending update to settle before releasing `b`;
`QUEUE_ENTRY_COLUMNS` is noted as single-table only; the `already_in_queue` entry's `Date`s
JSON-encode to ISO strings, left to #14.

## TDD commits

Built with `/tdd-issue 9`. The nine criteria were committed unchanged as `it.todo` (`47f9c75`)
and each is now the title of a test (criteria 1–6, 8) or a `describe` block (7, 9). Red commits
change only test files and quote the failing output; green commits change no test file. Self-check
before each commit: `npm run lint && npm run format:check && npm run typecheck && npm test &&
npm run test:integration`.

| Criterion           | Red                       | Green     | Refactor  |
| ------------------- | ------------------------- | --------- | --------- |
| 1 Tables            | `dc552b6`                 | `35948df` |           |
| 2 Unique number     | `7c91a59`                 | `2945bd8` |           |
| 3 One active entry  | `e521725`                 | `31a1041` |           |
| 4 Service day       | `355d54c`                 | `68d5f30` | `6f332b0` |
| 5 UTC vs local date | first-run pass: `3c92a37` |           |           |
| 6 DST change        | first-run pass: `5ec80cd` |           |           |
| 7 Compare-and-set   | `852e235`                 | `71920a7` |           |
| 8 Today's entries   | `51f6140`                 | `c96d74e` |           |
| 9 HTTP mapping      | `cfd62e2`                 | `493a2c8` |           |

Other commits (not TDD steps):

| Commit      | What                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------- |
| `8090a5c`   | `chore`: `RESTAURANT_ID` constant (no behavior, no test)                                  |
| `91924aa`   | `docs`: plan.md §2.3 record (service errors, HTTP mapping), v4                            |
| `f42939c`   | `test`: coverage gate for `service-day.ts` and `http.ts` at 90%                           |
| this commit | `test` + `docs`: integration tests import `RESTAURANT_ID`; this table split (review nits) |

### What happened while testing

- **Criteria 5 and 6 passed on their first run**, as planned ("Expected first-run passes"). The
  skill stopped, the run was resumed with "proceed per plan" (decided in plan review Q1), and
  each test was committed without a `[red]` tag after a mutation check in the working tree only (never committed):
  - UTC date (`toISOString().slice(0, 10)`): criterion 5 fails (`expected '2026-11-21' to be
'2026-11-20'`), and so does criterion 4.
  - Fixed −8 h offset: criterion 6 fails at the midnight after spring forward (`expected
'2026-03-08' to be '2026-03-09'`), and so does criterion 4's Tokyo case.
  - System local date (`getFullYear` / `getMonth` / `getDate`): only criterion 4's Tokyo case
    fails. Criterion 5 passes under this mutant on this Los Angeles machine, which is why
    criterion 4 has non-LA cases.
  - `service-day.test.ts` also passes with `TZ=UTC` and `TZ=Asia/Tokyo`.
- **Coverage gate (refactor `6f332b0`):** the planned 90% line first failed at 83.33% branches,
  because `serviceDayFor`'s `?? ""` fallback after `parts.find` could never run (`Intl` always
  returns year, month, and day). Reading the parts with `Object.fromEntries` removed the
  unreachable branch without changing behavior; `service-day.ts` and `http.ts` are now at 100%.
- **Race tests** also passed with `--repeats=9` (each case ten times). The forced-overlap case
  confirms through `pg_stat_activity` that the second update waits on the first one's row lock.
- **Local database resets:** before criterion 2's and 3's green runs, and once more for the
  from-empty run (below).

### Final verification

- From-empty run: `003_queue.sql` dropped from `tablequeue_test`, then the whole integration
  suite: 4 files, 24 tests passed, and `schema_migrations` lists `001`–`003`.
- Self-check: lint, format, typecheck pass; 213 unit tests and 24 integration tests pass;
  `npm run test:coverage` meets every threshold.

## MCP check

After criterion 3's green step (`31a1041`, `003_queue.sql` final), `npm run db:migrate` applied
`003_queue.sql` to the dev database `tablequeue`, and the read-only `tablequeue-db` MCP server
showed:

| Query                                                                  | Result                                                                                                                                                                                                   |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_objects` tables `queue_%` (full)                               | `queue_entries`: the nine columns with the planned types, all `NOT NULL`, only `id` has a default (`gen_random_uuid()`). `queue_counters`: `restaurant_id`, `service_day`, `last_number`, all `NOT NULL` |
| `search_objects` indexes `queue_%`                                     | `queue_counters_pkey` (`restaurant_id, service_day`, primary), `queue_entries_number_key` (unique), `queue_entries_one_active_per_guest` (unique), `queue_entries_pkey`                                  |
| `execute_sql` on `pg_constraint` for both tables                       | `PRIMARY KEY (restaurant_id, service_day)`, `UNIQUE (restaurant_id, service_day, number)`, both checks (party size 1–20, the five statuses), `FOREIGN KEY (guest_id) REFERENCES users(id)`               |
| `execute_sql` on `pg_indexes` for `queue_entries` and `queue_counters` | `queue_entries_one_active_per_guest … (restaurant_id, guest_id, service_day) WHERE (status = ANY (ARRAY['waiting'::text, 'called'::text]))`                                                              |

`search_objects` lists the partial index as a plain unique index; only `pg_indexes` shows its
`WHERE` clause, so the SQL query is the one that confirms the partial index. The MCP check looks;
the integration tests are what prove the constraints work. The tool calls and results were
taken from the run's log into the HW5 evidence folder outside the repo.
