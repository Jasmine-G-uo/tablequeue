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

_Revised after plan review rounds 1 and 2 (reviewer B; see the end of this file). Criterion
numbers follow issue #14's order: 1 Today, 2 Join, 3 Invalid party size, 4 Already in queue,
5 Double join, 6 Different numbers, 7 Join again, 8 Status page, 9 Called, 10 Outcome, 11 Cancel,
12 Cancel a final entry, 13 Ownership, 14 Cancel race, 15 Access, 16 Labels._

### Before `/tdd-issue` (preconditions)

1. **Branch:** `feature/14-guest-queue` (done). Stacked on `feature/9-queue-schema`; after #9
   merges, merge `main` into it (workflow.md, stacked PRs).
2. **Lockfile:** restored with `npx npm@11.19.1 ci` (done, see Explore). Never run a bare
   `npm install` here.
3. **`.env.local`:** created by the coordinator after Explore; `test -f .env.local` passes. Claude
   never opens it.
4. **Test dependency (decided, Q4):**
   `npx npm@11.19.1 install -D -E @testing-library/user-event@14.6.8`, committed with the lockfile
   as `chore(deps): add @testing-library/user-event for keyboard tests (#14)`. 14.6.8
   (2026-10-13) is the last release before a burst of five patch releases (14.6.9–14.6.13,
   2026-11-10 to 2026-11-18); pinning before the burst avoids taking a fast-moving line.
5. **Design:** the owner picks an option from the design write-up (outside the repo). Nothing in
   the TDD cycles depends on the choice (see "Applying the chosen design").
6. **Issue text:** the issue has sixteen criteria, with Today first (Q1 decided).
7. **`git status`** clean; `npm test` and `npm run test:integration` green before the
   descriptions commit.

### Decisions

| Topic                                        | Choice                                                                                                                                                                                                                                                                                                                              | Why                                                                                                                                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Join transaction                             | One `withTransaction`: domain `canJoin` on the guest's entries of the day (fast path) → counter upsert → `INSERT … RETURNING ${QUEUE_ENTRY_COLUMNS}` with `status 'waiting'`, `joined_at = status_changed_at = now`                                                                                                                 | Plan §2.3, AD-4; the counter row lock serializes joins of the same day, including the first one                                                                                 |
| `23505` on join                              | Caught **outside** `withTransaction` (inside it the transaction is aborted and any query gives `25P02`), only for `constraint === "queue_entries_one_active_per_guest"`. The guest's active entry is then loaded with the pool: found → `already_in_queue` with it; gone by then → `conflict`. Any other error rethrows             | "never a server error" for a double join; a `queue_entries_number_key` violation would be a real bug and must not be hidden                                                     |
| Party size from a form                       | `partySizeFromForm(value)` in `src/app/(guest)/queue/party-size.ts`, a plain module (not the `"use server"` file, which may export only async functions): 1–2 ASCII digits → number, anything else passed unchanged; `validatePartySize` decides. `joinAction` passes `partySizeFromForm(formData.get("partySize"))` to `joinQueue` | PRD §4.1 rejects strings for JSON bodies; a form field is always text, so the conversion happens once at the boundary and the domain stays the single rule                      |
| Keeping the typed value                      | React 19 resets an uncontrolled form after its action finishes. On `invalid_party_size` the join action's result also carries `values: { partySize: <submitted text> }`, and the input uses it as `defaultValue`, so the guest sees what they typed next to the error                                                               | UX only (no criterion), but cheap; asserted in criteria 3 (action) and 16 (view)                                                                                                |
| Status read                                  | `guestStatus` loads the day with `loadQueue` and returns only the guest's own entry (active one, else their highest-numbered entry today) and `partiesAhead` from the domain                                                                                                                                                        | `partiesAhead` from the same list staff see (AD-1); no other guest's row leaves the server                                                                                      |
| Cancel lookup                                | `SELECT … WHERE id = $1 AND guest_id = $session`; a missing, foreign, or malformed id (not a UUID, checked before SQL) is `not_found`                                                                                                                                                                                               | Ownership from the session (plan §2.3); a malformed id must not reach PostgreSQL as `22P02` (500)                                                                               |
| Cancel token (Q2)                            | The cancel form posts `expectedStatus`, the status the guest was shown. A value that is not one of the five statuses is treated as absent. If present and `≠ row.status` → `conflict`; otherwise domain `transition`, then `compareAndSetStatus` with `from = row.status`                                                           | `conflict` in every interleaving of the cancel race (table below), matching PRD §4.2's "expected current status". An optimistic-concurrency token, never an authorization input |
| `invalid_transition` vs `conflict` on cancel | `invalid_transition` only when `expectedStatus` is absent or equal to the row's current status; any other mismatch is `conflict`. From the UI (which only sends `waiting` or `called`), an entry that became final is `conflict`                                                                                                    | Recorded in `docs/plan.md` §2.3                                                                                                                                                 |
| Transport                                    | Server actions (`joinAction`, `cancelAction`) with `useActionState`; no new route handlers                                                                                                                                                                                                                                          | Built-in Origin check covers CSRF (PRD §6.1); matches #2's actions                                                                                                              |
| Action result                                | `undefined` on success, else `toHttpError(error)` (`{ status, body }`, plus `values` for an invalid party size). **`refresh()` runs after every service call, success or error** (not on 401/403, where no service ran)                                                                                                             | A refused join (`already_in_queue`) or cancel (`conflict`, `invalid_transition`, `not_found`) must re-render the page with the guest's current entry                            |
| Session expired (401)                        | The view shows the shared "You've been signed out. Sign in again to see your place." message with a link to `/sign-in`                                                                                                                                                                                                              | An 8 h session can expire while a guest waits                                                                                                                                   |
| Polling                                      | Client `StatusPoller` calls `router.refresh()` every `STATUS_POLL_MS = 5000` and clears the timer on unmount                                                                                                                                                                                                                        | ≤ 10 s with margin; `router.refresh()` keeps client state, so the announcer can compare old and new status                                                                      |
| Announcement                                 | `StatusAnnouncer` (`src/components/status-announcer.tsx`, client) renders one `role="status"` (`aria-live="polite"`, `aria-atomic`) region and writes the called message only when its `status` prop changes to `called`. `GuestQueueView` renders it **once, at a fixed position outside every state branch**                      | A region that remounts loses the previous status and announces nothing; in `src/components/` because #15's Labels criterion needs announcements too                             |
| Route (Q3)                                   | Guest page at `/queue`; sign-in and register `redirectTo: "/queue"`, pinned by a test in `(auth)/actions.test.ts`; `/account` removed, its sign-out button moves to the shared header. Done under **Access (15)** (see the test table)                                                                                              | `/account` was #2's placeholder for this page. Staff who sign in also land on `/queue` and get `/forbidden`; **#15 must route staff by role** (noted for #15)                   |
| Strings                                      | All guest-facing copy in `src/app/(guest)/queue/copy.ts`; tests import it                                                                                                                                                                                                                                                           | Tests stay the same whichever design (and wording) wins                                                                                                                         |

### Restaurant time zone (criterion 1, Today)

Q1 decided: the owner added the Today criterion to issue #14, before Join:

```markdown
- [ ] **Today:** The service day is the date in the time zone named by `RESTAURANT_TIME_ZONE`; reading the setting fails with an error that names the variable when it is missing, empty, or not a valid time zone.
```

- `src/lib/queue-service/time-zone.ts` exports `restaurantTimeZone()`. It reads
  `process.env.RESTAURANT_TIME_ZONE` on every call (cheap; no memo, so tests can use
  `vi.stubEnv`) and throws an `Error` whose message names `RESTAURANT_TIME_ZONE` when the value is
  missing, empty, or rejected by `new Intl.DateTimeFormat("en-US", { timeZone: value })`. No
  alias, offset, or canonical-list rules: no criterion asks for them, and on Node 24.11 / ICU 77.1
  the canonical list (`Intl.supportedValuesOf`) even rejects `Asia/Kolkata` and `Europe/Kyiv`.
