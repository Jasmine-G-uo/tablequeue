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

_Revised after plan review round 1 (reviewer B; see the end of this file). One question is still
open with the owner: whether issue #14 gains a **Today** criterion. The plan works either way;
parts that depend on it are marked **(a)** (the issue gains the criterion) and **(b)** (it does
not)._

### Before `/tdd-issue` (preconditions)

1. **Branch:** `feature/14-guest-queue` (done). Stacked on `feature/9-queue-schema`; after #9
   merges, merge `main` into it (workflow.md, stacked PRs).
2. **Lockfile:** restored with `npx npm@11.19.1 ci` (done, see Explore). Never run a bare
   `npm install` here.
3. **`.env.local`:** created by the coordinator after Explore; `test -f .env.local` passes. Claude
   never opens it.
4. **Test dependency (decided, Q4):** `npx npm@11.19.1 install -D -E @testing-library/user-event@14.6.8`,
   committed with the lockfile as `chore(deps): add @testing-library/user-event for keyboard tests (#14)`.
   14.6.8 (2026-10-13) is the newest release older than two weeks; five releases followed in the
   last three weeks, so nothing newer is taken.
5. **Design:** the owner picks an option from the design write-up (outside the repo). Nothing in
   the TDD cycles depends on the choice (see "Applying the chosen design").
6. **Issue text (a) only:** if the owner adds the Today criterion, re-read the issue so the
   descriptions commit has sixteen todos.
7. **`git status`** clean; `npm test` and `npm run test:integration` green before the
   descriptions commit.

### Decisions

