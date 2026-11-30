# #14 Guest joins, follows, and cancels a queue entry

- Issue: #14 · Branch: `feature/14-guest-queue` (stacked on `feature/9-queue-schema`, PR #19,
  which is stacked on `chore/12-tdd-skill-v1`, PR #18; retargets `main` once both merge) ·
  Modules: queue-service, guest-ui
- Spec: PRD US-02, US-03, US-04, §4, §6.1, §6.2, §6.4 · Design: [plan.md §2.2–2.3](../plan.md),
  AD-1, AD-4, AD-6, AD-7
- The first criteria are built with `/tdd-issue` v1 (HW5 task 2); the pull request opens only
  after #9 (PR #19) and #13 merge

## Goal

A signed-in guest joins the waitlist with a party size, sees their number, party size, status, and
parties ahead (refreshed at least every 10 s, with a screen-reader announcement when called), sees
the outcome once the entry is final, and can leave the waitlist. Every rule is enforced on the
server and by the database; ownership always comes from the session.

## Explore findings

_Read-only exploration before any code. Sources: issues #9, #13, #14, #15, `CLAUDE.md` and its
imports, `docs/plan.md` §2.2–2.3, `docs/PRD.md` §4, §6, `docs/claude/security.md`,
`docs/plans/9-queue-schema.md`, `src/lib/queue/`, `src/lib/queue-service/`, `src/lib/auth/`,
`src/lib/db/pool.ts`, `src/app/`, `test/`, `vitest.config.mts`, `.github/workflows/ci.yml`,
`.env.example`, `.claude/skills/tdd-issue/SKILL.md`, and the bundled Next.js 16 docs
(`refresh`, `useRouter`, server actions, `forbidden`)._

### What exists after #9

- **Schema (`003_queue.sql`):** `queue_entries` (nine columns, `party_size` 1–20 check, status
  check, `queue_entries_number_key` unique on `(restaurant_id, service_day, number)`),
  `queue_entries_one_active_per_guest` partial unique index on
  `(restaurant_id, guest_id, service_day) WHERE status IN ('waiting','called')`, and
  `queue_counters` keyed by `(restaurant_id, service_day)`. No defaults except `id`; the app
  passes `status`, `joined_at`, `status_changed_at`.
- **queue-service:** `QUEUE_ENTRY_COLUMNS` (single-table select list producing `QueueEntry` rows),
  `compareAndSetStatus(db, { id, from, to, now })` (zero rows → `conflict`), `loadQueue(db,
restaurantId, serviceDay)` (all statuses, by number), `ServiceError` / `ServiceResult`,
  `toHttpError` (status + body; `already_in_queue` carries the entry, `invalid_party_size` carries
  `fields.partySize`), `RESTAURANT_ID`, `serviceDayFor(now, timeZone)`.
- **Not in #9, left to #14:** the number allocation (`INSERT … ON CONFLICT … RETURNING` on
  `queue_counters`), the join transaction, mapping `23505` on the partial index to
  `already_in_queue`, and the `RESTAURANT_TIME_ZONE` reader (moved here in #9's plan review
  round 2). #9's risk table also warns that a test which inserts a `skipped` entry directly must
  seed `queue_counters`, or the next upsert returns 1 and collides with `queue_entries_number_key`.