- The service day is `serviceDayFor(now, restaurantTimeZone())` (#9). Actions and the page call
  `restaurantTimeZone()` before anything else that depends on "today", so a missing setting stops
  the request instead of silently using the server's zone. This includes `auth()`: `joinAction`
  reads the zone first, so with a broken setting even a signed-out request gets a 500, not a 401.
  That is deliberate (a misconfigured deployment should fail loudly on every request, not only for
  signed-in guests); criterion 15's action tests therefore stub `RESTAURANT_TIME_ZONE`, as the
  criterion 2–4 tests already do. **Reversed in the review follow-ups** (below): the guard runs
  first, so the denial follows PRD §6.2 whatever the configuration; the zone is still read before
  any query.
- #15 imports this reader instead of writing its own (#9 assigned it to "whichever of #14/#15
  starts first").
- Coverage: a new threshold line `"src/lib/queue-service/time-zone.ts"` at 90%.

### Files

| File                                                                                  | New/changed | What                                                                                                                                      |
| ------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/queue-service/time-zone.ts` + `.test.ts`                                     | new         | `restaurantTimeZone()` (unit)                                                                                                             |
| `src/lib/queue-service/guest.ts`                                                      | new         | `joinQueue`, `guestStatus`, `cancelEntry`; `"server-only"`                                                                                |
| `src/lib/queue-service/guest.integration.test.ts`                                     | new         | Service-level tests for criteria 2–8, 10–14, real PostgreSQL, race tests                                                                  |
| `src/app/(guest)/queue/actions.ts` + `.test.ts`                                       | new         | `joinAction`, `cancelAction` (`"use server"`, async exports only; mocked auth/service)                                                    |
| `src/app/(guest)/queue/party-size.ts` + `.test.ts`                                    | new         | `partySizeFromForm` (plain module)                                                                                                        |
| `src/app/(guest)/queue/page.tsx` + `page.test.tsx`                                    | new         | Guard, `guestStatus`, view, poller (thin; inner async component tested with mocks)                                                        |
| `src/app/(guest)/queue/guest-queue-view.tsx` + `.test.tsx`                            | new         | Join form, status, outcome, cancel form, the one announcer (jsdom + user-event)                                                           |
| `src/app/(guest)/queue/status-poller.tsx` + `.test.tsx`                               | new         | Polling (jsdom, fake timers)                                                                                                              |
| `src/components/status-announcer.tsx` + `.test.tsx`                                   | new         | Live region, shared with #15                                                                                                              |
| `src/app/(guest)/queue/copy.ts`                                                       | new         | Guest-facing strings                                                                                                                      |
| `src/app/(guest)/account/page.tsx`                                                    | removed     | Replaced by `/queue` (criterion 15)                                                                                                       |
| `src/app/(auth)/actions.ts` + `actions.test.ts`                                       | changed     | `redirectTo: "/queue"`, pinned by a test (criterion 15)                                                                                   |
| `src/app/globals.css`, `src/app/fonts.ts`, `src/app/layout.tsx`                       | changed/new | Tokens per surface (`page`, `waiting`, `called`), Schibsted Grotesk, title, dark block removed                                            |
| `src/components/phone-shell.tsx`                                                      | new         | Shared wrapper (`data-surface`), header (brand, "Sign out" pill), and column; desktop grid ≥ 1024 px; rendered by each page, not a layout |
| `src/app/(guest)/queue/queue-ring.tsx`                                                | new         | The V1 ring (SVG, `aria-hidden`), sized by its column                                                                                     |
| `src/lib/guest-ui/ring-progress.ts` + `.test.ts`                                      | new         | `ringProgress(status, ahead)`: the fixed ten-place scale (unit; coverage line in its first green)                                         |
| `src/lib/guest-ui/greeting.ts` + `.test.ts`                                           | new         | `greetingName(…)`: the greeting rule, isolated (unit; after criterion 16; the owner's rule)                                               |
| `src/app/page.tsx`, `(auth)/*/page.tsx`, `credentials-form.tsx`, `forbidden/page.tsx` | changed     | Use the shell and tokens (no behavior change)                                                                                             |
| `test/db.ts`                                                                          | changed     | `insertGuest`, `insertEntry` (also raises the counter), `waitForLockWaiters`                                                              |
| `package.json`, `package-lock.json`                                                   | changed     | `@testing-library/user-event` 14.6.8 (dev, exact)                                                                                         |
| `vitest.config.mts`                                                                   | changed     | Threshold line for `time-zone.ts`                                                                                                         |
| `docs/plan.md`                                                                        | changed     | §2.3 join/cancel record (incl. the token rule); new §2.5 design tokens; v5                                                                |

### Interfaces (queue-service)

```ts
// time-zone.ts
restaurantTimeZone(): string; // throws an Error naming RESTAURANT_TIME_ZONE if missing, empty, or invalid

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

### Join (criteria 2–7)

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
- Join again (criterion 7): the test inserts a `skipped` entry with `insertEntry`, which also sets
  `queue_counters.last_number` to that number (#9's risk note), then joins and expects
  `number + 1`.

### Cancel (criteria 11–14)

Final shape (built up over criteria 11–14; the test table says which step adds what):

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
and `tsc` actually printed.

| #   | Criterion          | Test file(s) (project)                                                                     | Test idea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Expected red                                                                                                                                                                                           |
| --- | ------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Today              | `time-zone.test.ts` (unit)                                                                 | With `vi.stubEnv`: `America/Los_Angeles`, `Asia/Kolkata`, and `UTC` are returned unchanged; unset, `""`, and `Mars/Olympus` throw with a message containing `RESTAURANT_TIME_ZONE`. For `now = 2026-11-20T16:00:00Z`, `serviceDayFor(now, restaurantTimeZone())` is `"2026-11-20"` with `America/Los_Angeles` and `"2026-11-21"` with `Asia/Tokyo`, in one test, so no single machine zone satisfies both                                                                                                                                                     | `Failed to resolve import "./time-zone"`, TS2307                                                                                                                                                       |
| 2   | Join               | `guest.integration.test.ts`; `actions.test.ts`                                             | First join of the day → `waiting`, number 1, `serviceDay`, `joinedAt = statusChangedAt = now`; a second guest gets 2; counter `last_number = 2`. Action: the session's user id reaches `joinQueue`, `serviceDay` is today in `RESTAURANT_TIME_ZONE` (stubbed to `Asia/Tokyo`, `now = 2026-11-20T16:00:00Z` → `"2026-11-21"`); `refresh` runs on ok                                                                                                                                                                                                            | `Failed to resolve import "./guest"` / `"./actions"`, TS2307                                                                                                                                           |
| 3   | Invalid party size | `guest.integration.test.ts`; `party-size.test.ts`; `actions.test.ts`                       | Service: `"3"`, `3.5`, `null`, `undefined`, `0`, `21` → `invalid_party_size`; no entry and no counter row. Form helper: `"3"` → 3, `"20"` → 20; `" 3"`, `"3.0"`, `"3e1"`, `"100"`, `""`, a `File` → passed unchanged. **Action:** FormData `partySize: "4"` reaches `joinQueue` as the number `4`; `"abc"` reaches it unchanged; an `invalid_party_size` result is `400` with `fields.partySize` and `values.partySize: "abc"`                                                                                                                                | `"3"` accepted as 3 by PostgreSQL (`ok: true`), `21` throws `23514`; `Failed to resolve import "./party-size"`; the action forwards the raw string `"4"`                                               |
| 4   | Already in queue   | `guest.integration.test.ts`; `actions.test.ts`                                             | Guest with a `waiting` (and, separately, `called`) entry joins → `already_in_queue` with that entry (`toEqual`), row count unchanged; yesterday's `waiting` entry does not block (control). Action: `already_in_queue` → `{ status: 409, body: { code, entry } }` **and `refresh` was called**                                                                                                                                                                                                                                                                | Second insert throws `23505 … queue_entries_one_active_per_guest`; the action does not refresh on an error result                                                                                      |
| 5   | Double join        | `guest.integration.test.ts`                                                                | (a) `Promise.all` of two joins, same guest → one ok, one `already_in_queue` with the winner's entry, one row, `last_number = 1`. (b) Forced overlap: a blocker connection from a second one-connection pool seeds and holds the day's counter row (`BEGIN; SELECT … FOR UPDATE`), both joins start, `waitForLockWaiters(2)`, blocker commits                                                                                                                                                                                                                  | (b) throws `23505` (both passed the fast path; no mapping yet)                                                                                                                                         |
| 6   | Different numbers  | `guest.integration.test.ts`                                                                | Eight guests, a fresh day (no counter row), `Promise.all` → numbers exactly 1–8                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | **Expected first-run pass** (counter upsert since 2). Mutant: `max(number) + 1` instead of the upsert must fail (`--repeats=9`)                                                                        |
| 7   | Join again         | `guest.integration.test.ts`                                                                | `skipped` entry number 4 inserted directly (counter seeded to 4) → join → `waiting`, number 5                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | **Expected first-run pass**. Mutant: a fast path that blocks any entry of the day must fail                                                                                                            |
| 8   | Status page        | `guest-queue-view.test.tsx` (jsdom); `guest.integration.test.ts`; `page.test.tsx`          | View: `entry: null` → join form; `waiting` → the facts line "Waiting, number 14, party of 4" (status, number, party size) and the parties-ahead sentence (0 → "You're next."); `called` → "Your table is ready." and no parties-ahead line. Service: own entry and `partiesAhead` with mixed statuses, others' entries not returned, yesterday ignored. Page: renders the view for the session guest                                                                                                                                                          | `Failed to resolve import "./guest-queue-view"`; `guestStatus is not a function`                                                                                                                       |
| 9   | Called             | `status-announcer.test.tsx`; `guest-queue-view.test.tsx`; `status-poller.test.tsx` (jsdom) | Announcer: rerender `waiting → called` → `role="status"` text is the called message; empty on first render and on `waiting → waiting`. **View:** rerender `GuestQueueView` from a waiting status to a called status → the one `role="status"` region (same DOM node, checked by identity) holds the called message. Poller: fake timers, `refresh` called within 10 000 ms, `STATUS_POLL_MS ≤ 10 000`, no calls after unmount                                                                                                                                 | `Failed to resolve import "@/components/status-announcer"` / `"./status-poller"`; the view has no `role="status"` region yet                                                                           |
| 10  | Outcome            | `guest-queue-view.test.tsx`; `guest.integration.test.ts`                                   | `seated` / `skipped` / `cancelled` today → outcome text and the join form; service returns the guest's latest final entry with `partiesAhead: null`                                                                                                                                                                                                                                                                                                                                                                                                           | A final entry shows its status without the join form; `guestStatus` returns `entry: null` for a final entry                                                                                            |
| 11  | Cancel             | `guest.integration.test.ts`; `actions.test.ts`; `guest-queue-view.test.tsx`                | Service: own `waiting` → `cancelled`, the guest behind goes from 2 to 1 parties ahead; own `called` → `cancelled`, a waiting guest's count unchanged. Action: FormData `entryId` and `expectedStatus` reach `cancelEntry` with the session's id; `refresh` runs on ok. View: waiting and called render the "Leave the waitlist" form with the entry's id and status in hidden fields                                                                                                                                                                          | `cancelEntry is not a function`; `cancelAction` not exported; no Leave form in the view                                                                                                                |
| 12  | Cancel final       | `guest.integration.test.ts`                                                                | **No token sent.** `seated`, `skipped`, `cancelled`, and yesterday's `waiting` → `invalid_transition`; row unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                          | 11's minimal green is lookup + `compareAndSetStatus(from: row.status)` without `transition`, so `seated → cancelled` and yesterday's `waiting → cancelled` **succeed**: a real red                     |
| 13  | Ownership          | `guest.integration.test.ts`                                                                | Guest B sends A's id → `not_found`, A's row unchanged; `"not-a-uuid"` → `not_found` (no `22P02`)                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Malformed id throws `22P02` (the foreign-id case already returns `not_found` through 12's `transition`; it stays as a regression test)                                                                 |
| 14  | Cancel race        | `guest.integration.test.ts`; `actions.test.ts`                                             | (a) `Promise.all` cancel (`expectedStatus: "called"`) vs staff `compareAndSetStatus` `called → seated` → exactly one ok, other `conflict`, row is the winner's. (b) Forced overlap: staff `BEGIN` + update held, cancel starts, `waitForLockWaiters(1)`, commit → guest `conflict`. (c) Staff seats first, then cancel with `expectedStatus: "called"` → `conflict`. (d) Token equal to the final status (`"seated"`) → `invalid_transition`; tokens `"bogus"`, `null`, `42` are treated as absent (never 500). Action: `conflict` → 409 and `refresh` called | (c) returns `invalid_transition` (no token handling yet)                                                                                                                                               |
| 15  | Access             | `actions.test.ts`; `page.test.tsx`; `guest-queue-view.test.tsx`; `(auth)/actions.test.ts`  | Both actions: no session → `{ status: 401, body: { code: "unauthenticated" } }`, staff → 403, service and `refresh` never called. Page: `redirect("/sign-in")` / `redirect("/forbidden")`. View: a 401 result shows the signed-out message with a link to `/sign-in`. **Routing:** sign-in and register send a signed-in guest to `/queue` (`redirectTo: "/queue"`); `/account` is removed                                                                                                                                                                    | Actions read `session.user.id` without a role check: staff gets `ok`, and no session throws `Error("Not signed in")` instead of returning 401 (as built in criteria 2–7); `redirectTo` is `"/account"` |
| 16  | Labels             | `guest-queue-view.test.tsx` (user-event)                                                   | Party-size input found by its label, hint and error linked with `aria-describedby`, `aria-invalid` on error, and the typed value is still there after an invalid submission (`values.partySize` as `defaultValue`); Tab reaches the input, typing and Enter submit the join form (action called); Tab reaches "Leave the waitlist" and Enter and Space submit it; no `tabindex > 0`                                                                                                                                                                           | **Expected first-run pass** (8's `getByLabelText` already forces the label). Mutants: drop `htmlFor`; drop `aria-describedby`; a `<div onClick>` instead of the Leave `<button>`                       |

**The status (criterion 8, reviewer B's B1).** Criterion 8 asks for a visible status. The waiting
screen's facts line carries it: **"Waiting, number 14, party of 4"** (the final mock's "Number 14,
party of 4" with the status word restored, as revisions 4–6 had it). The called screen says its
state in its sentence ("Your table is ready."), and the outcome screens in their outcome line.
Criterion 8's view test asserts the status text per state.

**Criterion 8 also covers the ring's pure progress helper** (supporting code with behaviour, built
test-first in 8's red and green, so it lands as a `feat(guest-ui): [green]` commit):
`src/lib/guest-ui/ring-progress.test.ts` (0 → 0.9, 1 → 0.81, 3 → 0.63, 10 → 0, 15 → 0,
called → 1; expected red: `Failed to resolve import "./ring-progress"`). Its coverage threshold
line goes in with that green (v2's rule for a new `src/lib` module). **Criterion 9** also checks
that the screen's `data-surface` is `called` after the view is rerendered with a called status
(the value is derived from the status, see "Surfaces and tokens"; it is the only non-text
attribute a test reads). The greeting is **not** part of criterion 8 (see "Guest greeting").

**Why the redirect test sits under Access (15):** Access is the criterion about where a visitor
is sent (sign-in for visitors, 403 for staff, the guest page for a signed-in guest). Status page
(8) is about what the page shows once reached. Until 15's green, sign-in still lands on the
`/account` placeholder.

**Test data:** each integration test truncates `queue_entries, queue_counters, users`; guests are
inserted with plain SQL (no bcrypt); `insertEntry` sets explicit status and times and raises the
day's counter to at least that number. The day is a fixed `"2026-11-20"` with fixed `Date`s.

**`waitForLockWaiters(pool, count, { timeoutMs })`** polls `pg_stat_activity` for rows with
`datname = current_database()`, `wait_event_type = 'Lock'`, and `pid` in the pids of the test's
own connections (read with `pg_backend_pid()` before the race), and throws after the timeout. The
local database is shared with #15's worktree, so it must not count anyone else's backends.

**Expected first-run passes (6, 7, 16):** handled as #9 did: the skill stops, the human replies
"proceed per plan", the listed mutants run in the working tree only, and the tests are committed
without `[red]` as `test(<scope>): pin <behavior>, passes on first run (#14)` with each mutant and
its failing output in the body. Criterion 12 is not one: 11's green stays minimal.

### Access, ownership, and CSRF

- Every action starts with `requireGuest(() => auth())`; on failure it returns
  `{ status, body: { code } }` and calls nothing else. The page uses `guardPage`.
- Guest identity is `session.user.id`; `entryId` only selects among that guest's own rows. Built
  up in steps: 11's green looks up by id only (between 11's and 12's commits, local only, a guest
  could cancel another's entry); 12's green adds the domain `transition`, whose ownership check
  returns `not_found`; 13's green adds the UUID check; a `refactor(queue-service)` right after 13
  scopes the `SELECT` by `guest_id = $session` (plan §2.3, defence in depth, same results).
- CSRF: server actions' Origin/Host check (Next.js 16); sign-out stays a server action.
- Security DoD (security.md): 401/403 tests (15), another guest's entry (13), invalid input (3,
  13, 14d), no secrets; `security-reviewer` (#13 issue) runs before the PR.
- **Pre-push gate:** after criteria 1–7, `joinAction` takes `session.user.id` with no role check
  (`requireGuest` is criterion 15's green, so 15 keeps a real red). That is acceptable only while
  the branch is local: no page imports the action yet, so Next exposes no endpoint for it.
  **Nothing on this branch is pushed, and no PR opens, before criterion 15 is green** (the PR
  waits for criterion 16 anyway). Reviewer B accepted the interim state on that condition.

### Applying the final design (owner-approved)

**Sources** (outside the repo, `design/`): `guest-pages-final.html` is authoritative for layout and
copy (phone and desktop); `14-options-r7.md` variant **V1** for the ring; `14-options-r4.md` to
`r6.md` for the accepted base (Rice surface, basil text, Schibsted Grotesk, the R2 called moment,
the phone type scale). Nothing in the TDD tests depends on colours or classes: tests query roles,
labels, and `copy.ts` strings.

**Surfaces and tokens (one place: `src/app/globals.css`).** A `data-surface` attribute on the
full-height wrapper selects the values. The wrapper is rendered by `PhoneShell`, which each page
renders (not a layout), with the surface passed as a prop. On `/queue`, `GuestQueueView` derives
it from the server-rendered status (`waiting` for a waiting entry, `called` for a called one,
`page` otherwise) and renders the shell around itself, so a poll (`router.refresh()`) changes the
surface through ordinary props. The client only adds the motion class when it sees a live
`waiting → called` change. `@theme inline` exposes the tokens to Tailwind under the same semantic
names.
`panel` from the earlier plan is renamed **`waiting`**.

| Token                  | `page` (join, sign-in, register, home, forbidden, outcome) | `waiting`      | `called`                                 |
| ---------------------- | ---------------------------------------------------------- | -------------- | ---------------------------------------- |
| `surface`              | Rice `#F2F5F1`                                             | Rice           | Basil `#1F4A2E`                          |
| `ink`                  | Basil `#1F4A2E`                                            | Basil          | White `#FFFFFF`                          |
| `ink-muted`            | Moss `#4E6355`                                             | Moss           | Sage `#CFE3D4`                           |
| `focus`                | Basil                                                      | Basil          | White                                    |
| `error`                | Tomato `#A12B1F`                                           | Tomato         | White (message with a left bar)          |
| `accent` / `on-accent` | Basil / White (primary button)                             | Basil / White  | not used (no primary button)             |
| `pill` / `on-pill`     | Mist `#E4ECE5` / Basil                                     | Mist / Basil   | White 14% over basil (`#3E634B`) / White |
| `ring-track`           | not used                                                   | Mist `#E4ECE5` | not used (the ring is full)              |
| `ring-arc`             | not used                                                   | Leaf `#46805A` | Saffron `#F5B700`                        |

Inputs are white with a basil border (tomato on error). **Nothing else:** no Brass, Fern, or Stem
from earlier revisions, no dark-mode block (removed; light only), and nothing from the mock page's
own chrome (its review-page greys, `.wrap`, or `overflow-x` rules; no `overflow-x: hidden` in
`globals.css`).

**Font.** Schibsted Grotesk through `next/font/google` in `src/app/fonts.ts` (variable; weights
400, 500, 600, 700 used), exposed as `--font-sans`. Geist and Geist Mono are removed, and the root
`metadata.title` becomes "TableQueue".

**Layout** (one shell, `src/components/phone-shell.tsx`, for home, sign-in, register, forbidden,
and `/queue`):

- **Header, phone (< 1024 px):** "TableQueue" left and a pill "Sign out" right, nothing else. The
  pill's text is 16 / 600 and its tap target is at least 44 px high (padding around a smaller
  visible pill; the mock's pill is a miniature). Signed-out pages (home, sign-in, register) show
  the brand only.
- **Header, desktop (≥ 1024 px):** brand left; the "Sign out" pill right.
- **Greeting:** "Hi, <name>" (phone: a quiet first content line, 15 / 500, `ink-muted`; desktop:
  next to the pill) arrives in its own commit after criterion 16; see "Guest greeting".
- **Phone column:** 24 px side gutters, 20 px between blocks (r4), forms at most 420 px.
- **Desktop grid (from the mock, drawn at 1280 × 800):** 80 px side margins; columns
  `540px 1fr 360px` (text left, ring right); sentence 52 / 700, facts 21 / 500, small 16; Leave
  button 320 px wide and 56 px high; forms 420 px with 56 px fields and a 420 px button.
- **Phone type (r4 scale; the mock's phones are miniatures, so their pixel sizes are not used):**
  sentence 34 / 700 (called 40 / 700), the waiting sentence above the ring 24 / 600 (the mock's
  lead line), facts 17 / 500, small 15 / 400, buttons 16 / 600 at 52 px with 10 px corners.
- **Join, sign-in, and register share the form layout**; the join screen after a final entry
  shows the outcome as a line with a left bar above the form ("Your number was called and
  passed.").

**Screens and copy (from the mock).** Join: "How many people are with you?", label "Party size",
hint "Count everyone, from 1 to 20.", button "Join the waitlist"; error "Enter a party size from 1
to 20." Waiting: the sentence ("3 parties are ahead of you." / "1 party is ahead of you." /
"You're next."), the ring, "Waiting, number 14, party of 4", "Updates on its own.", and "Leave
the waitlist". Called: "Your table is ready.", the ring, "Come to the host stand and say number 14.",
"Party of 4", and "Leave the waitlist". All strings go into `copy.ts`.

**The ring (V1), `src/app/(guest)/queue/queue-ring.tsx`:**

- SVG, `viewBox="0 0 200 200"`, radius 87, stroke 24 (12% of the diameter) for both the track and
  the arc. The track is a full Mist circle. The arc is Leaf with round caps drawn **inside** its
  length (`stroke-dasharray: p·C − 24, C`, `stroke-dashoffset: −12`), rotated −90° so it starts at
  12 o'clock and runs clockwise. No arc when p = 0.
- **Progress (new behaviour):** `ringProgress(status, ahead)` in
  `src/lib/guest-ui/ring-progress.ts` (a pure module, counted by coverage) returns `0.9 × (10 − min(ahead, 10)) / 10` while
  waiting and `1` when called (a fixed ten-place scale that never closes while waiting). It lands
  as a `feat(guest-ui)` commit with a unit test for 0 → 0.9, 1 → 0.81, 3 → 0.63, 10 → 0,
  15 → 0, and called → 1, inside criterion 8's cycle (see the test table).
- **Centre:** waiting with n ahead → "n" over "ahead"; 0 ahead → "Next"; called → the queue
  number. Sizes follow the mock's proportions to the ring through container query units: count
  29 cqi, "ahead" 6 cqi (at least 13 px), "Next" 14.5 cqi. Figures are **proportional**
  (`font-variant-numeric: proportional-nums`), not the mock's `tabular-nums`: revision 4 dropped
  tabular figures because Schibsted's tabular "1" reads as a monospace data label.
- **Called:** a full saffron ring, white number, no track.
- **Size:** 360 px on desktop; on a phone 77% of the content column, at most 260 px (the mock's
  proportion).
- **Accessibility:** the whole ring is `aria-hidden="true"`. The sentence, the facts line, and the
  `StatusAnnouncer` carry the information. The mock puts a visually hidden "Your number is" in
  the called ring; that is dropped, because the called facts line already says "say number 14"
  and a screen reader would hear the number twice (open question 2).
- **No animation between polls:** the arc re-renders at its new length.

**Called moment (R2).** When the view sees the status change from `waiting` to `called` (the same
moment the announcer speaks), the screen switches to `data-surface="called"` and a Rice cover
shrinks upward once: 700 ms, `cubic-bezier(.45, .05, .35, 1)`, only inside
`@media (prefers-reduced-motion: no-preference)`. A page that opens already called shows the basil
screen without the motion (open question 4).

**Guest greeting (its own commit, after criterion 16; reviewer B's B2).** The owner wants the
greeting, and **decided the rule** (after the review of `4a6bece`): take the email's local part
(before `@`), cut it at the first `.`, `_`, or digit, then capitalise the first letter and
lower-case the rest. `sam.lee2@example.com` → "Hi, Sam"; `ann@example.com` → "Hi, Ann". If the result
is empty (for example `123@example.com`), no greeting is shown. The unit tests for these cases are
written first. The source is the session email: #2's session has no display name
(`users` has only `email`; `authenticate` returns `{ id, email, role }`; Auth.js keeps `email` in
the JWT and `sessionCallback` spreads `session.user`, so `session.user.email` is available).

- The rule lives in **one place**, `greetingName(…)` in `src/lib/guest-ui/greeting.ts`, so a
  later change of rule touches one function and its test. It returns `null` when there is no name,
  and then no greeting is shown.
- It lands as its own `feat(guest-ui): greet the signed-in guest (#14)` after criterion 16, with
  its own unit test written first (and a coverage line), outside any criterion's `describe`. It
  is behaviour no criterion names, listed below.
- Test cases (the owner's rule, neutral example addresses): `sam.lee2@example.com` → `"Sam"`, `ann@example.com` → `"Ann"`,
  `123@example.com` → `null`, plus `ANN_B@example.com` → `"Ann"` (cut at `_`, lower-case the rest) and a
  missing email → `null`.

**Contrast (all pairs the final design uses).**

| Pair                      | Ratio         | Use                                    | Needs   |
| ------------------------- | ------------- | -------------------------------------- | ------- |
| Basil on Rice             | 9.20:1        | All text, focus ring, field border     | 4.5 / 3 |
| Moss on Rice              | 5.90:1        | Greeting, hints, "Updates on its own." | 4.5     |
| Tomato on Rice / on white | 6.63 / 7.29:1 | Error text / error field border        | 4.5 / 3 |
| Basil on white            | 10.11:1       | Text in a field                        | 4.5     |
| Basil on Mist             | 8.39:1        | "Sign out" pill on Rice                | 4.5     |
| Leaf on Rice / on Mist    | 4.25 / 3.88:1 | Ring arc against page and track        | 3       |
| White on Basil            | 10.11:1       | Called text, number, focus ring        | 4.5 / 3 |
| Sage on Basil             | 7.51:1        | Called greeting and small text         | 4.5     |
| White on `#3E634B`        | 6.79:1        | "Sign out" pill on basil               | 4.5     |
| Saffron on Basil          | 5.61:1        | Full ring when called                  | 3       |
| _Mist on Rice_            | _1.10_        | _Track and pill shape: not relied on_  | —       |
| _`#3E634B` on Basil_      | _1.49_        | _Called pill shape: not relied on_     | —       |

The pill's shape is decoration: its text identifies the control (WCAG 1.4.11 does not require a
3:1 boundary when the label identifies it), and its focus ring is basil or white at 3 px.

**When:**

1. Before criterion 8, one commit `feat(guest-ui): apply the final design tokens, font, and
shared shell (#14)` (user-visible, so `feat`, not `refactor`; it sits outside the `/tdd-issue`
   cycle, so no `[green]` tag): the tokens, the font, the root title, and the shell on home,
   sign-in, register, and forbidden. The `/account` placeholder is left as is (criterion 15
   deletes it). No test changes; every existing test stays green. The "Sign out" pill on `/queue`
   arrives with criterion 8.
2. Criteria 8–16 build their components in the final design from the start (classes in the green
   step; layout polish in refactor steps).
3. After criterion 16: the greeting commit (the owner's rule, see "Guest greeting").
4. Before the PR, the manual check from the issue's Delivery: 360, 375, 1024, and 1280 px widths,
   no horizontal scroll, the contrast table above, a keyboard-only pass, VoiceOver on the called
   change, and reduced motion.

**Design questions (reviewer B agreed with 1, 2, 4, 5; 3 is open):**

1. **Phone sizes:** r4's phone type scale and the mock's ring proportion (77% of the column, at
   most 260 px; about 240 px at 360 px wide). Decided.
2. **Called ring text:** the mock's hidden "Your number is" is dropped; the ring is `aria-hidden`
   and the facts line says the number. Decided.
3. **Greeting rule:** decided by the owner; see "Guest greeting".
4. **Called motion:** only when the change is seen live, not when the page opens already called.
   Decided.
5. **Signed-out pages:** brand only in the header; home keeps its own sign-in and register links.
   Decided.

### Supporting code no criterion names (for `/tdd-issue` v2 step 0.4)

| Code                                                    | Behaviour?   | Where it lands                                                    |
| ------------------------------------------------------- | ------------ | ----------------------------------------------------------------- |
| Tokens in `globals.css`, `src/app/fonts.ts`, root title | No (visual)  | The `feat(guest-ui)` shell commit before criterion 8              |
| `src/components/phone-shell.tsx`                        | No (layout)  | The same commit; `/queue` uses it from criterion 8                |
| `src/lib/guest-ui/ring-progress.ts`                     | **Yes**      | Criterion 8's red and green, with its unit test and coverage line |
| `src/app/(guest)/queue/queue-ring.tsx`                  | No (drawing) | Criterion 8's green                                               |
| `src/app/(guest)/queue/copy.ts`                         | No (strings) | The first criterion that needs each string                        |
| `src/lib/guest-ui/greeting.ts`                          | **Yes**      | Its own commit after criterion 16 (the owner's rule)              |
| Test helpers in `test/db.ts`                            | No           | Red commits (v2 counts `test/` as test files)                     |

New dependencies: none (user-event is already in, `8bc51be`). Defensive branches accepted without a
test: none (the double-join `conflict` branch is pinned, `2b919bf`). Expected first-run passes:
criterion 16, with the mutants in the test table.

### TDD order and commits

1. `docs(explore)` (`ac504c7`), `docs(plan)` (`30d84af`), `docs(plan): address plan review round
1` (`130caa6`), and this revision `docs(plan): address plan review round 2 (#14)`.
2. Preconditions above, including the `chore(deps)` user-event commit; the owner picks the design.
3. `test(queue-service): add test descriptions from issue (#14)`: sixteen `it.todo`, one per
   criterion, one commit (the skill writes all of them).
4. **HW5 task 2 = criteria 1–7 in issue order** (Today, Join, Invalid party size, Already in
   queue, Double join, Different numbers, Join again): everything before Status page. Built with
   `/tdd-issue 14`, red → green (→ refactor) per criterion, first-run handling for 6 and 7. The
   run is told explicitly to **stop after criterion 7 (Join again)**, i.e. after the skill's
   "criterion 7/16" status line; the skill has no built-in "stop after k".
5. `chore(skill): use /tdd-issue v2 from #20 (#14)` (`de6a096`): the v2 skill files, unchanged
   from PR #20, so criteria 8–16 are built with v2 (HW5 task 3).
6. `feat(guest-ui): apply the final design tokens, font, and shared shell (#14)` (see "Applying
   the final design", step 1).
7. **Criteria 8–16** with `/tdd-issue 14` (v2), red → green (→ refactor) per criterion. The
   descriptions (`4a24de8`) and criteria 1–7 already exist, and v2 has no "start at" argument, so
   the run is told (as on criteria 1–7, through `--append-system-prompt`) to begin at criterion 8
   and **not to write or rewrite any descriptions**: the sixteen todos from `4a24de8` stay as
   they are, and criteria 8–16 turn their existing todos into tests. Expected first-run pass: 16. Scopes: `queue-service`
   (service), `guest-ui` (app), `auth` for the redirect test in 15 (`feat(guest-ui)` for its
   green, Q3). The ring mapping is a `feat(guest-ui)` green inside criterion 8; the greeting is
   **not** part of the run.
8. After criterion 16: `feat(guest-ui): greet the signed-in guest (#14)`, test first, rule from
   the owner (see "Guest greeting").
9. `test(queue-service): gate coverage for time-zone (#14)` (done early: `fa37798`).
10. `docs(plan): record join, cancel, and design tokens (#14)` (plan.md §2.3, §2.5, v5), then
    `docs(plan): record TDD commits (#14)`.

Self-check before every commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test && npm run test:integration`.

### For #15 (to pass on)

- Import `restaurantTimeZone()` from `@/lib/queue-service/time-zone`; do not write a second
  reader. Call it after `requireStaff` (and the page's redirect), before any query.
- A page that calls `auth()` awaits `connection()` (from `next/server`) first, or `next dev`
  logs a `crypto.getRandomValues()` prerender error on every request (review follow-up 4). Use
  `connection()`, not `io()`.
- `StatusAnnouncer` now takes an optional `outcomeMessage` besides `calledMessage`, and empties
  itself on any other status change.
- Use `StatusAnnouncer` from `@/components/status-announcer` and the §2.5 token names.
- The final design's tokens are per surface (`data-surface="page" | "waiting" | "called"`)
  in `globals.css`, with Schibsted Grotesk from `src/app/fonts.ts`; a staff row in the `called`
  state can reuse the `called` tokens. The staff page is tablet-first and keeps its own layout.
- After #14, every signed-in user lands on `/queue`; staff need a role-based landing (for example
  sign-in redirecting staff to the staff page).

### Risks

| Risk                                                                                                                        | Mitigation                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Race tests pass without real overlap                                                                                        | Forced-overlap cases (5b, 14b) that wait until the test's own backends are blocked on a lock, with a timeout; `--repeats=9`          |
| The 4-connection test pool deadlocks a forced-overlap test                                                                  | Blocker connection from a second one-connection pool; `finally` rolls back and releases                                              |
| Cancel race returns `invalid_transition` when staff wins before the guest's read                                            | `expectedStatus` token; case 14c                                                                                                     |
| A client token mistaken for trust                                                                                           | It can only turn a would-be success into `conflict`; ownership and rules come from the session and the domain; bogus values = absent |
| A `"use server"` file exporting a sync helper breaks the build, unseen by Vitest                                            | Helpers live in plain modules (`party-size.ts`); `npm run build` before the PR                                                       |
| The join action forwards the raw form string                                                                                | Criterion 3's action test: `"4"` reaches `joinQueue` as `4`                                                                          |
| Announcer remounts and stays silent                                                                                         | One region at a fixed position in the view; criterion 9's view test checks the same node                                             |
| React 19 clears the party size after an error                                                                               | `values.partySize` returned and used as `defaultValue` (criteria 3, 16)                                                              |
| Missing `RESTAURANT_TIME_ZONE` silently uses the server's zone                                                              | The reader throws (criterion 1); CI and `.env.example` already set it                                                                |
| `router.refresh()` every 5 s loads the whole day per poll                                                                   | One indexed query of one restaurant-day (tens of rows); acceptable at this scope                                                     |
| Supply chain: a fast-moving user-event line                                                                                 | Exact pin to 14.6.8, before the November burst of releases; installed with npm 11.19.1, lockfile in the same commit                  |
| Shared local database with #15's worktree                                                                                   | Lock-wait helper filters by database and pid; run integration tests from one worktree at a time                                      |
| Stacked base moves (#18, #19 change in review)                                                                              | Merge the updated base before the descriptions commit; re-run the full suite                                                         |
| A stale Turbopack build cache serves an old `globals.css` (seen once: the tokens were missing from `.next` after a rebuild) | Move `.next` aside before a build used for screenshots or the manual check; the dev server and CI build from clean                   |
| Scope creep (ETA, notifications, staff actions)                                                                             | Not in #14; the staff side is #15                                                                                                    |

### Notes for the TDD table (criteria 1–7, from code review)

- `7748bf4` (green, Double join) also extracted the `ownEntries` helper, a small refactor folded
  into a green commit. History is kept as is; the PR's phase table says so.
- `7748bf4`'s body says the "winner's entry is gone before the reload → `conflict`" window
  "cannot be produced reliably in a test". That was wrong: `2b919bf` pins it deterministically
  (a wrapper `Database` whose `query()` cancels the winner just before the post-`23505` reload,
  plus the forced overlap). Its mutant (rethrow instead of `conflict`) failed 10/10.
- After the run, also outside `/tdd-issue`: `2da8a3b` pins the `values.partySize = ""` fallback
  (criterion 3), `3b7581e` adds blank lines between `describe` blocks, `fa37798` adds the
  `time-zone.ts` coverage line (TDD step 7 done early).

### Decided questions

Q1 Today criterion: added to the issue before Join (criterion 1). Q2 cancel token: accepted. Q3
`/queue`: accepted, with the redirect pinned under Access. Q4 user-event: 14.6.8, exact. Q5 HW5
task 2: criteria 1–7. Q7: the owner approved "Waiting, number 14, party of 4" on the waiting facts line and the
greeting rule (see "Guest greeting"). Q6 design: the owner finalized the guest pages (`design/guest-pages-final.html`,
ring V1); see "Applying the final design" for its open questions.

## Plan review (round 1)

Reviewer B: design options and plan both CHANGES_REQUESTED. Every item and how it was handled (criterion numbers in this table are the round-1 numbering, before Today became criterion 1):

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

## Plan review (round 2)

Reviewer B: design options READY_FOR_OWNER; plan CHANGES_REQUESTED (three text fixes).

| Item                                                                    | Change                                                                                                                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Both variants and an open Q1 remained                                | Q1 decided (the issue has the Today criterion); variant (b) and the open question removed; the reader always validates and is tested                    |
| 2. Numbers did not match the issue, so the HW5 stop point was ambiguous | Renumbered to issue order (Today 1 … Labels 16); HW5 task 2 = criteria 1–7, stop after "criterion 7/16" (Join again)                                    |
| 3. The join action's party-size conversion was untested                 | Criterion 3's action test: `"4"` reaches `joinQueue` as `4`, `"abc"` unchanged                                                                          |
| N-a. Wrong reason for user-event 14.6.8                                 | Real reason: the last release before the five-release burst of 2026-11-10 to 11-18                                                                      |
| N-b. "The machine's zone cannot satisfy it" was false                   | Criterion 1 asserts Los Angeles and Tokyo in one test                                                                                                   |
| N-c. Redirect test under Status page                                    | Moved to Access (15), with the reason written down                                                                                                      |
| N-d. React 19 clears the form after an invalid party size               | The action returns the submitted value; the input uses it as `defaultValue`; asserted in 3 and 16                                                       |
| D1, D2 (design copy)                                                    | Fixed in the design write-up: a neutral race message; `invalid_transition` copy marked as a fallback the UI's token rule normally turns into `conflict` |

## Code review (criteria 1–7)

Reviewer B on `0c0aabc...f1f6295`: CHANGES_REQUESTED, one blocking item; everything else verified
(red/green discipline, race tests 20 repeats and 15 fresh loops, evidence matches the logs).
Fixed directly, not through `/tdd-issue`:

| Item                                           | Change                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| B1. "Winner gone → `conflict`" branch untested | `2b919bf` pins it deterministically; mutant (rethrow) fails 10/10                             |
| Point 3. No `requireGuest` yet                 | Pre-push gate (Access section); criterion 15's expected red now says `Error("Not signed in")` |
| N1. Refactor folded into green `7748bf4`       | Noted under "Notes for the TDD table"; history kept                                           |
| N2. Untested `values.partySize = ""` fallback  | `2da8a3b` pins it (missing field); mutant fails                                               |
| N3. Time zone read before `auth()`             | Kept on purpose, reason in the time-zone section; criterion 15's tests stub the variable      |
| N4. No blank lines between `describe` blocks   | `3b7581e`                                                                                     |
| N5. Skill notes 3/4 use the old numbering      | Correction appended in the evidence folder (outside the repo)                                 |
| N6. "Failed 10/10" rested on partial output    | Criterion 6 and 7 mutants re-run with full verbose output saved; both fail in all 10 runs     |
| N7. Coverage line for `time-zone.ts`           | `fa37798`                                                                                     |

## Plan review (final design, `530433b`)

Reviewer B: CHANGES_REQUESTED, three blocking items and six nits; all taken.

| Item                                               | Change                                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| B1. Criterion 8 needs a visible status             | Waiting facts line restored to "Waiting, number 14, party of 4"; criterion 8's view test asserts the status per state   |
| B2. Greeting tied to criterion 8; data source weak | Its own `feat(guest-ui)` commit after criterion 16, test first; `greetingName` isolated; the rule is TBD (owner)        |
| B3. The visual commit is not a refactor            | `feat(guest-ui): apply the final design tokens, font, and shared shell (#14)`                                           |
| N1. Pill tap target                                | 16 / 600 text, at least 44 px tap target on phones                                                                      |
| N2. Where `data-surface` lives                     | Each page renders the shell with the surface as a prop; on `/queue` the view derives it from the server-rendered status |
| N3. v2 step 0.4 list                               | New "Supporting code no criterion names" table                                                                          |
| N4. v2 has no "start at"                           | The run is told not to write or rewrite descriptions                                                                    |
| N5. Tabular figures in the ring                    | Proportional figures, as revision 4 decided                                                                             |
| N6. Restyling `/account`                           | Skipped (criterion 15 deletes it)                                                                                       |
| Q6. Helpers outside coverage                       | `ringProgress` and `greetingName` move to `src/lib/guest-ui/`, each with a threshold line in its first green            |

## TDD commits

The sixteen criteria were committed unchanged as `it.todo` (`4a24de8`) and each is now the title
of a `describe` block in every file that tests it. Criteria 1–7 were built with `/tdd-issue` v1
(HW5 task 2), criteria 8–16 with v2 (HW5 task 3). Red commits change only test files (and helpers
under `test/`) and quote the failing output; green and refactor commits change no test file.
Self-check before each commit: `npm run lint && npm run format:check && npm run typecheck &&
npm test && npm run test:integration`, plus `npm run test:coverage` for green and refactor.

| Criterion             | Red                                    | Green     | Refactor  |
| --------------------- | -------------------------------------- | --------- | --------- |
| 1 Today               | `cd541ae`                              | `a60803d` |           |
| 2 Join                | `37a24ae`                              | `8931c38` |           |
| 3 Invalid party size  | `1da0ef4`                              | `e0eaa83` |           |
| 4 Already in queue    | `e2b9643`                              | `385b1c9` |           |
| 5 Double join         | `c15c957`                              | `7748bf4` |           |
| 6 Different numbers   | first-run pass: `53378f2`              |           |           |
| 7 Join again          | first-run pass: `f1f6295`              |           |           |
| 8 Status page         | `86bed33`, test fix `1f396cc`          | `3c7faae` |           |
| 9 Called              | `0b5d36f`                              | `8b4fea4` |           |
| 10 Outcome            | `406da60`                              | `cbe6108` |           |
| 11 Cancel             | `582520f`                              | `e192c92` |           |
| 12 Cancel a final one | `68578f8`                              | `b2f969b` |           |
| 13 Ownership          | `f5cecb8`                              | `83f79c2` | `eb156fb` |
| 14 Cancel race        | `e7c1055`                              | `2729317` |           |
| 15 Access             | `6eb4ac2` (guest-ui), `4f80e95` (auth) | `eed1091` |           |
| 16 Labels             | `3e0b3f1`                              | `de2e7f1` |           |

Other commits (not TDD steps):

| Commit    | What                                                                                          |
| --------- | --------------------------------------------------------------------------------------------- |
| `8bc51be` | `chore(deps)`: `@testing-library/user-event` 14.6.8, exact                                    |
| `2b919bf` | `test`: pin the double-join `conflict` branch (criterion 5, after code review)                |
| `2da8a3b` | `test`: pin the empty typed value for a missing party-size field (criterion 3)                |
| `3b7581e` | `refactor`: blank lines between `describe` blocks in the guest tests                          |
| `fa37798` | `test`: coverage gate for `time-zone.ts` (TDD order step 9, done early)                       |
| `de6a096` | `chore(skill)`: `/tdd-issue` v2 from #20                                                      |
| `d2b4608` | `feat(guest-ui)`: final design tokens, font, and shared shell (before criterion 8)            |
| `3c7faae` | also the coverage line for `src/lib/guest-ui/ring-progress.ts` (v2: in its first green)       |
| `2783450` | `docs(plan)`: the owner's greeting rule and the approved waiting copy (neutral examples)      |
| `d1725f5` | `test`: [red] the error replaces the hint, and focus moves to the heading after joining       |
| `27467a5` | `fix`: [green] for `d1725f5` (B's ruling 2 and nit N2)                                        |
| `ffb6057` | `fix`: headings in the 540 px text column; desktop status gap closed (ruling 1, N1)           |
| `ccbf1a5` | `fix`: the called-moment cover colour from a token (ruling 3)                                 |
| `7a4ae5d` | `test`: [red] the guest greeting, the owner's rule                                            |
| `8d3c038` | `feat`: [green] the guest greeting, with its coverage line                                    |
| `d364267` | `test`: [red] device-neutral home copy (the owner's local test)                               |
| `90f843c` | `fix`: [green] home reads "Join the waitlist" / "Hold your place in line and follow it live." |
| `5d18ce8` | `test`: [red] keep the typed email after a failed register or sign-in                         |
| `0b17148` | `fix`: [green] the action returns the typed email (never the password) as the field's default |
| `f85ee6f` | `refactor`: braces on a multi-line `if` in `registerAction`                                   |

### What happened while testing (criteria 8–16)

- **Criterion 8, a red for the wrong reason.** In `86bed33` the mixed-status `guestStatus` test
  gave one other guest three waiting/called entries on the same day, so its setup hit
  `queue_entries_one_active_per_guest` before `guestStatus` ran. Seen at the green run; history
  is not rewritten, so `1f396cc` fixes the test (one guest per active entry) and was shown to fail
  for the right reason (`guestStatus is not a function`) against `86bed33`'s `guest.ts` before
  the green.
- **Copy decided by the owner during the run** (the design write-up is outside the repo): the
  called announcement, the seated and cancelled outcome lines, the three refused-cancel messages
  (shown above the Leave button, by `body.code`; asserted in criterion 14's view test), and the
  "Sign in" link text of the 401 message. All strings are in `copy.ts`.
- **Criterion 16 was not a first-run pass.** The plan expected one, but no earlier criterion
  builds the invalid-party-size display; the owner ruled a first-run failure a normal red → green.
  Its label, hint, keyboard, and tab-order tests passed at once; the three planned mutants were
  still run in the working tree after the green, and all fail: no `htmlFor` (3 tests), no
  `aria-describedby` (2), a `<div role="button" onClick>` for Leave (Enter and Space, 2).
- **Tests the plan's table did not name:** criterion 9's page test (the page renders the poller);
  criterion 11 adds `cancel` to criterion 8's exact page-prop assertion and to 9's rerender.
- **Already passing inside a red criterion:** criterion 13's foreign-id and missing-id cases
  (through 12's domain `transition`, as planned); criterion 14's (a), (b), staff-loses, (d), and
  action cases (compare-and-set, refresh after every call). Each red had the failure the plan
  names: 13 the malformed id (`22P02`), 14 case (c) (`invalid_transition`).
- **Design work inside greens, untested by design:** the R2 called cover (`8b4fea4`), the ring
  (`3c7faae`), the shared `ui.notice` class (`cbe6108`).
- **Race tests:** criterion 14's `describe` passes with `--repeats=9`. Once, during criterion 12's
  red run, criterion 5's forced-overlap test timed out at its 5 s lock wait; it passed in five
  repeats and every later full run. Likely another worktree using the shared test database at the
  same time (Risks).
- **`TZ=UTC`:** the guest, service, and component unit tests also pass with `TZ=UTC`; the page
  and action tests stub `RESTAURANT_TIME_ZONE` to Tokyo with a fixed instant, so the machine's
  zone cannot pass them.
- **`/account`:** removed in `eed1091` (criterion 15's green), as planned.

### After the code review of criteria 8–16 (reviewer B: approve, with rulings)

- **Privacy:** the greeting examples in the plan used an address that mirrored a real person's
  name. The unpushed commit was amended (`1359a66` → `2783450`) with neutral examples
  (`sam.lee2@example.com`, `ann@example.com`, `123@example.com`); only neutral examples appear in
  tests, commit bodies, and the evidence notes.
- **Rulings and nits:** the error replaces the hint and focus moves to the waiting heading after a
  join (test first: `d1725f5`, then `27467a5`); headings in the 540 px text column with only the
  form at 420 px, and `lg:grid-rows-[auto_1fr]` on the status grid (`ffb6057`); the cover colour
  from a token (`ccbf1a5`); the empty untracked `(guest)/account` directory removed.
- **Greeting:** tests first (`7a4ae5d`), then `8d3c038`. The first version of `greetingName` had
  an unreachable `?? ""` fallback that the 90% branch gate caught before the commit (the same
  lesson as #9's `serviceDayFor`); it became one `replace`.
- **Screenshots** after the fixes (join desktop, join error, waiting with the greeting, called,
  outcome; phone and desktop) are in the HW5 evidence folder outside the repo; the replaced
  versions are kept as `*-before.png`.

### Still open

- Done: plan.md v5 (§2.3 join, cancel, actions, time-zone reader; §2.5 design tokens) in
  `14d9ac2`. A hand security pass against `docs/claude/security.md` is recorded in the draft
  PR's body (the `security-reviewer` agent arrives with #13).
- Before the PR is marked Ready: VoiceOver on the called change (the automated part of the
  manual check is in the screenshots: widths 360–1280 with no horizontal scroll, keyboard focus,
  reduced motion); `/review-pr` and `security-reviewer` once #13 merges; retarget to `main` after
  #19 merges.
- `npm audit --audit-level=high` fails on a **pre-existing** critical advisory in `cross-spawn`
  7.0.6 (GHSA-ghv9-86vm-4v8m), a dev-only dependency of ESLint that is the same on `main` and on
  `feature/9-queue-schema`; #14 adds no dependency besides user-event. PR #22 (#21) bumps it, so
  the PR's audit job passes once #22 is merged into its base.

### Follow-ups (not #14)

- **Shared test database:** every worktree's integration tests use the same `tablequeue_test`
  database, so two worktrees running at once can truncate each other's rows or block on each
  other's locks (the one timeout during criterion 12's red run). Give each worktree its own test
  database (for example a name derived from the branch), or take a PostgreSQL advisory lock in
  `test/integration-global-setup.ts` so runs queue instead of overlapping.

## Review follow-ups (after the partner's approval at `f73ef47`)

Sources: the partner's four non-blocking review comments on PR #23 (two are in scope here; the
`guestStatus` full-day load and the compare-and-set by id only get a reply, no change) and three
things the partner noticed while running the guest flow (items 3–5). Items 6–8 were found in the
final checks below. `origin/main` (with #13) is merged in
`58d92be`, without conflicts; `npx npm@11.19.1 ci` left the lockfile unchanged.

### Findings

1. **Time zone before the guard** (`actions.ts` `joinAction` and `cancelAction`, `page.tsx`
   `GuestQueue`). Both read `restaurantTimeZone()` first, so with `RESTAURANT_TIME_ZONE` missing a
   signed-out visitor gets a thrown error (500) instead of 401 or the sign-in redirect, and staff
   get it instead of 403. That was a deliberate choice in "Restaurant time zone" above ("fail
   loudly on every request"); PRD §6.2 wins: the denial answer must not depend on configuration.
   A misconfigured deployment still fails loudly for every signed-in guest, and the zone is still
   read before any query.
2. **Error echoes the value** (`time-zone.ts`): `RESTAURANT_TIME_ZONE is not a valid time zone:
<value>` puts raw configuration into logs and error pages (security.md: no secrets in logs;
   a mistyped variable can hold anything). The message keeps the variable's name, drops the value,
   and attaches no `cause` (the `Intl` `RangeError` message contains the value too).
3. **Stale live region after the outcome** — real. Reproduced with a throwaway jsdom test
   (`waiting → called → seated`: the region still holds the called message). Cause:
   `StatusAnnouncer` sets the message only when the status changes **to** `called` and never
   clears it, and it never remounts (by design), so after `seated`, `skipped`, `cancelled`, or the
   join form, a screen-reader user who browses to the region (or a later page read) still hears
   "Your table is ready…".
4. **Prerender error on `/queue` in `next dev`** — real, on every request (seen signed out):
   `Error: Route "/queue": Next.js encountered the unstable value crypto.getRandomValues() while
prerendering … Learn more: https://nextjs.org/docs/messages/blocking-prerender-crypto`, at
   `<GuestQueue />`. Cause: with `partialPrefetching: true`, the App Shell render resolves
   `headers()` and `cookies()` (Next docs, `02-guides/optimizing-prefetching.md` "Include session
   data in the shell"). `auth()` awaits `headers()` and then runs Auth.js's session action, whose
   `init` makes a new CSRF token with `randomString(32)` → `crypto.getRandomValues()`
   (`@auth/core/lib/actions/callback/oauth/csrf-token.js`) whenever the request has no CSRF
   cookie. That is every request in this app, signed in or not: sign-in and sign-out run through
   server actions, whose `signIn` / `signOut` pass `skipCSRFCheck` (`next-auth/lib/actions.js`),
   so no CSRF cookie is minted there; `auth()` in a server component drops the `Set-Cookie` of
   its own session call; and nothing calls `/api/auth/*` from the browser (no
   `SessionProvider`). Synchronous randomness inside a prerender is the error (`02-guides/building.md`). Fix
   from the error's own `[dynamic]` option and `03-api-reference/04-functions/connection.md`:
   `await connection()` before `auth()`. Not `io()`, although `04-functions/io.md` says to prefer
   it under Cache Components: the two behave the same outside a cache scope, and io.md keeps
   `connection()` for code that must wait for a real user request, which reading the session
   and its CSRF cookie is. Checked with a temporary edit (reverted): the error is
   gone on repeated requests and `/queue` still answers 200. The guest section is per request and
   per guest anyway, so leaving it out of the App Shell loses nothing.
5. **bcrypt tests time out at 5000 ms on a slower machine** (`password.test.ts`). bcryptjs is
   pure JavaScript; one cost-12 hash takes ~220 ms here. "Salts each hash" does two hashes and
   "verifies …" does one hash and two compares, so with the whole unit suite running in parallel
   workers on a slower machine they pass Vitest's 5 s default. Not a bug in the code: the cost 12
   is the point (the first test asserts `$2…$12$`).

### Plan

Test-first, one red (tests only) and one green (code only) per item; self-check before every
commit plus `npm run test:integration` (auth is touched) and `npm run test:coverage` for greens.

| #   | Red (tests only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Green (code only)                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2   | `time-zone.test.ts`, under the "**Today:**" criterion `describe`: for an invalid value (`Mars/Olympus`) the error names the variable, its message does not contain the value, and it has no `cause`. Expected red: the message contains `Mars/Olympus` (the `cause` part already passes: a bare `catch`; it stays as a guard)                                                                                                                                                                     | The message becomes `RESTAURANT_TIME_ZONE is not a valid time zone` (no value)                                                                                                                                                                |
| 1   | `actions.test.ts` and `page.test.tsx`, under the "**Access:**" criterion `describe`: with `RESTAURANT_TIME_ZONE` unset, each action answers a signed-out visitor with 401 and staff with 403 and calls no service; the page redirects a signed-out visitor to `/sign-in` and staff to `/forbidden`. Expected red: `Error: RESTAURANT_TIME_ZONE is not set` thrown instead                                                                                                                         | Move `restaurantTimeZone()` after the guard (actions: after `requireGuest`; page: after `guardPage`), still before `new Date()` and the service call; comments updated                                                                        |
| 1   | Pin, same `describe`s (expected first-run pass after that green): a signed-in guest with the setting unset gets an error naming `RESTAURANT_TIME_ZONE`, and `joinQueue` / `cancelEntry` / `guestStatus` are not called. Mutants, each in the working tree only: (a) a `"UTC"` fallback when `restaurantTimeZone()` throws, in `joinAction`, `cancelAction`, and the page; (b) the service call moved before `restaurantTimeZone()`, in `joinAction`, `cancelAction`, and the page (`guestStatus`) | —                                                                                                                                                                                                                                             |
| 3   | Under the "**Called:**" criterion `describe` (the announcer's behaviour) in `status-announcer.test.tsx`: after `waiting → called`, a change to `seated`, `skipped`, `cancelled`, or `null` empties the same region. In `guest-queue-view.test.tsx`, under "**Outcome:**": rerender the view `called → seated` → the one region is empty. Expected red: the region still holds the called message                                                                                                  | In `StatusAnnouncer`, a status change to anything other than `called` sets the message to `""`; the doc comment says so                                                                                                                       |
| 3b  | Only after the owner decides (open question below), as its own red/green pair: announce `copy.outcome[status]` on a live change to `seated`, `skipped`, or `cancelled`                                                                                                                                                                                                                                                                                                                            | —                                                                                                                                                                                                                                             |
| 4   | `page.test.tsx`, a `describe` outside the criteria (no criterion names prerendering): "keeps the guest section out of every prerender: `connection()` before the session is read", with `next/server` mocked and `invocationCallOrder` (`connection` before `auth`). Expected red: `connection` not called. This is only a unit-level proxy; the evidence is the `next dev` log                                                                                                                   | `await connection()` first in `GuestQueue`, with a comment naming the Auth.js CSRF token and why not `io()`. Then `next dev` by hand: no prerender error on `/queue`, signed out and signed in (log in the evidence folder), and `next build` |
| 5   | No criterion and no red: not a behaviour change. `test(auth)`: the `describe` gets `{ timeout: BCRYPT_TEST_TIMEOUT_MS }` (30 000 ms, ~45× one hash here) with a comment on why                                                                                                                                                                                                                                                                                                                    | —                                                                                                                                                                                                                                             |

Rejected for 5: a lower bcrypt cost in tests (the first test asserts cost 12, and a test-only cost
switch would be code that exists only for tests); a global `testTimeout` (it would also hide a
slow or hanging test elsewhere); `--retry` (hides the cause).

Then `docs(plan)`: plan.md's Status line and change log (v6), §2.3 "Actions" (`requireGuest`
first, then `restaurantTimeZone()`, before any service call; the "only `restaurantTimeZone()`
runs earlier" clause goes) and "Restaurant time zone" (the error names the variable, never the
value); the "Restaurant time zone" bullet above gets a note that the fail-loudly-for-everyone
choice was reversed here; "For #15" gets: guard before the time zone, and `await connection()`
before `auth()` in any page that reads the session (not `io()`). The PR #23 body lists the
commits per item, so the owner can answer the partner's two comments with `Fixed in <sha>`.
Then `next build`, `/review-pr` and the
`security-reviewer` agent on the full #23 diff against `main`, outputs saved outside the repo.

### Open question for the reviewer

Item 3 could also **announce** the outcome (`copy.outcome[status]`) when the entry turns
`seated` or `skipped` (PRD §6.4: "status changes are announced to screen readers"; US-03 names
only the called change). The plan above only clears the region, which is the bug that was seen;
announcing outcomes is new behaviour and new spoken copy for the owner to decide, so it is left
out unless the reviewer rules otherwise.

### Plan review (follow-ups): reviewer B, approve

No blocking findings. The nits are folded in above: why `connection()` and not `io()`; mutant (b)
for `cancelAction` and the page too; the criterion `describe` for each test (items 4 and 5 map to
none); the `cause` check passes already; plan.md's Status line and change log; why "signed in or
not" holds although the token is minted only without a CSRF cookie. Open question: B recommends
announcing the outcome (PRD §6.4, WCAG 2.2 SC 4.1.3; the text is the visible `copy.outcome`);
the owner has not decided, so 3b waits and is built last.

### Owner's decision (item 3b) and the follow-up commits

The owner chose to **announce** the outcome: after `seated`, `skipped`, or `cancelled` the
region drops the called message and says the outcome line the page already shows
(`copy.outcome`, no new copy); nothing on page open, and empty again after a new join. Built as
its own red/green pair after the clear step.

| Item                                | Red                           | Green     | Other                                 |
| ----------------------------------- | ----------------------------- | --------- | ------------------------------------- |
| 2 Time-zone error without the value | `bad7c60`                     | `62ac3e2` |                                       |
| 1 Guard before the time zone        | `b60ff71`                     | `63393e5` | pin `c2b2db0` (six mutants, all fail) |
| 3 Clear the region after called     | `6dc3a4c`                     | `41bf9b7` |                                       |
| 3b Announce the outcome             | `aef1a95`, test fix `06e656e` | `5257adb` |                                       |
| 4 `connection()` before `auth()`    | `3160727`                     | `473fd00` |                                       |
| 5 bcrypt tests' own 30 s limit      |                               |           | `ebaa7c3`                             |

- **3b test fix.** 6dc3a4c's view test found the seated line with `getByText`, which also matched
  the region once it announced the outcome. It now ignores the `role="status"` region; it was run
  against the pre-green code (passes; only aef1a95's four announcement tests fail) and committed
  alone before the green.
- **Integration flake.** One `test:integration` run while preparing item 5 failed five tests in
  files this work does not touch (sign-in, registration, join); the rerun passed 69/69. Same
  cause as the follow-up below: the shared `tablequeue_test` database.

### Final checks (Phase 2) and what they found

- **Browser walk** (Playwright driving Chrome, 375 px and 1280 px, in `next dev` and in
  `next build && next start`, on a throwaway local database): register, sign in again, a refused
  join (`abc`, `21`, and a second tab's join → `already_in_queue`), waiting with 3, 2, 1 parties
  ahead and "You're next.", called, seated, skipped, another guest leaving, leaving from waiting
  and from called, a stale Leave (`conflict`), sign-out and the sign-in redirect. Staff actions
  (#15 is not built) were applied as the same compare-and-set `UPDATE`s. After every change the
  `role="status"` region held the expected text: empty while waiting, the called message, then
  the outcome. Browser console and both server logs: no errors or warnings. Screenshots, logs,
  and the script are in the HW5 evidence folder outside the repo (`hw5-evidence/14-final-review/`).
- **6. Refused-Leave message lost (the walk).** A stale Leave correctly answered `conflict`, but
  the refresh after it swapped the waiting screen for the called one, and the message lived in
  the waiting screen's form, so it never showed in the real app; the reverse case kept an old
  entry's message on a new active entry. `ActiveEntry`, keyed by the entry id, now owns the Leave
  result: red `a01e36d`, green `cc21743` (without the key, the new-entry test fails).
- **7. Cancel lookup not scoped to the restaurant** (`security-reviewer`, non-blocking): red
  `962b4f1`, green `d311405`.
- **8. Client state across a change of guest in one tab** (`security-reviewer`, non-blocking: a
  shared device, another tab signs in as someone else, the poll re-renders): the view is keyed by
  the session's guest. Red `9575cc2`, green `da9e217` (which also fixes the page's guard
  comment, a `/review-pr` nit).
- **`/review-pr`** (a fresh session that did not write the PR, on the local head `cc21743`):
  approve, 0 blocking, 5 non-blocking. The two comment fixes are in `da9e217` and `220c803`;
  the plan records and the long line in plan.md are fixed here; the PR body is rewritten before
  the push. The remaining item goes to the owner's VoiceOver check: in the stale-Leave case the
  `role="alert"` conflict message and the polite status region ("Your table is ready…") change
  in the same render, and some screen readers drop the polite one.
- **`security-reviewer`**: no blocking findings; items 7 and 8 above, and the compare-and-set
  by id only (out of scope: a reply, no change).
- **Flakiness:** unit and integration suites run serially (`--maxWorkers=1`) and in parallel,
  each also under CPU load (16 busy processes on 8 cores): all pass (unit 382, integration 69,
  before items 7–8). Two integration runs failed in files this work does not touch while another
  worktree was running its suite on the shared `tablequeue_test`; seen live in
  `pg_stat_activity`. Later runs used this worktree's own test database through
  `TEST_DATABASE_URL` (the follow-up below, now seen twice).