| Topic                                        | Choice                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Join transaction                             | One `withTransaction`: domain `canJoin` on the guest's entries of the day (fast path) → counter upsert → `INSERT … RETURNING ${QUEUE_ENTRY_COLUMNS}` with `status 'waiting'`, `joined_at = status_changed_at = now`                                                                                                                                                         | Plan §2.3, AD-4; the counter row lock serializes joins of the same day, including the first one                                                                                                                      |
| `23505` on join                              | Caught **outside** `withTransaction` (inside it the transaction is aborted and any query gives `25P02`), only for `constraint === "queue_entries_one_active_per_guest"`. The guest's active entry is then loaded with the pool: found → `already_in_queue` with it; gone by then → `conflict`. Any other error rethrows                                                     | "never a server error" for a double join; a `queue_entries_number_key` violation would be a real bug and must not be hidden                                                                                          |
| Party size from a form                       | `partySizeFromForm(value)` in `src/app/(guest)/queue/party-size.ts`, a plain module (not the `"use server"` file, which may export only async functions): 1–2 ASCII digits → number, anything else passed unchanged; `validatePartySize` decides                                                                                                                            | PRD §4.1 rejects strings for JSON bodies; a form field is always text, so the conversion happens once at the boundary and the domain stays the single rule                                                           |
| Status read                                  | `guestStatus` loads the day with `loadQueue` and returns only the guest's own entry (active one, else their highest-numbered entry today) and `partiesAhead` from the domain                                                                                                                                                                                                | `partiesAhead` from the same list staff see (AD-1); no other guest's row leaves the server                                                                                                                           |
| Cancel lookup                                | `SELECT … WHERE id = $1 AND guest_id = $session`; a missing, foreign, or malformed id (not a UUID, checked before SQL) is `not_found`                                                                                                                                                                                                                                       | Ownership from the session (plan §2.3); a malformed id must not reach PostgreSQL as `22P02` (500)                                                                                                                    |
| Cancel token (Q2, accepted)                  | The cancel form posts `expectedStatus`, the status the guest was shown. A value that is not one of the five statuses is treated as absent. If present and `≠ row.status` → `conflict`; otherwise domain `transition`, then `compareAndSetStatus` with `from = row.status`                                                                                                   | `conflict` in every interleaving of the cancel race (table below), matching PRD §4.2's "expected current status". An optimistic-concurrency token, never an authorization input                                      |
| `invalid_transition` vs `conflict` on cancel | `invalid_transition` only when `expectedStatus` is absent or equal to the row's current status; any other mismatch is `conflict`. From the UI (which only ever sends `waiting` or `called`), an entry that became final is `conflict`                                                                                                                                       | Settles reviewer B's finding 5; recorded in `docs/plan.md` §2.3                                                                                                                                                      |
| Transport                                    | Server actions (`joinAction`, `cancelAction`) with `useActionState`; no new route handlers                                                                                                                                                                                                                                                                                  | Built-in Origin check covers CSRF (PRD §6.1); matches #2's actions                                                                                                                                                   |
| Action result                                | `undefined` on success, else `toHttpError(error)` (`{ status, body }`). **`refresh()` runs after every service call, success or error** (not on 401/403, where no service ran)                                                                                                                                                                                              | A refused join (`already_in_queue`) or cancel (`conflict`, `invalid_transition`, `not_found`) must re-render the page with the guest's current entry ("is shown their existing entry", "Here's where it stands now") |
| Session expired (401)                        | The view shows the shared "You've been signed out. Sign in again to see your place." message with a link to `/sign-in`                                                                                                                                                                                                                                                      | Reviewer B N7; an 8 h session can expire while a guest waits                                                                                                                                                         |
| Polling                                      | Client `StatusPoller` calls `router.refresh()` every `STATUS_POLL_MS = 5000` and clears the timer on unmount                                                                                                                                                                                                                                                                | ≤ 10 s with margin; `router.refresh()` keeps client state, so the announcer can compare old and new status                                                                                                           |
| Announcement                                 | `StatusAnnouncer` (`src/components/status-announcer.tsx`, client) renders one `role="status"` (`aria-live="polite"`, `aria-atomic`) region and writes the called message only when its `status` prop changes to `called`. `GuestQueueView` renders it **once, at a fixed position outside every state branch**, so it never remounts between join form, waiting, and called | A region that remounts loses the previous status and announces nothing; in `src/components/` because #15's Labels criterion needs announcements too                                                                  |
| Route (Q3, accepted)                         | Guest page at `/queue`; sign-in and register `redirectTo: "/queue"`, pinned by a test in `(auth)/actions.test.ts`; `/account` removed, its sign-out button moves to the shared header                                                                                                                                                                                       | `/account` was #2's placeholder for this page. Staff who sign in also land on `/queue` and get `/forbidden`, as with `/account` today; **#15 must route staff by role** (noted for #15)                              |
| Strings                                      | All guest-facing copy in `src/app/(guest)/queue/copy.ts`; tests import it                                                                                                                                                                                                                                                                                                   | Tests stay the same whichever design (and wording) wins                                                                                                                                                              |

### Restaurant time zone (depends on the owner's answer)

