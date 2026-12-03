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