- **Domain (#3):** `validatePartySize(unknown)`, `canJoin`, `activeQueue`, `partiesAhead`
  (null unless active and waiting), `transition` (role → ownership `not_found` → expiry/status
  table `invalid_transition`), all pure, service day passed in.
- **Auth (#2):** `requireGuest(getSession)` / `requireStaff` return `{ ok, user }` or
  `401 unauthenticated` / `403 forbidden`; `guardPage(result, redirect)` sends 401 to `/sign-in`
  and 403 to `/forbidden`. Auth.js v5 JWT sessions carry `user.id` (UUID) and `user.role`.
  Server actions in `src/app/(auth)/actions.ts` are unit-tested with `vi.mock("@/auth")`,
  `vi.mock("next-auth")`, and `vi.mock("@/lib/db/pool")`.
- **Pages:** `/` (home), `/sign-in`, `/register` (shared `CredentialsForm`), `/account` (the
  signed-in guest landing; placeholder text "Joining the waitlist arrives in the next sprint"),
  `/forbidden`. All use an ad-hoc `max-w-sm p-6` column with black buttons; `layout.tsx` still
  has the create-next-app title and Geist fonts; `globals.css` has only background/foreground
  tokens. Sign-in and register redirect to `/account`.
- **Testing setup:** unit project in node with per-file `// @vitest-environment jsdom` for
  components; `@testing-library/react`, `/dom`, `/jest-dom` installed; **no
  `@testing-library/user-event`**. Integration project uses `test/db.ts` (`createTestPool()` with
  `max: 4`, `truncate()`), runs files one at a time. Coverage counts unit tests only; each module
  adds its own threshold line.
- **Config:** `.env.example` and CI already set `RESTAURANT_TIME_ZONE=America/Los_Angeles`.
  Nothing reads it yet. `getPool()` throws if `DATABASE_URL` is missing (the existing
  "refuse to run without required config" pattern).

### Facts that shape the design

- **Next.js 16 (bundled docs):** server actions compare `Origin` with `Host` and abort on a
  mismatch, which is the CSRF protection PRD §6.1 accepts ("an origin check"). `refresh()` from
  `next/cache` may be called only inside a server action; `router.refresh()` (client) re-renders
  the server components of the current route and keeps client state such as `useState`, which
  is what lets a client "announcer" remember the previous status across polls. `forbidden()`
  needs the experimental `authInterrupts` flag, so #2's redirect to `/forbidden` stays.
- **Interleavings of the cancel race.** A naive cancel (read the entry, run `transition`, then
  compare-and-set) gives `conflict` only when the staff update lands between the read and the
  update. If the staff update commits before the guest's read, the guest sees `seated` and gets
  `invalid_transition`, which breaks "exactly one succeeds and the other fails with `conflict`".
  PRD §4.2 defines `conflict` as "the entry no longer has the expected current status", so the
  status the guest last saw must reach the server (see Plan, cancel).
- **Join races.** The counter upsert takes a row lock, so concurrent joins on the same day are
  serialized at the counter; a same-guest double join then fails at the partial unique index
  (`23505`, constraint `queue_entries_one_active_per_guest`). Rolling the transaction back also
  rolls back the counter increment, so no number is burned by a refused join.
- **The 4-connection test pool** is enough for a forced-overlap join test (one blocker, two
  joins, one `pg_stat_activity` poll) with no spare; the plan uses a second small pool for the
  blocker.
- **Worktree setup:** the first `npm install` in this worktree (global npm 11.6.1) again rewrote
  `package-lock.json` (dropped every `"libc"` field), the same incident #9 and #12 recorded. Fixed
  with `git restore package-lock.json && npx npm@11.19.1 ci`; the tree is clean.
- **`.env.local` is missing in this worktree** (`test -f .env.local` fails; the file was never
  opened). `/tdd-issue` stops without it for integration tests; the owner creates it from
  `.env.example` before the skill runs.
- **Branch:** Orca created the worktree on `Jasmine-G-uo/14-guest-queue`, which does not match the
  skill's `<type>/<n>-<slug>` precondition; `feature/14-guest-queue` was created from it at the
  same commit (`078590a`).

## Plan

### Before `/tdd-issue` (preconditions)

1. **Branch:** `feature/14-guest-queue` (done). Stacked on `feature/9-queue-schema`; after #9
   merges, merge `main` into it (workflow.md, stacked PRs).
2. **Lockfile:** restored with `npx npm@11.19.1 ci` (done, see Explore). Never run a bare
   `npm install` here.
3. **`.env.local`:** missing. The owner creates it from `.env.example` with the local Docker
   values; Claude checks it with `test -f .env.local` only.
4. **Design:** the owner picks one of the three options in the design write-up (outside the repo,
   `design/14-options.md` and `.html`). Nothing in the TDD cycles depends on the choice (see
   "Applying the chosen design").
5. **`git status`** clean; `npm test` and `npm run test:integration` green before the
   descriptions commit.

### Decisions

| Topic                    | Choice                                                                                                                                                                                                                                     | Why                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Join transaction         | One `withTransaction`: domain `canJoin` on the guest's entries of the day (fast path) → counter upsert → `INSERT … RETURNING ${QUEUE_ENTRY_COLUMNS}` with `status 'waiting'`, `joined_at = status_changed_at = now`                        | Plan §2.3, AD-4; the counter row lock serializes joins of the same day, including the first one                                                                                                             |
| `23505` on join          | Only `constraint === "queue_entries_one_active_per_guest"` is caught: the transaction has rolled back (counter included), the guest's active entry is loaded, `already_in_queue` with it. Any other error rethrows                         | "never a server error" for a double join; a `queue_entries_number_key` violation would be a real bug and must not be hidden                                                                                 |
| Party size from a form   | The action turns a field that is 1–2 ASCII digits into a number and passes anything else unchanged; `validatePartySize` decides                                                                                                            | PRD §4.1 rejects strings for JSON bodies; a form field is always text, so the conversion happens once at the boundary and the domain stays the single rule                                                  |
| Status read              | `guestStatus` loads the day with `loadQueue` and returns only the guest's own entry (active one, else their highest-numbered entry today) and `partiesAhead` from the domain                                                               | `partiesAhead` from the same list staff see (AD-1, anti-goal "views disagree"); no other guest's row leaves the server                                                                                      |
| Cancel lookup            | `SELECT … WHERE id = $1 AND guest_id = $session`; a missing, foreign, or malformed id (not a UUID, checked before SQL) is `not_found`                                                                                                      | Ownership from the session (plan §2.3); a malformed id must not reach PostgreSQL as `22P02` (500)                                                                                                           |
| Cancel concurrency token | The cancel form also posts `expectedStatus`, the status the guest was shown. If the row's status differs, `conflict`; else domain `transition`, then `compareAndSetStatus` with `from = expectedStatus`                                    | Gives `conflict` in every interleaving of the cancel race (table below), matching PRD §4.2's "expected current status". It is an optimistic-concurrency token, never an authorization input                 |
| Missing token            | Optional: without `expectedStatus`, the loaded status is used                                                                                                                                                                              | Keeps the service usable from tests and the API shape simple; the form always sends it                                                                                                                      |
| Transport                | Server actions (`joinAction`, `cancelAction`) with `useActionState`; no new route handlers                                                                                                                                                 | Built-in Origin check covers CSRF (PRD §6.1); matches #2's actions                                                                                                                                          |
| Action result            | `undefined` on success (after `refresh()` from `next/cache`), else `toHttpError(error)` (`{ status, body }`)                                                                                                                               | PRD §6.2 statuses without new types; the UI picks its message from `body.code`                                                                                                                              |
| Polling                  | Client `StatusPoller` calls `router.refresh()` every `STATUS_POLL_MS = 5000` and clears the timer on unmount                                                                                                                               | ≤ 10 s with margin for a slow response; `router.refresh()` keeps client state, so the announcer can compare old and new status                                                                              |
| Announcement             | Client `StatusAnnouncer` renders one `role="status"` (`aria-live="polite"`, `aria-atomic`) region on every guest page, and writes the called message only when the status changes to `called`                                              | The region must exist before its text changes, or screen readers skip it; announcing every poll would be noise                                                                                              |
| Restaurant time zone     | `src/lib/queue-service/time-zone.ts`: `readRestaurantTimeZone(env)` (pure) and `restaurantTimeZone()` (reads `process.env` once, memoized). Missing, empty, or not a canonical IANA name → throws an `Error` naming `RESTAURANT_TIME_ZONE` | #9 review moved it here. #15 imports `restaurantTimeZone()` and calls `serviceDayFor(now, restaurantTimeZone())`, so both sides compute "today" the same way                                                |
| IANA check               | Valid iff `Intl.supportedValuesOf("timeZone").includes(v) \|\| v === "UTC"`; no trimming                                                                                                                                                   | Node 24's `Intl.DateTimeFormat` also accepts `+05:00` and `EST`, which are not IANA zones; the canonical list omits `UTC`, which CI-like setups use. Aliases such as `US/Pacific` are rejected (documented) |
| Route                    | Guest page at `/queue`; sign-in and register `redirectTo: "/queue"`; `/account` is removed and its sign-out button moves to the shared header                                                                                              | `/account` was #2's placeholder for exactly this page; one guest landing page                                                                                                                               |
| Strings                  | All guest-facing copy in `src/app/(guest)/queue/copy.ts`; tests import it                                                                                                                                                                  | Tests stay the same whichever design (and wording) wins                                                                                                                                                     |

### Files

| File                                                                                  | New/changed | What                                                                                      |
| ------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| `src/lib/queue-service/time-zone.ts` + `.test.ts`                                     | new         | `readRestaurantTimeZone`, `restaurantTimeZone` (unit)                                     |
| `src/lib/queue-service/guest.ts`                                                      | new         | `joinQueue`, `guestStatus`, `cancelEntry`; `"server-only"`                                |
| `src/lib/queue-service/guest.integration.test.ts`                                     | new         | Criteria 1–7, 9–13 at the service level, real PostgreSQL, race tests                      |
| `src/app/(guest)/queue/actions.ts` + `.test.ts`                                       | new         | `joinAction`, `cancelAction`, `partySizeFromForm` (unit, mocked auth and service)         |
| `src/app/(guest)/queue/page.tsx` + `page.test.tsx`                                    | new         | Guard, `guestStatus`, view, poller (thin; the inner async component is tested with mocks) |
| `src/app/(guest)/queue/guest-queue-view.tsx` + `.test.tsx`                            | new         | Join form, status, outcome, cancel form (jsdom)                                           |
| `src/app/(guest)/queue/status-poller.tsx`, `status-announcer.tsx` + tests             | new         | Polling and the live region (jsdom, fake timers)                                          |
| `src/app/(guest)/queue/copy.ts`                                                       | new         | Guest-facing strings                                                                      |
| `src/app/(guest)/account/page.tsx`                                                    | removed     | Replaced by `/queue`                                                                      |
| `src/app/(auth)/actions.ts`                                                           | changed     | `redirectTo: "/queue"`                                                                    |
| `src/app/globals.css`, `src/app/fonts.ts`, `src/app/layout.tsx`                       | changed/new | Design tokens, fonts, title (after the chosen option; refactor commits)                   |
| `src/components/phone-shell.tsx`, `(auth)/layout.tsx`, `(guest)/layout.tsx`           | new         | Shared phone-first header and column                                                      |
| `src/app/page.tsx`, `(auth)/*/page.tsx`, `credentials-form.tsx`, `forbidden/page.tsx` | changed     | Use the shell and tokens (no behavior change)                                             |
| `test/db.ts`                                                                          | changed     | `insertGuest`, `insertEntry` (also seeds the counter), `waitForLockWaiters` helpers       |
| `vitest.config.mts`                                                                   | changed     | New threshold line `"src/lib/queue-service/time-zone.ts"` at 90%                          |
| `docs/plan.md`                                                                        | changed     | §2.3: join/cancel record, time-zone reader location; v5; change log                       |

### Interfaces (queue-service)

```ts
// time-zone.ts
readRestaurantTimeZone(env: Record<string, string | undefined>): string; // throws if missing or not IANA
restaurantTimeZone(): string; // process.env.RESTAURANT_TIME_ZONE, read once

// guest.ts (server-only)
type GuestStatus = { entry: QueueEntry | null; partiesAhead: number | null };
joinQueue(db: Database, input: { guestId: string; partySize: unknown; now: Date; serviceDay: string }):
  Promise<ServiceResult<QueueEntry>>;
guestStatus(db: Queryable, input: { guestId: string; serviceDay: string }): Promise<GuestStatus>;
cancelEntry(db: Queryable, input: {
  guestId: string; entryId: unknown; expectedStatus?: unknown; now: Date; serviceDay: string;
}): Promise<ServiceResult<QueueEntry>>;
```

`guestId` is always `session.user.id`, passed by the action after `requireGuest`; no service
function reads a user id from a request body. `RESTAURANT_ID` is used inside `guest.ts`.

### Join (criteria 1–6)

```sql
-- inside one transaction, after validatePartySize and canJoin
INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES ($1, $2, 1)
ON CONFLICT (restaurant_id, service_day)
DO UPDATE SET last_number = queue_counters.last_number + 1
RETURNING last_number;

INSERT INTO queue_entries (restaurant_id, guest_id, party_size, service_day, number, status,
                           joined_at, status_changed_at)
VALUES ($1, $2, $3, $4, $5, 'waiting', $6, $6)
RETURNING ${QUEUE_ENTRY_COLUMNS};
```

- Same guest, two requests at once: both pass the fast path, the counter row lock lets one finish
  first; the second's insert hits the partial unique index, rolls back (its counter increment
  too), and returns `already_in_queue` with the winner's entry.
- Different guests at once: each gets the next counter value; the unique number constraint is the
  backstop.
- "Join again" (criterion 6): the test inserts a `skipped` entry with `insertEntry`, which also
  sets `queue_counters.last_number` to that number (#9's risk note), then joins and expects
  `number + 1`.

### Cancel (criteria 10–13)

1. `entryId` not a UUID string → `not_found`. Row by `id` and `guest_id = session` → none →
   `not_found`.
2. `expectedStatus` given and `≠ row.status` → `conflict`.
3. Domain `transition(row, "cancelled", { role: "guest", userId }, now, serviceDay)` → `forbidden`
   / `not_found` / `invalid_transition` (final or leftover entry).
4. `compareAndSetStatus(db, { id, from: expectedStatus ?? row.status, to: "cancelled", now })` →
   zero rows → `conflict`.

Interleavings of the cancel race (entry `called`, guest sends `expectedStatus: "called"`, staff
runs `compareAndSetStatus` `called → seated`):

| Order                                              | Guest               | Staff      |
| -------------------------------------------------- | ------------------- | ---------- |
| Staff commits before the guest's read              | `conflict` (step 2) | ok         |
| Guest reads `called`, staff commits, guest updates | `conflict` (step 4) | ok         |
| Guest's update waits on staff's uncommitted update | `conflict` (step 4) | ok         |
| Guest commits first                                | ok                  | `conflict` |

Without step 2, the first row would give `invalid_transition`.

### Acceptance criteria → tests

Each criterion's text becomes one `it.todo` (verbatim, per `/tdd-issue`) in the **first** file
listed; when a criterion needs tests in a second file, that file uses the same criterion text as
its `describe` title (see the skill notes). Red reasons are expected; each red commit quotes what
Vitest and `tsc` actually printed.

| #   | Criterion          | Test file(s) (project)                                                            | Test idea                                                                                                                                                                                                                                                                                                                                                                                         | Expected red                                                                                                                                       |
| --- | ------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Join               | `guest.integration.test.ts`; `actions.test.ts`; `time-zone.test.ts`               | First join of the day → `waiting`, number 1, `serviceDay`, `joinedAt = statusChangedAt = now`; a second guest gets 2; counter row `last_number = 2`. Action: the session's user id and `serviceDayFor(now, restaurantTimeZone())` reach `joinQueue` (mocked). Reader: valid zone returned; missing, `""`, `Mars/Olympus`, `+05:00`, `EST`, `US/Pacific` throw naming the variable; `UTC` accepted | `Failed to resolve import "./guest"` / `"./actions"` / `"./time-zone"` and TS2307                                                                  |
| 2   | Invalid party size | `guest.integration.test.ts`; `actions.test.ts`                                    | `"3"`, `3.5`, `null`, `undefined`, `0`, `21` → `invalid_party_size`; no entry and no counter row. Form: `"3"` → 3, `" 3"`, `"3.0"`, `"3e1"`, `""`, a `File` → passed unchanged (rejected)                                                                                                                                                                                                         | `"3"` is accepted as 3 by PostgreSQL (`ok: true`), `21` throws `23514`; `partySizeFromForm` is not exported                                        |
| 3   | Already in queue   | `guest.integration.test.ts`                                                       | Guest with a `waiting` (and, separately, `called`) entry joins → `already_in_queue` with that entry (`toEqual`), row count unchanged. Control: yesterday's `waiting` entry does not block                                                                                                                                                                                                         | Second insert throws `23505 … queue_entries_one_active_per_guest` (no fast path yet)                                                               |
| 4   | Double join        | `guest.integration.test.ts`                                                       | (a) `Promise.all` of two joins, same guest → one ok, one `already_in_queue` with the winner's entry, one row, `last_number = 1`. (b) Forced overlap: a blocker connection (second pool) holds the day's counter row (`BEGIN; SELECT … FOR UPDATE`), both joins start, `waitForLockWaiters(2)`, blocker commits                                                                                    | (b) throws `23505` (both passed the fast path; no mapping yet)                                                                                     |
| 5   | Different numbers  | `guest.integration.test.ts`                                                       | Eight guests, a fresh day (no counter row), `Promise.all` → numbers are exactly 1–8                                                                                                                                                                                                                                                                                                               | **Expected first-run pass** (counter upsert exists since criterion 1). Mutation: `max(number) + 1` instead of the upsert must fail (`--repeats=9`) |
| 6   | Join again         | `guest.integration.test.ts`                                                       | `skipped` entry number 4 inserted directly (counter seeded to 4) → join → `waiting`, number 5                                                                                                                                                                                                                                                                                                     | **Expected first-run pass**. Mutation: a fast path that blocks any entry of the day must fail                                                      |
| 7   | Status page        | `guest-queue-view.test.tsx` (jsdom); `guest.integration.test.ts`; `page.test.tsx` | View: `entry: null` → join form; `waiting` → number, party size, status, parties ahead; `called` → no parties-ahead line. Service: own entry and `partiesAhead` with mixed statuses, others' entries not returned, yesterday ignored. Page: renders the view for the session guest                                                                                                                | `Failed to resolve import "./guest-queue-view"`; `guestStatus is not a function`                                                                   |
| 8   | Called             | `status-announcer.test.tsx`; `status-poller.test.tsx` (jsdom)                     | Announcer: rerender `waiting → called` → `role="status"` text is the called message; no text on first render or on `waiting → waiting`. Poller: fake timers, `refresh` called within 10 000 ms, `STATUS_POLL_MS ≤ 10 000`, no calls after unmount                                                                                                                                                 | `Failed to resolve import "./status-announcer"` / `"./status-poller"`                                                                              |
| 9   | Outcome            | `guest-queue-view.test.tsx`; `guest.integration.test.ts`                          | `seated` / `skipped` / `cancelled` today → outcome text and the join form; service returns the guest's latest final entry with `partiesAhead: null`                                                                                                                                                                                                                                               | Final entry shows its status without the join form; `guestStatus` returns `entry: null` for a final entry                                          |
| 10  | Cancel             | `guest.integration.test.ts`                                                       | Own `waiting` → `cancelled`; the guest behind goes from 2 to 1 parties ahead (`guestStatus`). Own `called` → `cancelled`; a waiting guest's count unchanged                                                                                                                                                                                                                                       | `cancelEntry is not a function`                                                                                                                    |
| 11  | Cancel final       | `guest.integration.test.ts`                                                       | `seated`, `skipped`, `cancelled`, and yesterday's `waiting` → `invalid_transition`; row unchanged                                                                                                                                                                                                                                                                                                 | **Expected first-run pass** (10's green runs `transition`). Mutation: skipping `transition` must fail                                              |
| 12  | Ownership          | `guest.integration.test.ts`                                                       | Guest B sends A's id → `not_found`, A's row unchanged; `"not-a-uuid"` → `not_found` (no `22P02`)                                                                                                                                                                                                                                                                                                  | Malformed id throws `22P02 invalid input syntax for type uuid`                                                                                     |
| 13  | Cancel race        | `guest.integration.test.ts`                                                       | (a) `Promise.all` cancel vs staff `compareAndSetStatus` `called → seated` → exactly one ok, other `conflict`, row is the winner's. (b) Forced overlap: staff `BEGIN` + update held, cancel starts, `waitForLockWaiters(1)`, commit → guest `conflict`. (c) Staff seats first, then cancel with `expectedStatus: "called"` → `conflict`                                                            | (c) returns `invalid_transition` (no token yet)                                                                                                    |
| 14  | Access             | `actions.test.ts`; `page.test.tsx`                                                | No session → `{ status: 401, body: { code: "unauthenticated" } }`, staff → 403, service never called (both actions). Page: `redirect("/sign-in")` / `redirect("/forbidden")`                                                                                                                                                                                                                      | Action reads `session.user.id` without a role check: staff gets `ok`, no session throws `TypeError`                                                |
| 15  | Labels             | `guest-queue-view.test.tsx`                                                       | Party-size `<input>` found by its label, hint and error linked with `aria-describedby`, `aria-invalid` on error; every button is a native `<button>` with a name; no `tabindex > 0`; each control takes focus                                                                                                                                                                                     | Missing `aria-describedby` / `aria-invalid` (if 7's green already has them, first-run pass: stop and report)                                       |

**Test data:** each integration test truncates `queue_entries, queue_counters, users`; guests are
inserted with plain SQL (no bcrypt); `insertEntry` sets explicit status and times and raises the
day's counter to at least that number. The day is a fixed `"2026-11-20"` with fixed `Date`s.

**Expected first-run passes (5, 6, 11):** handled as #9 did (plan review Q1 there): the skill
stops, the human replies "proceed per plan", a mutation check runs in the working tree only, and
the tests are committed without `[red]` as `test(queue-service): pin <behavior>, passes on first
run (#14)` with each mutant and its failing output in the body.

### Access, ownership, and CSRF

- Every action starts with `requireGuest(() => auth())`; on failure it returns
  `{ status, body: { code } }` and calls nothing else. The page uses `guardPage`.
- Guest identity is `session.user.id`; `entryId` only selects among that guest's own rows.
- CSRF: server actions' Origin/Host check (Next.js 16); sign-out stays a server action.
- Security DoD (security.md): 401/403 tests (14), another guest's entry (12), invalid input (2,
  12), no secrets; `security-reviewer` (#13) runs before the PR.

### Applying the chosen design (independent of the option)

- **Tokens in one place:** `globals.css` `@theme` with semantic names: `surface`, `ink`,
  `ink-muted`, `panel`, `on-panel`, `accent`, `on-accent`, `called`, `on-called`, `danger`,
  `focus`, and `--font-display` / `--font-body` from `src/app/fonts.ts` (`next/font/google`).
  Each option maps onto these names (A: panel = ticket pink; B: panel = pager teal; C: panel =
  basil). #15 uses the same names (for example a `called` row) with its own tablet layout.
- **One shell:** `PhoneShell` (header with brand and sign-out, one column ≤ 420 px, 20 px
  gutters) used by home, sign-in, register, `/queue`, and `/forbidden`.
- **Motion:** one class added when the status changes to `called`, with keyframes only inside
  `@media (prefers-reduced-motion: no-preference)`.
- **When:** after criterion 15, as `refactor(guest-ui): …` commits. Tests query roles, labels,
  and `copy.ts` strings, never classes or colours, so they stay green. Then the manual check from
  the issue's Delivery: 360 px width, WCAG AA (recorded ratios), keyboard-only pass, VoiceOver on
  the called change.

### TDD order and commits

1. `docs(explore): …` (done), `docs(plan): plan guest join, status, and cancel (#14)` (this).
2. Preconditions above; owner picks the design.
3. `test(queue-service): add test descriptions from issue (#14)`: fifteen `it.todo` (all
   criteria, one commit, as the skill requires).
4. **HW5 task 2 = criteria 1–6 (the join slice)**, built with `/tdd-issue 14`: red → green
   (→ refactor) per criterion, first-run handling for 5 and 6. The human stops the run after
   criterion 6's status line for review (the skill has no built-in "stop after k").
5. Criteria 7–15, same cycle. Scopes: `queue-service` (service), `guest-ui` (app).
6. `refactor(guest-ui): …` design commits; `/account` removal and redirects
   (`refactor(auth): send signed-in guests to /queue (#14)`).
7. `test(queue-service): gate coverage for time-zone (#14)`.
8. `docs(plan): record join and cancel in §2.3 (#14)` (plan.md v5), then
   `docs(plan): record TDD commits (#14)`.

Self-check before every commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test && npm run test:integration`.

### Risks

| Risk                                                                             | Mitigation                                                                                                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Race tests pass without real overlap                                             | Forced-overlap cases (4b, 13b) that wait until backends are blocked on a lock, with a timeout; `--repeats=9` on the race files |
| The 4-connection test pool deadlocks a forced-overlap test                       | Blocker connection from a second one-connection pool; `finally` rolls back and releases                                        |
| Cancel race returns `invalid_transition` when staff wins before the guest's read | `expectedStatus` token (decision above); case 13c                                                                              |
| A client token mistaken for trust                                                | It can only turn a would-be success into `conflict`; ownership and rules still come from the session and the domain            |
| Missing or invalid `RESTAURANT_TIME_ZONE` silently uses the server's zone        | Reader throws; no fallback; CI and `.env.example` already set it                                                               |
| `router.refresh()` every 5 s loads the whole day per poll                        | One indexed query of one restaurant-day (tens of rows); acceptable at this scope, noted for later                              |
| Live region not announced because it is created together with its text           | The region is rendered on every guest page from the first render; only its text changes                                        |
| Keyboard criterion without `@testing-library/user-event`                         | Native controls, focus checks, and a manual keyboard pass; adding the package needs the owner's approval (open question)       |
| Shared local database with other worktrees (#15)                                 | Run integration tests from one worktree at a time                                                                              |
| Stacked base moves (#18, #19 change in review)                                   | Merge the updated base into this branch before the descriptions commit; re-run the full suite                                  |
| Scope creep (ETA, notifications, staff actions)                                  | Not in #14; the staff side is #15                                                                                              |

### Open questions for the owner

1. **Time-zone reader under criterion 1:** the plan tests it inside the Join criterion ("today"
   is the restaurant's day, PRD §4.1). Alternative: add a 16th criterion to the issue, which is
   cleaner for `/tdd-issue` (one todo per behavior). Which one?
2. **`expectedStatus` token for cancel:** accept it, or accept that a staff update committed
   before the guest's read returns `invalid_transition` and narrow the race test?
3. **`/queue` and removing `/account`:** fine to change #2's redirect target?
4. **`@testing-library/user-event`** for real keyboard tests in criterion 15: add it (new
   dev dependency), or keep focus checks plus a manual pass?
5. **HW5 task 2 scope:** criteria 1–6 as proposed, or a smaller slice (1–3)?