The shared reader lives in `src/lib/queue-service/time-zone.ts` either way, and #15 imports it
instead of writing its own (#9 assigned it to "whichever of #14/#15 starts first"). Validity is
the simple rule reviewer B proposed: a value is a time zone if it is non-empty and
`new Intl.DateTimeFormat("en-US", { timeZone: value })` does not throw. No alias, offset, or
canonical-list rules: they are behaviour no criterion asks for, and on Node 24.11 / ICU 77.1 the
canonical list (`Intl.supportedValuesOf`) even rejects `Asia/Kolkata` and `Europe/Kyiv`.

**(a) The issue gains a Today criterion**, placed before Join so issue order is build order.
Proposed text (one line, for the owner to paste):

```markdown
- [ ] **Today:** The service day is the date in the time zone named by `RESTAURANT_TIME_ZONE`; reading the setting fails with an error that names the variable when it is missing, empty, or not a valid time zone.
```

- `restaurantTimeZone()` reads `process.env.RESTAURANT_TIME_ZONE` on every call (cheap; no
  memo, so tests can use `vi.stubEnv`) and throws `Error("RESTAURANT_TIME_ZONE …")` when it is
  missing, empty, or rejected by `Intl.DateTimeFormat`.
- Tests in `time-zone.test.ts` (unit): `America/Los_Angeles`, `Asia/Kolkata`, and `UTC` are
  returned unchanged; unset, `""`, and `Mars/Olympus` throw with a message containing
  `RESTAURANT_TIME_ZONE`; `serviceDayFor(now, restaurantTimeZone())` with `Asia/Tokyo` and
  `2026-11-20T16:00:00Z` gives `"2026-11-21"` (the machine's zone cannot satisfy it).
- Expected red: `Failed to resolve import "./time-zone"` and TS2307.
- New coverage line `"src/lib/queue-service/time-zone.ts"` at 90%.

**(b) No new criterion.** The reader carries only what criterion 1 needs:

- `restaurantTimeZone()` returns `process.env.RESTAURANT_TIME_ZONE` and throws when it is unset,
  exactly like `getPool()` does for `DATABASE_URL` (infrastructure throws; the throw is the
  type narrowing from `string | undefined`, not a tested rule). An invalid name surfaces as
  `serviceDayFor`'s own `RangeError`. No validation, no `time-zone.test.ts`, no coverage line.
- It is exercised only through criterion 1's action test: with `vi.stubEnv("RESTAURANT_TIME_ZONE",
"Asia/Tokyo")` and `now = 2026-11-20T16:00:00Z`, `joinQueue` receives `serviceDay:
"2026-11-21"`.

Either way, actions and the page call `restaurantTimeZone()` before anything else that depends on
"today", so a missing setting stops the request instead of silently using the server's zone.

### Files

| File                                                                                  | New/changed | What                                                                                   |
| ------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------- |
| `src/lib/queue-service/time-zone.ts` (+ `.test.ts` in (a) only)                       | new         | `restaurantTimeZone()`                                                                 |
| `src/lib/queue-service/guest.ts`                                                      | new         | `joinQueue`, `guestStatus`, `cancelEntry`; `"server-only"`                             |
| `src/lib/queue-service/guest.integration.test.ts`                                     | new         | Service-level tests for criteria 1–7, 9–13, real PostgreSQL, race tests                |
| `src/app/(guest)/queue/actions.ts` + `.test.ts`                                       | new         | `joinAction`, `cancelAction` (`"use server"`, async exports only; mocked auth/service) |
| `src/app/(guest)/queue/party-size.ts` + `.test.ts`                                    | new         | `partySizeFromForm` (plain module)                                                     |
| `src/app/(guest)/queue/page.tsx` + `page.test.tsx`                                    | new         | Guard, `guestStatus`, view, poller (thin; inner async component tested with mocks)     |
| `src/app/(guest)/queue/guest-queue-view.tsx` + `.test.tsx`                            | new         | Join form, status, outcome, cancel form, the one announcer (jsdom + user-event)        |
| `src/app/(guest)/queue/status-poller.tsx` + `.test.tsx`                               | new         | Polling (jsdom, fake timers)                                                           |
| `src/components/status-announcer.tsx` + `.test.tsx`                                   | new         | Live region, shared with #15                                                           |
| `src/app/(guest)/queue/copy.ts`                                                       | new         | Guest-facing strings                                                                   |
| `src/app/(guest)/account/page.tsx`                                                    | removed     | Replaced by `/queue`                                                                   |
| `src/app/(auth)/actions.ts` + `actions.test.ts`                                       | changed     | `redirectTo: "/queue"`, pinned by a test                                               |
| `src/app/globals.css`, `src/app/fonts.ts`, `src/app/layout.tsx`                       | changed/new | Tokens per surface, fonts, title, dark block removed (after the design choice)         |
| `src/components/phone-shell.tsx`, `(auth)/layout.tsx`, `(guest)/layout.tsx`           | new         | Shared phone-first header and column                                                   |
| `src/app/page.tsx`, `(auth)/*/page.tsx`, `credentials-form.tsx`, `forbidden/page.tsx` | changed     | Use the shell and tokens (no behavior change)                                          |
| `test/db.ts`                                                                          | changed     | `insertGuest`, `insertEntry` (also raises the counter), `waitForLockWaiters`           |
| `package.json`, `package-lock.json`                                                   | changed     | `@testing-library/user-event` 14.6.8 (dev, exact)                                      |
| `vitest.config.mts`                                                                   | changed     | (a) only: threshold line for `time-zone.ts`                                            |
| `docs/plan.md`                                                                        | changed     | §2.3 join/cancel record (incl. the token rule); new §2.5 design tokens; v5             |

### Interfaces (queue-service)

```ts
// time-zone.ts
restaurantTimeZone(): string; // (a) validated, throws naming the variable; (b) throws only when unset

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
  first; the second's insert hits the partial unique index, the transaction rolls back (its counter
  increment too), and the catch outside the transaction returns `already_in_queue` with the
  winner's entry.
- Different guests at once: each gets the next counter value; the unique number constraint is the
  backstop.
- "Join again" (criterion 6): the test inserts a `skipped` entry with `insertEntry`, which also
  sets `queue_counters.last_number` to that number (#9's risk note), then joins and expects
  `number + 1`.

### Cancel (criteria 10–13)

Final shape (built up over criteria 10–13, see the test table for which step adds what):

1. `entryId` not a UUID string → `not_found`. Row by `id` and `guest_id = session` → none →
   `not_found`.
2. `expectedStatus` that is a valid status and `≠ row.status` → `conflict`.
3. Domain `transition(row, "cancelled", { role: "guest", userId }, now, serviceDay)` → `forbidden`
   / `not_found` / `invalid_transition` (final or leftover entry).
4. `compareAndSetStatus(db, { id, from: row.status, to: "cancelled", now })` → zero rows →
   `conflict`.

Interleavings of the cancel race (entry `called`, guest sends `expectedStatus: "called"`, staff
runs `compareAndSetStatus` `called → seated`):

| Order                                              | Guest               | Staff      |
| -------------------------------------------------- | ------------------- | ---------- |
| Staff commits before the guest's read              | `conflict` (step 2) | ok         |
| Guest reads `called`, staff commits, guest updates | `conflict` (step 4) | ok         |
| Guest's update waits on staff's uncommitted update | `conflict` (step 4) | ok         |
| Guest commits first                                | ok                  | `conflict` |

### Acceptance criteria → tests

Each criterion's text becomes one `it.todo` (verbatim, per `/tdd-issue`) in the **first** file
listed. When a criterion needs tests in another file, that file uses the same criterion text as a
`describe` title, as #9 did when criteria became "the title of a test … or a `describe` block"
(`9-queue-schema.md`, TDD commits). Red reasons are expected; each red commit quotes what Vitest
and `tsc` actually printed. Row **T** exists only in variant (a).

| #   | Criterion          | Test file(s) (project)                                                                                      | Test idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Expected red                                                                                                                                                                       |
| --- | ------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T   | Today (a only)     | `time-zone.test.ts` (unit)                                                                                  | See "Restaurant time zone (a)"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `Failed to resolve import "./time-zone"`, TS2307                                                                                                                                   |
| 1   | Join               | `guest.integration.test.ts`; `actions.test.ts`                                                              | First join of the day → `waiting`, number 1, `serviceDay`, `joinedAt = statusChangedAt = now`; a second guest gets 2; counter `last_number = 2`. Action: the session's user id reaches `joinQueue`, and `serviceDay` is today in `RESTAURANT_TIME_ZONE` (Tokyo case above); `refresh` runs on ok                                                                                                                                                                                                                                                              | `Failed to resolve import "./guest"` / `"./actions"`, TS2307 (in (b) also `"./time-zone"`)                                                                                         |
| 2   | Invalid party size | `guest.integration.test.ts`; `party-size.test.ts`                                                           | `"3"`, `3.5`, `null`, `undefined`, `0`, `21` → `invalid_party_size`; no entry and no counter row. Form: `"3"` → 3, `"20"` → 20; `" 3"`, `"3.0"`, `"3e1"`, `"100"`, `""`, a `File` → passed unchanged (rejected by the domain)                                                                                                                                                                                                                                                                                                                                 | `"3"` accepted as 3 by PostgreSQL (`ok: true`), `21` throws `23514`; `Failed to resolve import "./party-size"`                                                                     |
| 3   | Already in queue   | `guest.integration.test.ts`; `actions.test.ts`                                                              | Guest with a `waiting` (and, separately, `called`) entry joins → `already_in_queue` with that entry (`toEqual`), row count unchanged; yesterday's `waiting` entry does not block (control). Action: `already_in_queue` → `{ status: 409, body: { code, entry } }` **and `refresh` was called**                                                                                                                                                                                                                                                                | Second insert throws `23505 … queue_entries_one_active_per_guest`; the action does not refresh on an error result                                                                  |
| 4   | Double join        | `guest.integration.test.ts`                                                                                 | (a) `Promise.all` of two joins, same guest → one ok, one `already_in_queue` with the winner's entry, one row, `last_number = 1`. (b) Forced overlap: a blocker connection from a second one-connection pool seeds and holds the day's counter row (`BEGIN; SELECT … FOR UPDATE`), both joins start, `waitForLockWaiters(2)`, blocker commits                                                                                                                                                                                                                  | (b) throws `23505` (both passed the fast path; no mapping yet)                                                                                                                     |
| 5   | Different numbers  | `guest.integration.test.ts`                                                                                 | Eight guests, a fresh day (no counter row), `Promise.all` → numbers exactly 1–8                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | **Expected first-run pass** (counter upsert since 1). Mutant: `max(number) + 1` instead of the upsert must fail (`--repeats=9`)                                                    |
| 6   | Join again         | `guest.integration.test.ts`                                                                                 | `skipped` entry number 4 inserted directly (counter seeded to 4) → join → `waiting`, number 5                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Expected first-run pass**. Mutant: a fast path that blocks any entry of the day must fail                                                                                        |
| 7   | Status page        | `guest-queue-view.test.tsx` (jsdom); `guest.integration.test.ts`; `page.test.tsx`; `(auth)/actions.test.ts` | View: `entry: null` → join form; `waiting` → number, party size, status, parties ahead (0 → "You're next."); `called` → no parties-ahead line. Service: own entry and `partiesAhead` with mixed statuses, others' entries not returned, yesterday ignored. Page: renders the view for the session guest. Sign-in and register `redirectTo: "/queue"`                                                                                                                                                                                                          | `Failed to resolve import "./guest-queue-view"`; `guestStatus is not a function`; `redirectTo` is `"/account"`                                                                     |
| 8   | Called             | `status-announcer.test.tsx`; `guest-queue-view.test.tsx`; `status-poller.test.tsx` (jsdom)                  | Announcer: rerender `waiting → called` → `role="status"` text is the called message; empty on first render and on `waiting → waiting`. **View:** rerender `GuestQueueView` from a waiting status to a called status → the one `role="status"` region (same DOM node, checked by identity) holds the called message. Poller: fake timers, `refresh` called within 10 000 ms, `STATUS_POLL_MS ≤ 10 000`, no calls after unmount                                                                                                                                 | `Failed to resolve import "@/components/status-announcer"` / `"./status-poller"`; the view has no `role="status"` region yet                                                       |
| 9   | Outcome            | `guest-queue-view.test.tsx`; `guest.integration.test.ts`                                                    | `seated` / `skipped` / `cancelled` today → outcome text and the join form; service returns the guest's latest final entry with `partiesAhead: null`                                                                                                                                                                                                                                                                                                                                                                                                           | A final entry shows its status without the join form; `guestStatus` returns `entry: null` for a final entry                                                                        |
| 10  | Cancel             | `guest.integration.test.ts`; `actions.test.ts`; `guest-queue-view.test.tsx`                                 | Service: own `waiting` → `cancelled`, the guest behind goes from 2 to 1 parties ahead; own `called` → `cancelled`, a waiting guest's count unchanged. Action: FormData `entryId` and `expectedStatus` reach `cancelEntry` with the session's id; `refresh` runs on ok. View: waiting and called render the "Leave the waitlist" form with the entry's id and status in hidden fields                                                                                                                                                                          | `cancelEntry is not a function`; `cancelAction` not exported; no Leave form in the view                                                                                            |
| 11  | Cancel final       | `guest.integration.test.ts`                                                                                 | **No token sent.** `seated`, `skipped`, `cancelled`, and yesterday's `waiting` → `invalid_transition`; row unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                          | 10's minimal green is lookup + `compareAndSetStatus(from: row.status)` without `transition`, so `seated → cancelled` and yesterday's `waiting → cancelled` **succeed**: a real red |
| 12  | Ownership          | `guest.integration.test.ts`                                                                                 | Guest B sends A's id → `not_found`, A's row unchanged; `"not-a-uuid"` → `not_found` (no `22P02`)                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Malformed id throws `22P02` (the foreign-id case already returns `not_found` through 11's `transition`; it stays as a regression test)                                             |
| 13  | Cancel race        | `guest.integration.test.ts`; `actions.test.ts`                                                              | (a) `Promise.all` cancel (`expectedStatus: "called"`) vs staff `compareAndSetStatus` `called → seated` → exactly one ok, other `conflict`, row is the winner's. (b) Forced overlap: staff `BEGIN` + update held, cancel starts, `waitForLockWaiters(1)`, commit → guest `conflict`. (c) Staff seats first, then cancel with `expectedStatus: "called"` → `conflict`. (d) Token equal to the final status (`"seated"`) → `invalid_transition`; tokens `"bogus"`, `null`, `42` are treated as absent (never 500). Action: `conflict` → 409 and `refresh` called | (c) returns `invalid_transition` (no token handling yet)                                                                                                                           |
| 14  | Access             | `actions.test.ts`; `page.test.tsx`; `guest-queue-view.test.tsx`                                             | Both actions: no session → `{ status: 401, body: { code: "unauthenticated" } }`, staff → 403, service and `refresh` never called. Page: `redirect("/sign-in")` / `redirect("/forbidden")`. View: a 401 result shows the signed-out message with a link to `/sign-in`                                                                                                                                                                                                                                                                                          | Actions read `session.user.id` without a role check: staff gets `ok`, no session throws `TypeError`                                                                                |
| 15  | Labels             | `guest-queue-view.test.tsx` (user-event)                                                                    | Party-size input found by its label, hint and error linked with `aria-describedby`, `aria-invalid` on error; Tab reaches the input, typing and Enter submit the join form (action called); Tab reaches "Leave the waitlist" and Enter and Space submit it; no `tabindex > 0`                                                                                                                                                                                                                                                                                  | **Expected first-run pass** (7's `getByLabelText` already forces the label). Mutants: drop `htmlFor`; drop `aria-describedby`; a `<div onClick>` instead of the Leave `<button>`   |

**Test data:** each integration test truncates `queue_entries, queue_counters, users`; guests are
inserted with plain SQL (no bcrypt); `insertEntry` sets explicit status and times and raises the
day's counter to at least that number. The day is a fixed `"2026-11-20"` with fixed `Date`s.

**`waitForLockWaiters(pool, count, { timeoutMs })`** polls `pg_stat_activity` for rows with
`datname = current_database()`, `wait_event_type = 'Lock'`, and `pid` in the pids of the test's
own connections (read with `pg_backend_pid()` before the race), and throws after the timeout. The
local database is shared with #15's worktree, so it must not count anyone else's backends.

**Expected first-run passes (5, 6, 15):** handled as #9 did: the skill stops, the human replies
"proceed per plan", the listed mutants run in the working tree only, and the tests are committed
without `[red]` as `test(<scope>): pin <behavior>, passes on first run (#14)` with each mutant and
its failing output in the body. Criterion 11 is no longer one: 10's green stays minimal.

### Access, ownership, and CSRF

- Every action starts with `requireGuest(() => auth())`; on failure it returns
  `{ status, body: { code } }` and calls nothing else. The page uses `guardPage`.
- Guest identity is `session.user.id`; `entryId` only selects among that guest's own rows. Built
  up in steps: 10's green looks up by id only (between 10's and 11's commits, local only, a guest
  could cancel another's entry); 11's green adds the domain `transition`, whose ownership check
  returns `not_found`; 12's green adds the UUID check; a `refactor(queue-service)` right after 12
  scopes the `SELECT` by `guest_id = $session` (plan §2.3, defence in depth, same results).
- CSRF: server actions' Origin/Host check (Next.js 16); sign-out stays a server action.
- Security DoD (security.md): 401/403 tests (14), another guest's entry (12), invalid input (2,
  12, 13d), no secrets; `security-reviewer` (#13) runs before the PR.

### Applying the chosen design (independent of the option)

- **Tokens in one place, per surface:** `globals.css` `@theme` with semantic names `surface`,
  `ink`, `ink-muted`, `accent`, `on-accent`, `focus`, `error`, and `--font-display` /
  `--font-body` from `src/app/fonts.ts` (`next/font/google`). `ink`, `focus`, and `error` are
  **redefined per surface** with a `data-surface` attribute (`page`, `panel`, `called`), because
  one focus colour cannot serve every surface (option C's basil ring on basil is 1:1). Each option
  maps onto these names; the names go into `docs/plan.md` as a new §2.5 so #15 uses the same ones.
- **Light mode only:** the `prefers-color-scheme: dark` block in `globals.css` is removed.
- **One shell:** `PhoneShell` (header with brand and sign-out, one column ≤ 420 px, 20 px
  gutters) used by home, sign-in, register, `/queue`, and `/forbidden`.
- **Motion:** one class added when the status changes to `called`, with keyframes only inside
  `@media (prefers-reduced-motion: no-preference)`.
- **When:** after criterion 15, as `refactor(guest-ui): …` commits. Tests query roles, labels,
  and `copy.ts` strings, never classes or colours, so they stay green. Then the manual check from
  the issue's Delivery: 360 px width, WCAG AA (recorded ratios, including focus per surface),
  keyboard-only pass, VoiceOver on the called change.

### TDD order and commits

1. `docs(explore)` (`ac504c7`), `docs(plan)` (`30d84af`), this revision
   `docs(plan): address plan review round 1 (#14)`.
2. Preconditions above, including `chore(deps): add @testing-library/user-event for keyboard
tests (#14)`; the owner picks the design.
3. `test(queue-service): add test descriptions from issue (#14)`: one `it.todo` per criterion
   (fifteen, or sixteen in (a)), one commit.
4. **HW5 task 2 (decided, Q5):** criteria 1–6, or **Today + 1–6** in (a), built with
   `/tdd-issue 14`, red → green (→ refactor) per criterion, first-run handling for 5 and 6. The
   run is told explicitly to **stop after criterion 6's commit** (the skill has no built-in "stop
   after k").
5. Criteria 7–15, same cycle. Scopes: `queue-service` (service), `guest-ui` (app), `auth` for the
   redirect test in 7. The `/queue` redirect lands as `feat(guest-ui)` inside 7's green (Q3).
6. `refactor(guest-ui): …` design commits.
7. (a) only: `test(queue-service): gate coverage for time-zone (#14)`.
8. `docs(plan): record join, cancel, and design tokens (#14)` (plan.md §2.3, §2.5, v5), then
   `docs(plan): record TDD commits (#14)`.

Self-check before every commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test && npm run test:integration`.

### For #15 (to pass on)

- Import `restaurantTimeZone()` from `@/lib/queue-service/time-zone`; do not write a second
  reader.
- Use `StatusAnnouncer` from `@/components/status-announcer` and the §2.5 token names.
- After #14, every signed-in user lands on `/queue`; staff need a role-based landing (for example
  sign-in redirecting staff to the staff page).

### Risks

| Risk                                                                             | Mitigation                                                                                                                           |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Race tests pass without real overlap                                             | Forced-overlap cases (4b, 13b) that wait until the test's own backends are blocked on a lock, with a timeout; `--repeats=9`          |
| The 4-connection test pool deadlocks a forced-overlap test                       | Blocker connection from a second one-connection pool; `finally` rolls back and releases                                              |
| Cancel race returns `invalid_transition` when staff wins before the guest's read | `expectedStatus` token; case 13c                                                                                                     |
| A client token mistaken for trust                                                | It can only turn a would-be success into `conflict`; ownership and rules come from the session and the domain; bogus values = absent |
| A `"use server"` file exporting a sync helper breaks the build, unseen by Vitest | Helpers live in plain modules (`party-size.ts`); `npm run build` before the PR                                                       |
| Announcer remounts and stays silent                                              | One region at a fixed position in the view; criterion 8's view test checks the same node                                             |
| Missing `RESTAURANT_TIME_ZONE` silently uses the server's zone                   | The reader throws (both variants); CI and `.env.example` already set it                                                              |
| `router.refresh()` every 5 s loads the whole day per poll                        | One indexed query of one restaurant-day (tens of rows); acceptable at this scope                                                     |
| Supply chain: a brand-new user-event release                                     | Exact pin to 14.6.8 (older than two weeks), installed with npm 11.19.1, lockfile in the same commit                                  |
| Shared local database with #15's worktree                                        | Lock-wait helper filters by database and pid; run integration tests from one worktree at a time                                      |
| Stacked base moves (#18, #19 change in review)                                   | Merge the updated base before the descriptions commit; re-run the full suite                                                         |
| Scope creep (ETA, notifications, staff actions)                                  | Not in #14; the staff side is #15                                                                                                    |

### Open question for the owner

**Q1:** add the Today criterion (text above) to issue #14, before Join? Reviewer B recommends it;
the plan works either way. Q2–Q5 were decided after review round 1 (marked above).

## Plan review (round 1)

Reviewer B: design options and plan both CHANGES_REQUESTED. Every item and how it was handled:

| Item                                                                                            | Change                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `partySizeFromForm` exported from a `"use server"` file                                      | Moved to `party-size.ts` (plain module) with its own test                                                                                                           |
| 2. Canonical-list IANA check rejects `Asia/Kolkata`, `Europe/Kyiv`; extra rules                 | Simple `Intl.DateTimeFormat` check, alias/offset/`EST` cases dropped; validation only in variant (a), none in (b)                                                   |
| 3. `cancelAction` and the cancel form untested until criterion 14                               | Action and view tests added to criterion 10; 14 adds only the guard and the 401 view                                                                                |
| 4. Error results never refresh                                                                  | `refresh()` after every service call; asserted in 3 and 13                                                                                                          |
| 5. Criterion 11 vs the token; self-inflicted first-run pass                                     | 11 sends no token; rule "invalid_transition only when the token is absent or equal" recorded; 10's green stays minimal so 11 is a real red; token edge cases in 13d |
| 6. Announcer remount not caught                                                                 | One region outside the state branches; view rerender test in 8                                                                                                      |
| N1. "see the skill notes" (no such notes)                                                       | Cites #9's precedent instead                                                                                                                                        |
| N2. Route change as `refactor`; untested redirect target; staff landing                         | `feat(guest-ui)` inside 7, `redirectTo` pinned in `(auth)/actions.test.ts`; staff landing noted for #15                                                             |
| N3. Criterion 15 is a likely first-run pass                                                     | Listed, with three mutants                                                                                                                                          |
| N4. One `focus` token cannot serve option C; token names for #15; announcer location; dark mode | `ink`/`focus`/`error` per surface, new plan.md §2.5, `StatusAnnouncer` in `src/components/`, dark block removed                                                     |
| N5. `23505` catch inside the transaction would hit `25P02`; winner no longer active             | Catch outside `withTransaction`; `conflict` if the reloaded entry is gone                                                                                           |
| N6. Lock-wait helper counts other worktrees' backends                                           | Filters by `current_database()`, `wait_event_type = 'Lock'`, and the test's pids                                                                                    |
| N7. View on a 401                                                                               | Signed-out message with a sign-in link; tested in 14                                                                                                                |
| N8. Tell #15 about the shared reader                                                            | "For #15" section; also in the report to the coordinator                                                                                                            |
| Q1–Q5                                                                                           | Q2 token accepted (with 5), Q3 `/queue` accepted (with N2), Q4 user-event 14.6.8 exact, Q5 Task 2 = 1–6 (+ Today in (a)); Q1 open with the owner                    |
