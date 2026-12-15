# #15 Staff runs the queue

- Issue: #15 · Branch: `feature/15-staff-queue` (from `main` at `0f7b14d`) · Modules: staff-ui
  (`src/app/staff/`), queue-service (`src/lib/queue-service/staff.ts`), db (staff seed script)
- Spec: PRD US-05, US-06, §4, §6.1–6.4 · Plan: [plan.md §2.3](../plan.md) (consistency rules);
  §2.5 (design tokens) is in the open guest PR #23, not yet on `main`

## Goal

As a restaurant staff member, I want to see waiting parties in order, call the next party, and
mark parties seated or skipped, so the queue stays accurate (US-05, US-06).

## Explore findings

_Read-only exploration before any code. Sources: issue #15, `CLAUDE.md` and its imports, PRD
US-05/US-06 and §4, §6.1–6.4, `docs/plan.md` §2.3, `src/lib/queue/`, `src/lib/queue-service/`,
`src/lib/auth/`, `src/lib/db/pool.ts`, `scripts/migrate.mjs`, `test/`, and the open guest PR #23
(`origin/feature/14-guest-queue` at `f73ef47`, read with `git show`, not merged)._

### What exists on `main`

- **Domain (#3, `src/lib/queue/queue.ts`):** `activeQueue(entries, serviceDay)` returns today's
  `waiting` + `called` entries ordered by `number`; `callNext(entries, actor, now, serviceDay)`
  returns `forbidden` for a non-staff actor, `queue_empty` when no active `waiting` entry exists,
  otherwise `transition(next, "called", …)`; `transition(entry, to, actor, now, serviceDay)`
  checks role (`forbidden`), guest ownership (`not_found`), then expiry and the status table
  (`invalid_transition`). Staff may do `waiting → called`, `called → seated | skipped`.
- **Queue service (#9):** `compareAndSetStatus(db, { id, from, to, now })` is one
  `UPDATE … WHERE id = $1 AND status = $2 RETURNING …` (zero rows → `conflict`) and takes a
  `Queryable`, so it runs inside a transaction. `loadQueue(db, restaurantId, serviceDay)` returns
  every entry of the day ordered by number. `QUEUE_ENTRY_COLUMNS` is the shared select list
  (single-table queries only). `RESTAURANT_ID` is the one restaurant (AD-2). `serviceDayFor(now,
timeZone)` computes the day. `toHttpError` maps `unauthenticated` 401, `forbidden` 403,
  `not_found` 404, `invalid_transition` / `conflict` / `queue_empty` 409.
- **Schema (`003_queue.sql`):** `queue_entries` with `queue_entries_number_key` unique on
  `(restaurant_id, service_day, number)`, the partial unique index
  `queue_entries_one_active_per_guest`, and `queue_counters`. No migration is needed for #15.
- **DB (`src/lib/db/pool.ts`):** `withTransaction(db, fn)` (BEGIN/COMMIT/ROLLBACK on one pooled
  connection), `Database` / `Queryable` interfaces, `getPool()`.
- **Auth (#2):** `requireStaff(getSession)` returns `{ ok, user }`, or `{ ok: false, status: 401,
code: "unauthenticated" }` / `{ ok: false, status: 403, code: "forbidden" }`. `guardPage`
  redirects 401 to `/sign-in` and 403 to `/forbidden` (the "403 page"; Next's `forbidden()` needs
  the experimental `authInterrupts` flag, so #2 chose the redirect). The JWT carries `id` and
  `role`. `users.role` is `'guest' | 'staff'` with a unique index on `lower(email)`.
- **Passwords:** `hashPassword` (`src/lib/auth/password.ts`) is bcryptjs, cost 12, and imports
  nothing else; `normalizeEmail` (`validation.ts`) is `trim().toLowerCase()`. Self-registration
  always creates a guest, so staff accounts exist only through the seed script, which does not
  exist yet. `.env.example` has no staff variables.
- **Sign-in landing:** `signInAction` and `registerAction` use `redirectTo: "/account"`, a
  guest-only page, so a staff user who signs in lands on `/forbidden`. PR #23 changes both to
  `/queue` (also guest-only) and leaves the staff landing to #15.
- **Scripts:** `scripts/migrate.mjs` is plain JavaScript run by `node --env-file-if-exists=.env.local`
  and unit-tested through its exported pure function (`migrationTarget(env)`), with errors that
  never echo a secret. Shared code it needs lives in `.mjs` (`src/lib/db/ssl-mode.mjs`).
  Node 24 (this machine: 24.11.0) strips TypeScript types natively, so an `.mjs` script can also
  import a dependency-free `.ts` module by its full file name (checked in a scratch directory).
  `tsconfig.json` does not include `*.mjs`, so scripts are not typechecked.
- **Tests:** `test/db.ts` on `main` has only `createTestPool()` and `truncate()`. Integration test
  files run one at a time against `tablequeue_test` (`fileParallelism: false`). Coverage counts
  `src/lib/**`; `src/lib/queue-service/entries.ts` is integration-only and has no threshold line.
  `@testing-library/react`, `jest-dom` and `jsdom` are installed; `@testing-library/user-event`
  is **not** on `main` (PR #23 adds `14.6.8`).
- **Styling on `main`:** `globals.css` is still the create-next-app default (no tokens).

### What the open guest PR #23 adds that #15 would reuse

| Piece                                                             | On `main`? | Note for #15                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `restaurantTimeZone()` (`src/lib/queue-service/time-zone.ts`)     | no         | #14's plan: "#15 imports this reader instead of writing its own". It is a 16-line file with a unit test and a coverage line (`a60803d`, `cd541ae`, `fa37798`)                                                     |
| Design tokens, surfaces, font (plan §2.5, `globals.css`)          | no         | Semantic names `surface`, `ink`, `ink-muted`, `focus`, `error`, `accent`, `on-accent`, `pill`, `on-pill`, `field`; `data-surface="page" \| "waiting" \| "called"`; a staff `called` row can reuse `called` tokens |
| `PhoneShell`, `ui` class names                                    | no         | Phone-first guest shell. #14's note: "The staff page is tablet-first and keeps its own layout"                                                                                                                    |
| `StatusAnnouncer` (`src/components/status-announcer.tsx`)         | no         | Speaks one fixed `calledMessage` when its `status` prop changes to `called`: a guest-side contract. Staff announce the result of their own action ("Number 12 called"), which it does not cover                   |
| `insertEntry`, `insertGuest`, `backendPids`, `waitForLockWaiters` | no         | Test helpers in `test/db.ts`; #15's Delivery note says tests insert rows directly                                                                                                                                 |
| Sign-in `redirectTo: "/queue"`                                    | no         | Same line #15 must change for the staff landing: a small, expected merge conflict                                                                                                                                 |

How #23 structures the guest side (the staff side mirrors it):

- `src/app/(guest)/queue/page.tsx`: a static shell with the session-dependent part behind
  `Suspense` (Next 16 Cache Components); the inner async component calls
  `restaurantTimeZone()` first, then `guardPage(requireGuest(...))`, then the service, and renders
  a client view with the server actions as props.
- `src/app/(guest)/queue/actions.ts` (`"use server"`): `restaurantTimeZone()` first, then
  `requireGuest`; a refused guard returns `{ status, body: { code } }` and nothing else runs; the
  user id comes from the session; `refresh()` (from `next/cache`) after every service call;
  results go through `toHttpError`.
- Tests: `actions.test.ts` mocks `@/auth`, `next/cache`, the service module and `getPool`, fakes
  `Date`, and stubs `RESTAURANT_TIME_ZONE=Asia/Tokyo` with `now = 2026-11-20T16:00:00Z`, so the
  expected service day (`2026-11-21`) differs from the machine's. `page.test.tsx` (jsdom) renders
  the inner async component directly and mocks the view to assert its props. The view test uses
  Testing Library (and `user-event` for keyboard). The service test is
  `guest.integration.test.ts` with directly inserted rows; race tests use `Promise.all` plus a
  forced-overlap case that waits until the test's own backends block on a lock.
- Each criterion's test table names the test files, the test idea, and the expected red; minimal
  greens are chosen so the next criterion has a real red (for example cancel without the domain
  `transition` first, so "cancel final" fails for real).

### Facts that shape the design

1. **Call next must be atomic across two tablets (plan §2.3, AD-4).** The lowest `waiting` row
   is selected with `FOR UPDATE SKIP LOCKED` in a transaction and changed with
   `compareAndSetStatus`; a concurrent caller skips the locked row and takes the next, or finds
   none (`queue_empty`).
2. **Seat / skip are compare-and-set transitions** from `called`; the domain `transition` gives
   `invalid_transition` for any other status and for a leftover entry from an earlier day.
3. **Entry ids for seat / skip come from the client form.** Staff may act on any entry of the
   restaurant, so there is no ownership check, but the id must be validated: a non-UUID reaching
   PostgreSQL raises `22P02` (a 500), #9's risk table assigns that lookup to #14/#15.
4. **"Today" needs the restaurant's time zone.** The reader is in #23, not on `main`.
5. **Staff land on `/forbidden` after sign-in** today; #15 must route by role.
6. **The seed must hash "like a guest password":** the same `hashPassword` (bcrypt cost 12), so
   the sign-in path (`authenticate` → `verifyPassword`) accepts it.
7. **The shared local database.** All worktrees use `tablequeue_test` on port 5433; another
   worktree's integration run can truncate tables mid-run. Integration runs go one worktree at a
   time; a flake is reported, never "fixed" by weakening a test.
8. **Preconditions not met yet in this worktree:** Docker is not running (no container on 5433)
   and this worktree has no `.env.local` (the main checkout has none either). `/tdd-issue` stops
   on both.
9. **#13 is in flight** and edits `CLAUDE.md`, `.claude/settings.json` and `docs/claude/security.md`;
   #15 should not touch those files. The PR opens only after #13 merges.

## Plan

### Before `/tdd-issue` (preconditions)

1. Start the shared database: Docker Desktop running and the container on port 5433 up
   (`docker compose up -d` from any clone; `docker ps --filter publish=5433` shows it).
2. This worktree needs a `.env.local`: the human copies `.env.example` and fills it in (Claude
   never reads it), or approves passing the public local `TEST_DATABASE_URL` from `.env.example`
   inline to the integration runs.
3. The self-check passes before the first commit of the cycle, including
   `npm run test:integration`.
4. No other worktree runs integration tests at the same time (shared `tablequeue_test`).

### Decisions

| Topic                                | Decision                                                                                                                                                                                                                                                                                                                                                                                                              | Why                                                                                                                                                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base branch                          | `main`, not stacked on #23                                                                                                                                                                                                                                                                                                                                                                                            | The issue says "branch from `main`" and "the staff side never waits on the guest side"                                                                                                                                                 |
| Time-zone reader                     | Copy #23's `src/lib/queue-service/time-zone.ts`, its `time-zone.test.ts`, and its coverage line **byte for byte** in one `chore(queue-service)` commit before criterion 2, crediting #14                                                                                                                                                                                                                              | #14's plan says #15 must not write a second reader. Identical files merge cleanly whichever PR lands first; only the `vitest.config.mts` line may need a trivial hand merge                                                            |
| Design tokens (plan §2.5)            | The staff UI uses the §2.5 semantic class names (`bg-surface`, `text-ink`, `text-ink-muted`, `bg-accent`, `text-on-accent`, `bg-pill`, `text-error`) and `data-surface="page"`; a `called` row uses `data-surface="called"`. Until #23 merges, Tailwind generates nothing for those names, so the page is plain black on white (readable, not styled)                                                                 | No restyle commit later and no edit to `globals.css` (which #23 rewrites). The tablet hand check runs after #23 is merged into this branch, which happens before the PR opens anyway (the PR waits on #13)                             |
| Announcements                        | The staff view has its **own** single `role="status"` region (`aria-live="polite"`, `aria-atomic`) at a fixed position outside the list, holding the latest action's message ("Number 12 called.", "Number 12 seated.", "No parties are waiting.", a refused action's message). Not #23's `StatusAnnouncer`                                                                                                           | `StatusAnnouncer` speaks one fixed message when an entry turns `called`, a guest-side contract; staff need the outcome of their own action, including refusals. It is also not on `main`                                               |
| Routes                               | Staff page `/staff` (`src/app/staff/`, the plan.md module table). Server actions `callNextAction`, `seatAction`, `skipAction` in `src/app/staff/actions.ts`; the client view routes each submit to one of them through one `useActionState`, so one region announces the latest result                                                                                                                                | Three separate server actions: the target status is never a client value; each action is guarded on its own                                                                                                                            |
| Staff landing after sign-in          | New page `/start` (`src/app/start/page.tsx`, `Suspense` + `auth()` as in the guest pages): staff → `/staff`, guest → the guest page (`/account` on `main`, `/queue` after #23), no session → `/sign-in`. `signInAction` uses `redirectTo: "/start"`; `registerAction` keeps the guest page (a new account is always a guest). Tested under **Access (8)**, as #14 tested its sign-in route under its Access criterion | Today staff land on `/forbidden`. The redirect target is the only place that knows the role after sign-in (Auth.js `redirect` callback does not see the user). `redirect()` inside `Suspense` streams a client redirect (Next 16 docs) |
| Sign out on the staff page           | A "Sign out" button using the existing `signOutAction`                                                                                                                                                                                                                                                                                                                                                                | A shared host-stand tablet needs it; no new behavior, and criterion 9 then covers its label                                                                                                                                            |
| Entry id from the form               | Seat / skip validate the id as a UUID string; anything else, and an id that is not in this restaurant, is `not_found` (404) before any update                                                                                                                                                                                                                                                                         | A non-UUID reaching PostgreSQL is `22P02` (a 500); #9 assigned this lookup to #14/#15. Staff may act on any entry of the restaurant, so there is no owner check                                                                        |
| Live refresh                         | None in #15: the list is fresh after every staff action (`refresh()`) and on reload                                                                                                                                                                                                                                                                                                                                   | No criterion asks for polling. Reusing #23's `StatusPoller` on the staff page is a candidate follow-up once #23 merges                                                                                                                 |
| Keyboard test tool                   | **Approved by the owner (2026-12-09):** add `@testing-library/user-event` `14.6.8` (the version #23 already added and reviewed) in a `chore(deps)` commit, installed with `npx npm@11.19.1 install -D`. Fallback without it: assert native `<button type="submit">` inside a `<form>`, focusable, no `tabindex > 0`                                                                                                   | Tab / Enter / Space are only simulated faithfully by user-event; jsdom does not turn a key press into a click                                                                                                                          |
| Seed: a guest already uses the email | **Approved by the owner (2026-12-09):** refuse (non-zero exit, "STAFF_EMAIL belongs to a guest account"), leave the guest row unchanged                                                                                                                                                                                                                                                                               | The criterion covers re-running for the staff account only. Silently promoting a self-registered guest to staff would be a privilege change nobody asked for                                                                           |
| Seed: password rules                 | The same `validateRegistration` as guests: refused when missing, shorter than 8 characters, or longer than 72 bytes (bcrypt truncates beyond that); the email must be valid and is normalized                                                                                                                                                                                                                         | "Hashes the password like a guest password": one rule set, one hash function                                                                                                                                                           |

### Updates before TDD (2026-12-09)

- **Base:** `origin/main` at `b658aba` (#27 hooks, `/review-pr`, `security-reviewer`; #29) is
  merged in with a merge commit. #13 has merged, so the PR may open once #15 is done. PR #23 is
  approved but **not merged**, so `/start`'s guest target stays `/account` for now (see "Merging
  with #23").
- **Branch:** the local branch is `feature/15-staff-queue-impl`, because `feature/15-staff-queue`
  is checked out in the worktree that wrote this plan; it pushes to `feature/15-staff-queue`.
- **Preconditions:** Docker runs the shared `tablequeue-db-1` on 5433. The owner chose to pass
  the public local `TEST_DATABASE_URL` from `.env.example` inline to the integration runs, so this
  worktree has no `.env.local`. The tablet hand check (after #23 merges) needs one.
- **#23 moved on after this plan read it at `f73ef47`.** At `f8138e2` (approved, still open):
  - `time-zone.ts` no longer repeats the bad value in its error (`62ac3e2`). The chore copies the
    reader and its test from `f8138e2`, byte for byte.
  - Actions and the page check the session and role **before** reading `RESTAURANT_TIME_ZONE`
    (`63393e5`, partner review: a denial must not depend on the deployment's settings); the
    setting is still read before any query. #15 does the same: `requireStaff` first, then
    `restaurantTimeZone()`. This replaces "`restaurantTimeZone()` first, `requireStaff` second"
    under "Actions and pages". Criterion 8 adds #23's "still denied when the setting is missing"
    cases, and "a signed-in staff member with no setting stops before any query".
  - The page awaits `connection()` before it reads the session (`473fd00`): Auth.js mints a CSRF
    token while reading it, which Next 16 rejects in a prerender. The staff page and `/start` do
    the same, tested under criterion 8 like #23's prerendering test.

### Call next (plan §2.3, AD-4)

`callNextEntry(db: Database, { staffId, now, serviceDay })` in `src/lib/queue-service/staff.ts`,
inside `withTransaction`:

```sql
SELECT <QUEUE_ENTRY_COLUMNS> FROM queue_entries
 WHERE restaurant_id = $1 AND service_day = $2 AND status = 'waiting'
 ORDER BY number
 LIMIT 1
   FOR UPDATE SKIP LOCKED
```

then the domain `callNext(rows, { role: "staff", userId: staffId }, now, serviceDay)` (zero rows →
`queue_empty`; it also re-checks the role and the transition), then
`compareAndSetStatus(tx, { id, from: "waiting", to: "called", now })`, then COMMIT. A second,
concurrent call skips the locked row and takes the next `waiting` one, or finds none and returns
`queue_empty`, so two presses never call the same entry. While the row lock is held, the
compare-and-set cannot lose; its `conflict` passes through unchanged (no new branch). If a guest's
cancel holds the lowest row's lock, call next takes the next one; if that cancel then rolls back,
a lower number stays `waiting` behind a called one — acceptable and visible in the list.

`staffQueue(db, { serviceDay })` = `activeQueue(await loadQueue(db, RESTAURANT_ID, serviceDay),
serviceDay)` (the same domain function as the guest's parties-ahead, AD-1).

`markEntry(db, { staffId, entryId: unknown, to: "seated" | "skipped", now, serviceDay })`: UUID
check → `SELECT … WHERE id = $1 AND restaurant_id = $2` (none → `not_found`) → domain
`transition(row, to, staffActor, now, serviceDay)` → `compareAndSetStatus(db, { from: row.status,
… })` (a lost race → `conflict`).

### Actions and pages

- `actions.ts` (`"use server"`), each action: `restaurantTimeZone()` first, `requireStaff` second
  (refused → `{ status, body: { code } }`, nothing else runs), staff id from the session,
  `now = new Date()`, service day from `serviceDayFor`, the service call, then `refresh()` after
  every service call; success returns `{ entry }` (the changed entry, for the announcement), an
  error returns `toHttpError(error)`.
- `page.tsx`: static shell + `Suspense`; the inner component calls `restaurantTimeZone()`,
  `guardPage(requireStaff(...))`, `staffQueue`, and renders `StaffQueueView` with the entries, the
  time zone, and the actions.
- `staff-queue-view.tsx` (client, tablet-first): heading "Queue", "Call next" button, a table
  with Number / Party size / Status / Joined (formatted in the restaurant's time zone, for example
  "1:00 AM") / Actions (Seat and Skip on `called` rows only), the empty state "No parties
  waiting." when there are no entries, the status region, and "Sign out".

### Staff seed script

- `scripts/seed-staff.mjs` (plain JavaScript like `migrate.mjs`), run as
  `npm run db:seed-staff` = `node --env-file-if-exists=.env.local scripts/seed-staff.mjs`.
- `staffSeedInput(env)`: pure; reads `STAFF_EMAIL` and `STAFF_PASSWORD`; throws an error naming
  the variable when it is missing or empty, and `validateRegistration`'s rule as a message
  ("STAFF_PASSWORD must be at least 8 characters …"); messages never contain the value.
- `seedStaff(db, { email, password })`: `hashPassword` (imported from
  `../src/lib/auth/password.ts` by file name; Node 24 strips the types) and
  `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'staff')
ON CONFLICT ((lower(email))) DO UPDATE SET password_hash = EXCLUDED.password_hash
WHERE users.role = 'staff' RETURNING id, (xmax = 0) AS created`. No row back → the email is a
  guest's → throw. Returns `{ id, created }`.
- CLI block: `DATABASE_URL` through `withExplicitSslMode`, prints only "staff account created" or
  "staff account updated" (no email, no password), exit 1 with the message on error. (The
  security review moved this into a tested `main()` that redacts the message; see below.)
- `.env.example`: `STAFF_EMAIL=staff@example.com` and an empty `STAFF_PASSWORD=` with a comment
  (an empty value makes the script refuse, so a placeholder can never become a real password).
  Locally only; on Vercel nothing reads them (no new Vercel variable).
- Fallback if importing `.ts` from the script fails in CI or lint: inline the bcrypt call with
  cost 12 and let the integration test pin `bcrypt.getRounds(staffHash) ===
bcrypt.getRounds(await hashPassword(…))`, which the test checks either way.

### Files

| File                                                                     | New / changed | Purpose                                                |
| ------------------------------------------------------------------------ | ------------- | ------------------------------------------------------ |
| `scripts/seed-staff.mjs` + `seed-staff.test.ts` + `.integration.test.ts` | new           | Criterion 1                                            |
| `package.json`, `.env.example`                                           | changed       | `db:seed-staff` script; staff variables (criterion 1)  |
| `src/lib/queue-service/time-zone.ts` + `.test.ts`, `vitest.config.mts`   | new / changed | #23's reader, verbatim (chore)                         |
| `src/lib/queue-service/staff.ts` + `staff.integration.test.ts`           | new           | `staffQueue`, `callNextEntry`, `markEntry`             |
| `src/app/staff/page.tsx` + `page.test.tsx`                               | new           | Staff page, guarded                                    |
| `src/app/staff/actions.ts` + `actions.test.ts`                           | new           | Call next, seat, skip                                  |
| `src/app/staff/staff-queue-view.tsx` + `.test.tsx`                       | new           | List, empty state, buttons, status region              |
| `src/app/start/page.tsx` + `page.test.tsx`                               | new           | Role-based landing                                     |
| `src/app/(auth)/actions.ts` + `actions.test.ts`                          | changed       | `signInAction` → `/start`                              |
| `package.json`, `package-lock.json`                                      | changed       | `@testing-library/user-event` 14.6.8, only if approved |

No migration, no new `src/lib` unit-tested module besides the copied reader (`staff.ts` is
integration-only, like `entries.ts`, so it gets no threshold line). Integration helpers
(`insertEntry`, `insertGuest`) stay local to `staff.integration.test.ts`, so `test/db.ts`, which
#23 rewrites, is not touched.

### Acceptance criteria → tests

Todos go in the first file named for each criterion. Unit tests that depend on the zone stub
`RESTAURANT_TIME_ZONE=Asia/Tokyo` and fake `now = 2026-11-20T16:00:00Z` (service day
`2026-11-21`), and run once more with `TZ=UTC` before their green commit.

| #   | Criterion      | Test file(s) (project)                                                                                                                      | Test idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Expected red                                                                                                                                                                                                                      |
| --- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Staff seed     | `scripts/seed-staff.test.ts` (unit); `scripts/seed-staff.integration.test.ts`                                                               | Unit: missing / empty `STAFF_EMAIL`, missing `STAFF_PASSWORD`, a 7-character password, a 73-byte password are refused with a message naming the variable and not containing the value; 8 characters pass and the email comes back normalized; `.env.example` has `STAFF_EMAIL=` and `STAFF_PASSWORD=` lines. Integration: first run creates one `staff` row; `verifyPassword` accepts the hash and its bcrypt rounds equal `hashPassword`'s; `authenticate` signs the staff in with role `staff`; a re-run with a new password keeps one row and the same id, the new password works and the old does not; a guest's email is refused and the guest row is unchanged | `Failed to resolve import "./seed-staff.mjs"` (unit and integration); `.env.example` has no staff lines                                                                                                                           |
| 2   | Queue list     | `src/lib/queue-service/staff.integration.test.ts`; `src/app/staff/staff-queue-view.test.tsx` (jsdom); `src/app/staff/page.test.tsx` (jsdom) | Service: today's entries inserted out of number order with every status, plus yesterday's `waiting` and `called` → only today's `waiting`/`called`, by number. View: each row shows number, party size, status ("Waiting" / "Called"), and the time joined in the given zone (`16:00Z` in Tokyo → "1:00 AM"). Page: the view gets `staffQueue`'s entries for `2026-11-21` and `timeZone: "Asia/Tokyo"`                                                                                                                                                                                                                                                               | `Failed to resolve import "./staff"`, `"./staff-queue-view"`, `"./page"`                                                                                                                                                          |
| 3   | Empty queue    | `staff-queue-view.test.tsx`                                                                                                                 | `entries: []` → "No parties waiting." and no table rows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Criterion 2's view renders an empty table and no empty-state text                                                                                                                                                                 |
| 4   | Call next      | `staff.integration.test.ts`; `src/app/staff/actions.test.ts`; `staff-queue-view.test.tsx`                                                   | Service: today `seated` #1, `called` #2, `waiting` #4 and #3 (inserted in that order), and yesterday's `waiting` #1 → #3 becomes `called` with `statusChangedAt = now`, others unchanged; no waiting → `queue_empty`, every row unchanged. Action: the session's id, `now`, and `2026-11-21` reach `callNextEntry`; ok → `{ entry }`; `queue_empty` → `{ status: 409, body: { code: "queue_empty" } }`; `refresh` called both times. View: a "Call next" submit button calls the action                                                                                                                                                                              | `callNextEntry is not a function`; `Failed to resolve import "./actions"`; no "Call next" button                                                                                                                                  |
| 5   | Call next race | `staff.integration.test.ts` (`--repeats=9` for the `Promise.all` cases)                                                                     | (a) Two `waiting`, `Promise.all` of two calls → both ok, different ids, both rows `called`. (b) One `waiting` → one ok, one `queue_empty`. (c) Forced: a blocker connection holds `SELECT … FOR UPDATE` on the lowest waiting row; a call resolves within 2 s with the next one. (d) Forced: the only waiting row is locked; a call resolves within 2 s with `queue_empty`. The blocker rolls back in `finally`, and a pending call is awaited                                                                                                                                                                                                                       | Criterion 4's minimal green (no transaction, no lock: `loadQueue` + domain `callNext` + compare-and-set) blocks on the locked row, so (c) and (d) time out; (a)/(b) give `conflict`                                               |
| 6   | Seat / skip    | `staff.integration.test.ts`; `actions.test.ts`; `staff-queue-view.test.tsx`                                                                 | Service: a `called` entry → `seated` (and another → `skipped`), `statusChangedAt = now`, gone from `staffQueue`; `"not-a-uuid"` and an unknown UUID → `not_found`, no `22P02`. Actions: the form's `entryId` and the session's id reach `markEntry` with `to: "seated"` / `"skipped"`; `refresh` called. View: `called` rows have Seat and Skip submit buttons carrying the entry id; `waiting` rows have none                                                                                                                                                                                                                                                       | `markEntry is not a function`; `seatAction` / `skipAction` not exported; no Seat / Skip buttons                                                                                                                                   |
| 7   | Not called     | `staff.integration.test.ts`                                                                                                                 | Seat and skip on `waiting`, `seated`, `skipped`, `cancelled`, and yesterday's `called` → `invalid_transition` with `from` / `to`; each row unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Criterion 6's minimal green (lookup + compare-and-set from `called`, no domain `transition`) returns `conflict` for `waiting`, and **seats** yesterday's `called` entry                                                           |
| 8   | Access         | `actions.test.ts`; `page.test.tsx`; `src/app/start/page.test.tsx` (jsdom); `src/app/(auth)/actions.test.ts`                                 | All three actions: no session → `{ status: 401, body: { code: "unauthenticated" } }`, a guest → 403 `forbidden`; the service and `refresh` are never called. Page: no session → `redirect("/sign-in")`, a guest → `redirect("/forbidden")`, `staffQueue` never called. Landing: `/start` sends staff to `/staff`, a guest to the guest page, no session to `/sign-in`; `signInAction` uses `redirectTo: "/start"`                                                                                                                                                                                                                                                    | Criteria 4 and 6's actions read the id from the session without `requireStaff` (no session reaches the service, a guest gets ok); the page has no guard; `Failed to resolve import "../start/page"`; `redirectTo` is `"/account"` |
| 9   | Labels         | `staff-queue-view.test.tsx` (user-event)                                                                                                    | Every control found by its accessible name, unique per row ("Seat number 12", "Skip number 12"), "Call next", "Sign out"; the table has a caption or label and column headers. Keyboard: Tab reaches "Call next", Enter submits it; Tab reaches a row's Seat, Space submits it; no `tabindex > 0`. Announcement: after a call-next result the one `role="status"` region (same node) reads "Number 12 called."; seat / skip / `queue_empty` / a refused action each update it                                                                                                                                                                                        | Row buttons are named "Seat" / "Skip" (criterion 6's minimal green); no `role="status"` region                                                                                                                                    |

### Expected first-run passes

- **Criterion 9, keyboard test only** (the other criterion 9 tests fail first): criteria 4 and 6
  build native submit buttons inside forms, which are keyboard-usable already. Mutants, each must
  fail: (1) "Call next" as `<div role="button" onClick>` (Tab skips it); (2) the Seat button as
  `type="button"` with no handler (Space does nothing); (3) `tabIndex={-1}` on Skip. It gets its
  own commit, `test(staff-ui): pin keyboard use of the staff controls, passes on first run (#15)`,
  right before criterion 9's red commit (which then holds only failing tests).

- **Criterion 8, "a signed-in staff member with no `RESTAURANT_TIME_ZONE` stops with an error
  naming it, before any query"** (actions and page; added with #23's later changes, see "Updates
  before TDD"): criteria 2, 4 and 6 already read the zone before the service call, so this passes
  on its first run. Mutants, each must fail: (1) the zone falls back to `"UTC"` when the variable
  is missing (no error); (2) the service is called first and the zone read after it. It gets its
  own commit, `test(staff-ui): pin the time-zone read before any query, passes on first run
(#15)`, right before criterion 8's red commit. The other new criterion 8 tests fail first (no
  guard, no `connection()`, no `/start`, sign-in still lands on `/account`).

No other first-run pass is expected; one that happens is a stop.

### Defensive branches accepted without a test

- `callNextEntry`'s compare-and-set `conflict` while holding the row lock: unreachable; it is
  `compareAndSetStatus`'s existing branch, passed through.
- `seed-staff.mjs`'s CLI line, `process.exit(await main(process.env))`. Since the security
  review (below), everything it runs is in `main()`, which has its own tests.

### TDD order and commits

1. `test(staff-ui): add test descriptions from issue (#15)`.
2. `chore(deps)`: user-event, only if approved.
3. Criterion 1 (scope `db`): red, green.
4. `chore(queue-service): bring #14's restaurantTimeZone reader verbatim (#15)`.
5. Criteria 2–9 (scope `queue-service` for service-only, `staff-ui` otherwise; `auth` for the
   landing), each red → green (→ refactor).
6. `docs(plan): record TDD commits (#15)` with the criteria → SHA table.

Self-check before every commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test && npm run test:integration`. Stop before push and PR.

### Merging with #23

Whichever lands second merges `main` and expects: `(auth)/actions.ts` and its test (sign-in →
`/start`, register → `/queue`), `/start`'s guest target (`/account` → `/queue`), `package.json` /
`package-lock.json` if user-event was added (take `main`'s, then `npx npm@11.19.1 install`), and
possibly the `vitest.config.mts` threshold block. `time-zone.ts` and its test are identical and
merge cleanly. After the merge: the tablet hand check with the real tokens, then the PR (once
#13 has merged), then `security-reviewer` (from #13) with its result posted as a PR comment.

### Risks

| Risk                                                                       | Mitigation                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Race tests pass without real overlap                                       | Forced-overlap cases (5c, 5d) with a held row lock and a 2 s bound; `--repeats=9` for the `Promise.all` cases |
| Another worktree truncates `tablequeue_test` mid-run                       | One worktree at a time; a flake is reported, never worked around by weakening a test                          |
| Importing a `.ts` file from `seed-staff.mjs` fails in CI (Node 24) or lint | Fallback above; the rounds check pins "like a guest password" either way                                      |
| The page looks unstyled until #23 merges                                   | Expected (token names only); hand check after the merge                                                       |
| A guest page link for staff, or staff stuck on `/forbidden`                | `/start` landing, tested under criterion 8                                                                    |
| Scope creep (polling, staff cancel, ETAs)                                  | Not in #15; polling noted as a follow-up                                                                      |

## How the work was done

1. The 9 acceptance criteria from #15 were committed unchanged as `it.todo` descriptions
   (`acc5682`), each the title of a `describe` block in the first test file named for it above.
2. Before criterion 1: `@testing-library/user-event` 14.6.8 (`c12294a`, approved). Between
   criteria 1 and 2: #14's `restaurantTimeZone` reader, byte for byte (`9ec1a09`).
3. Each criterion went red → green (→ refactor). Red commits change only test files and quote the
   failing output (and the typecheck error, when a test names a module or prop that does not
   exist yet). The two predicted first-run passes have their own pin commits, each with its
   mutants and their failures in the body.
4. Self-check before each commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test`, plus `npm run test:integration` for database, auth, and action changes. Unit tests
   that depend on the zone also ran with `TZ=UTC` before their green; the `Promise.all` race
   cases ran with `--repeats=9`.

| #   | Criterion      | Pin       | Red       | Green     | Refactor  |
| --- | -------------- | --------- | --------- | --------- | --------- |
| 1   | Staff seed     |           | `64affd9` | `4d7af1b` |           |
| 2   | Queue list     |           | `2c0d38e` | `6464036` |           |
| 3   | Empty queue    |           | `9a3b91f` | `14e2288` |           |
| 4   | Call next      |           | `a55087f` | `955d628` |           |
| 5   | Call next race |           | `1576963` | `da5d01c` |           |
| 6   | Seat / skip    |           | `80c43ba` | `d510ece` |           |
| 7   | Not called     |           | `67a2efd` | `fba1af0` |           |
| 8   | Access         | `6c0da52` | `c46fb3b` | `bf7e30a` | `23f067f` |
| 9   | Labels         | `d297bdd` | `79a4af3` | `a2dd593` |           |
| 8   | Access (#23)   |           | `c5af3e0` | `f574170` |           |

Criterion 8's pin was added with #23's later changes, so its prediction was committed first
(`eb553ae`); criterion 9's was in the plan from the start.

After the table was first recorded (`f8ad507`), #23 merged on `main` (with #31 and #39), so this
branch merged `main` (`b264b91`). The conflicts were the ones "Merging with #23" expected:
`(auth)/actions.ts` and its test (sign-in keeps `/start`, register keeps `/queue`; main's test of
the guest's sign-in landing now expects `/start`) and `vitest.config.mts` (main's guest-ui blocks
added; the file is now identical to main's). `package.json`'s dependencies, the lockfile, and
`time-zone.ts` merged cleanly and match main. The last row then moved `/start`'s guest target
from `/account`, which #23 removed, to `/queue`.

Before the PR opened, `main` was merged once more (`47156ba`: #30, #37, #38, #40), with no
conflicts. #15 changes nothing under `src/lib/queue/`, so the mutation-testing rule from #40 does
not apply. The full self-check, the coverage thresholds, `next build`, and `npm audit` passed
there.

## Decisions made while testing

- **Tests beyond the table above**, each named in its commit body: the page hands the view each
  server action (Call next, Seat / Skip, Sign out); seat / skip ignore a `to` field in the form
  and send a missing `entryId` on as `null` (404); an entry of another restaurant is
  `not_found`.
- **`asStaff` helper** (`23f067f`): the three actions shared the guard, the time-zone read, the
  call, and `refresh()`, so they now differ only in the service call. `callNextAction` keeps
  `useActionState`'s two parameters, with a scoped `eslint-disable` that says why.
- **One action state, no hidden field** (criterion 9's green): each form dispatches
  `[serverAction, formData]` to one `useActionState`, so the single status region always shows
  the latest result and nothing extra is posted. The target status still comes from which server
  action runs. Trade-off: a press before hydration does nothing instead of posting the form.
- **Row button names:** visible "Seat" / "Skip" plus an sr-only "number 12". The space sits
  outside the span, because `dom-accessibility-api` (Testing Library) trims a span's leading
  space ("Seatnumber 12").
- **Refusal messages:** a `Record` over every error code in the view, so a new code fails
  typecheck until it has a message; the two guest-only codes share a generic one.

## Security review (PR #41)

`security-reviewer` ran on the PR before it left draft
([comment](https://github.com/Jasmine-G-uo/tablequeue/pull/41#issuecomment-7716151258)): no
blocking findings, four non-blocking. The owner chose (2026-12-14) to fix 1 and 4 in this PR,
document 2, and open an issue for 3.

1. **The seed printed a raw error message** (A02 / A05), which could include the password from
   `DATABASE_URL`. Fixed test-first (red `5b0680c`, green `9ee4a8d`): the CLI is now
   `main(env, { connect, log, error })`, which prints failures through `migrate.mjs`'s
   `redact()`. That function gained `export`, its only change; it was already tested there.
2. **A new staff password does not end sessions** (A07): sessions are signed JWTs that last up
   to 8 hours. Documented next to `STAFF_PASSWORD` in `.env.example`: to sign out a lost tablet
   at once, also replace `AUTH_SECRET`, which signs everyone out. A per-user session version
   checked on each request would need a database read in `requireStaff`; not at this scope.
3. **Denied actions are not logged** (A09). The guest side has the same gap, and so do failed
   sign-ins, so it is its own issue: #42.
4. **Whole queue rows reached the browser** (data minimization), including each guest's account
   id. Fixed test-first (red `372544d`, green `694fdfb`): `StaffEntry` and `toStaffEntry`
   (`src/app/staff/staff-entry.ts`) keep the id, number, party size, status, and time joined;
   the page and the actions' results pass through it. The queue service still returns whole
   rows.

## Tablet hand check (2026-12-14)

The check #15's Delivery asks for before merge, run on the PR head with `main` merged in. Claude
ran it in the desktop app's browser at 768×1024 (portrait) and 1024×768 (landscape), against
`next dev` with throwaway values and a throwaway database (`tablequeue_handcheck_15`, dropped
afterwards): one seeded staff account and today's entries 1–6 (1 seated, 2–6 waiting) plus
yesterday's `called` entry. No `.env.local` was read or written.

- Signed out, `/staff` goes to sign-in; staff sign-in goes through `/start` to `/staff`; a
  signed-in guest gets `/forbidden`; Sign out returns to sign-in.
- The list showed 2–6 by number with Pacific times; the seated entry and yesterday's were hidden.
  Call next, Seat, and Skip each updated the list and the status region ("Number 2 called.",
  "Number 2 seated.", "Number 3 skipped."); two called rows each had their own Seat / Skip. With
  the queue empty, "No parties waiting." showed, and Call next answered "No parties are waiting."
- No horizontal scroll in either orientation; every button is 48 px tall; text contrast is
  9.2:1 (10.1:1 on Call next); the focus ring is a 3 px outline in the surface's focus colour; no
  `tabindex` above 0.
- **Found:** a called row looked like a waiting row. The decision table (Design tokens) says a
  called row uses `data-surface="called"`, which the view never set. Fixed test-first (red
  `7fd146c`, green `af46089`): the row takes the called surface (basil, white text, 10.1:1;
  white focus ring and button borders), and every cell gets `px-3 py-2`, so the band has room
  around its text and two called rows' buttons no longer touch. Checked again at both sizes.
- In the browser tool, a click on the sign-in and register buttons sometimes posted nothing
  (no request, no console error, the form already hydrated); `requestSubmit()` and a second
  click worked. Not reproduced as an app bug, and those forms are #2's and #14's.

## Incident: bcrypt timeouts under load

Other sessions on the same machine kept the load average between 11 and 91. The bcrypt tests in
`src/lib/auth/authenticate.integration.test.ts`, and in three full unit runs those in
`src/lib/auth/password.test.ts`, then ran just past Vitest's 5 s limit, sometimes with a
follow-on assertion failure in the same file. They pass alone and at low load, and no #15 commit
touches them. The owner chose (2026-12-09) to rerun the file alone and fix the limit in a
follow-up; commit bodies say when a rerun was needed.

The merge of `main` brought #23's 30 s limit for `password.test.ts`, which ended the unit
timeouts. The integration files still time out under load: at `f574170`, 8 of 98 integration
tests in `authenticate.integration.test.ts` and `users.integration.test.ts` (both identical to
main) took 5.2–10.7 s, also when rerun alone; with `--testTimeout=30000` on the command line
(not committed) both files pass 16 of 16. At `47156ba`, at load average 5–20, all 100
integration tests passed on the first run. The follow-up gives them the same 30 s limit.
