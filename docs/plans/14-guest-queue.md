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
