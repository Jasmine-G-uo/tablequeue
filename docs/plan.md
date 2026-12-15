# TableQueue — Architecture and Delivery Plan

- Status: v7 (end of Sprint 2) — v2 revised after [independent review](reviews/plan-review.md); v3 settles the queue-domain interface (#3); v4 records the queue-service errors and HTTP mapping (#9); v5 records the guest join and cancel rules and the design tokens (#14); v6 records the #14 review follow-ups (guard before the time zone, request-time session reads, outcome announcements); v7 records the Sprint 2 issues and what each sprint delivered (§3)
- Spec: [PRD.md](PRD.md)
- Last updated: 2026-12-14

## 1. Approach

A single Next.js (App Router) application deployed on Vercel, backed by PostgreSQL. Business rules
live in a **pure TypeScript domain module** with no I/O, so they can be built test-first and reused
by both the guest and staff sides. Everything that touches the database, the session, or the
network is a thin layer around that core.

Alternatives considered:

| Option                                        | Trade-off                                                        | Decision                                         |
| --------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| Rules inside route handlers / server actions  | Fastest to start; rules get duplicated and are hard to unit-test | Rejected                                         |
| Rules in SQL (constraints + stored functions) | Strong consistency; hard to TDD and to review                    | Partly used: uniqueness and compare-and-set only |
| Pure domain module + thin persistence layer   | Fast unit tests, one source of truth, DB used for atomicity      | **Chosen**                                       |

## 2. Modules

Each module can be developed and tested on its own branch. Arrows show "depends on".

```
guest-ui ─┐                ┌─▶ queue-domain (pure, no imports from other modules)
          ├─▶ queue-service┤
staff-ui ─┘        │       └─▶ db
                   └──────────▶ auth ──▶ db
```

| Module            | Location                           | Responsibility                                                                                              | Tests                       |
| ----------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------- |
| **db**            | `src/lib/db/`, `db/migrations/`    | Connection pool, migrations (`npm run db:migrate`), staff seed script                                       | integration                 |
| **auth**          | `src/lib/auth/`, `src/app/(auth)/` | Registration, sign-in/out (Auth.js Credentials), hashing, throttling, `requireGuest` / `requireStaff`       | unit + integration          |
| **queue-domain**  | `src/lib/queue/`                   | Pure rules: service day, numbering, ordering, parties ahead, call-next selection, state machine, validation | unit (TDD)                  |
| **queue-service** | `src/lib/queue-service/`           | Transactions, compare-and-set transitions, ownership from the session, maps session → domain `Actor`        | integration (real Postgres) |
| **guest-ui**      | `src/app/(guest)/`                 | Join form, status page with 10 s refresh, cancel button                                                     | component + E2E             |
| **staff-ui**      | `src/app/staff/`                   | Queue list, call next, seat, skip                                                                           | component + E2E             |

### 2.1 Shared conventions (agreed in #1 so #2 and #3 stay independent)

- User ids are **string UUIDs**; role literals are exactly `"guest" | "staff"`.
- queue-domain defines its **own** structural `Actor` type and never imports from auth. The
  queue-service maps the Auth.js session onto it.
- Times are `Date`; the service day is an ISO date string (`"2026-11-20"`).
- Coverage thresholds in `vitest.config.mts` are one line per module glob, so branches merge
  without conflicts.

### 2.2 queue-domain interface (settled in #3)

The draft in v2 was settled test-first in #3; this is the implemented shape
(`src/lib/queue/queue.ts`). Changes from the draft are listed in
[plans/3-queue-domain.md](plans/3-queue-domain.md).

```ts
type QueueStatus = "waiting" | "called" | "seated" | "skipped" | "cancelled";
type Actor = { role: "guest" | "staff"; userId: string };

interface QueueEntry {
  id: string;
  restaurantId: string;
  guestId: string;
  partySize: number;
  serviceDay: string; // ISO date in the restaurant's time zone
  number: number; // unique per (restaurant, serviceDay), starts at 1
  status: QueueStatus;
  joinedAt: Date;
  statusChangedAt: Date;
}

type QueueError =
  | { code: "invalid_party_size" }
  | { code: "already_in_queue"; entry: QueueEntry }
  | { code: "invalid_transition"; from: QueueStatus; to: QueueStatus }
  | { code: "not_found" }
  | { code: "forbidden" }
  | { code: "queue_empty" };
type Result<T> = { ok: true; value: T } | { ok: false; error: QueueError };

validatePartySize(input: unknown): Result<number>;
nextQueueNumber(entries: QueueEntry[], serviceDay: string, restaurantId?: string): number; // max(number of that day, any status) + 1
canJoin(entries: QueueEntry[], guestId: string, serviceDay: string): Result<void>;
activeQueue(entries: QueueEntry[], serviceDay: string): QueueEntry[]; // waiting+called, by number
partiesAhead(entries: QueueEntry[], entryId: string, serviceDay: string): number | null;
callNext(entries: QueueEntry[], actor: Actor, now: Date, serviceDay: string): Result<QueueEntry>;
transition(entry: QueueEntry, to: QueueStatus, actor: Actor, now: Date, serviceDay: string): Result<QueueEntry>;
```

- The list-based functions filter by service day **inside** the domain, so the midnight boundary
  and leftover entries (PRD §4.1) are unit-tested there.
- Ordering is always by `number`, never by `joinedAt`.
- `activeQueue` feeds both the staff list and `partiesAhead`, so the two views cannot disagree.
- `partiesAhead` returns `null` for any entry that is not active and `waiting`.
- An entry is active (internal `isActive`) when it is `waiting`/`called` on the given service day.
- `transition` checks in this order: role (`forbidden`), ownership for guests (`not_found`), then
  expiry and the status table (`invalid_transition`), so a refusal never reveals another guest's
  entry.
- `serviceDayFor(now, timeZone)` moved to queue-service: no #3 criterion needs it, and it is the
  only function that reads a time zone. Its midnight, UTC-vs-local, and DST tests are criteria of
  #9.
- Callers pass one restaurant's entries (AD-2). Only `nextQueueNumber` takes an optional
  `restaurantId`, because only its criterion names the restaurant ("unique per restaurant and
  service day"); the other list functions do not filter by restaurant.

### 2.3 Consistency rules (queue-service)

- **Numbering:** a per-day counter row keyed by a primary key on `(restaurant_id, service_day)`,
  `INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES (…, 1)
ON CONFLICT (restaurant_id, service_day) DO UPDATE SET last_number = queue_counters.last_number + 1
RETURNING last_number`, so the first join of a day is serialized too. A unique index on
  `(restaurant_id, service_day, number)` is the backstop.
- **One active entry:** a partial unique index `queue_entries_one_active_per_guest` on
  `(restaurant_id, guest_id, service_day) WHERE status IN ('waiting','called')`. A `23505` is
  mapped by constraint name: only a violation of this index means `already_in_queue` (never a
  500). The number backstop `queue_entries_number_key` also raises `23505`; a clash there means
  the counter row is out of step with the entries, a bug rather than a guest error, so it is
  rethrown and surfaces as a server error, never as `already_in_queue`.
- **Every transition** (call, seat, skip, cancel) is a compare-and-set:
  `UPDATE … SET status = $to WHERE id = $id AND status = $from RETURNING *`. Zero rows → `conflict`.
- **Call next:** `SELECT … WHERE status = 'waiting' AND service_day = $today ORDER BY number
LIMIT 1 FOR UPDATE SKIP LOCKED`, then the compare-and-set above, in one transaction. A
  concurrent caller skips the locked row and takes the next one.
- **Ownership:** guest actions look up the entry by `guest_id = session.userId`; a client-supplied
  id is never trusted.
- **Driver:** the database client must support interactive transactions (a `pg` pool or Neon's
  WebSocket `Pool`, not the HTTP `neon()` driver).
- **Service errors** (`src/lib/queue-service/errors.ts`, #9): queue-service returns
  `ServiceResult<T>`, whose `ServiceError` is a domain `QueueError`, `{ code: "conflict" }`, or
  `{ code: "unauthenticated" }`. `compareAndSetStatus` (zero rows → `conflict`), `loadQueue`,
  and the `QUEUE_ENTRY_COLUMNS` select list live in `entries.ts`; `RESTAURANT_ID` in
  `restaurant.ts`; `serviceDayFor` in `service-day.ts`.
- **HTTP mapping** (`src/lib/queue-service/http.ts`, #9): `unauthenticated` → 401,
  `forbidden` → 403, `not_found` → 404, `invalid_transition` and `conflict` → 409,
  `invalid_party_size` → 400 with field codes (`{ partySize: "invalid_party_size" }`).
  PRD §6.2 does not list `already_in_queue` or `queue_empty`; both map to **409**: the request
  is well-formed and allowed, but conflicts with the current state of the queue (the guest
  already holds an active entry; nothing is waiting). `already_in_queue` returns the guest's
  own entry. 400 stays for malformed input and 404 for entries the caller may not see.
- **Join** (`src/lib/queue-service/guest.ts`, #14): one transaction runs the domain `canJoin` on
  the guest's own entries of the day, then the counter upsert above, then the insert. A `23505`
  on `queue_entries_one_active_per_guest` is caught **outside** the transaction (inside it, any
  query would fail with `25P02`); the guest's active entry is reloaded and returned as
  `already_in_queue`, or `conflict` if it has already left `waiting`/`called`. Any other error,
  including a `23505` on `queue_entries_number_key`, is rethrown. The form's party size is
  converted once at the boundary (1–2 digits → number, anything else unchanged) and
  `validatePartySize` decides.
- **Cancel** (#14): the entry is looked up by id **and** `guest_id = session` **and** this
  restaurant (a malformed or foreign id is `not_found`). The form also sends `expectedStatus`, the
  status the guest was shown: if it is a valid status and differs from the row, the result is
  `conflict`; then the domain `transition` and the compare-and-set run as usual. So
  `invalid_transition` comes back only when `expectedStatus` is absent or equal to the row's status,
  and a lost race is `conflict` in every order. The token can only turn a would-be success into
  `conflict`; it is never an authorization input.
- **Actions** (#14): every guest server action calls `requireGuest` first, before anything else
  runs, so the 401 / 403 answer (PRD §6.2) never depends on configuration; then
  `restaurantTimeZone()`, before any service call. It takes the guest id from the session and
  calls `refresh()` after every service call (success or error), so a refused join or cancel
  re-renders the page with the guest's current entry.
- **Restaurant time zone** (`src/lib/queue-service/time-zone.ts`, #14): `restaurantTimeZone()`
  reads `RESTAURANT_TIME_ZONE` and throws an error naming the variable when it is missing, empty,
  or not accepted by `Intl.DateTimeFormat`; the message never repeats the value. Pages and
  actions call it right after the guard and before anything that depends on "today"; the staff
  side (#15) imports the same reader.
- **Session reads are request-time only** (#14): a page that calls `auth()` awaits
  `connection()` first. With `partialPrefetching`, the App Shell render resolves `headers()`,
  and Auth.js then mints a CSRF token with `crypto.getRandomValues()`, which Next 16 rejects in
  a prerender. `connection()` rather than `io()`: the session needs a real request.

### 2.4 Test setup

| Project       | Environment                                     | What runs there                                            |
| ------------- | ----------------------------------------------- | ---------------------------------------------------------- |
| `unit`        | node (component tests opt in to jsdom per file) | domain, auth helpers, components                           |
| `integration` | node, real PostgreSQL                           | migrations, auth flows, queue-service including race tests |

- Integration tests use a `globalSetup` that migrates a throwaway database (added in #2).
- Race tests open two pooled connections and fire both requests with `Promise.all`.
- CI runs integration tests against a `postgres:17` service container (#1).
- queue-domain gates at ≥70% coverage (course minimum) and aims for ~90% branches, with a table
  test over every status × target × role combination.

### 2.5 Design tokens and shared UI (#14)

The owner-approved guest design (#14) defines tokens that the staff page (#15) reuses.

- **Tokens live in one place**, `src/app/globals.css`, and are exposed to Tailwind with
  `@theme inline` under semantic names: `surface`, `ink`, `ink-muted`, `focus`, `error`,
  `accent`, `on-accent`, `pill`, `on-pill`, `field`, `ring-track`, and `ring-arc`. One more,
  `--called-cover`, is a plain CSS variable on the `called` surface, used only by the
  `.called-cover` rule (the called moment); it is not exposed to Tailwind.
- **Surfaces:** a `data-surface` attribute on a page's full-height wrapper picks the values:
  `page` (forms and outcomes), `waiting`, and `called`. `ink`, `focus`, and `error` change per
  surface, so focus rings and errors keep their contrast on every background. Light mode only.
- **Font:** Schibsted Grotesk through `next/font` (`src/app/fonts.ts`), as `--font-sans`.
- **Shared components:** `PhoneShell` (`src/components/phone-shell.tsx`: the wrapper, the header
  with the brand, an optional greeting, and the "Sign out" pill, and the content area; each page
  renders it, not a layout, so the page decides the surface), the class names in
  `src/components/ui.ts`, and `StatusAnnouncer` (`src/components/status-announcer.tsx`, one
  `role="status"` region that never remounts; on a live status change it says the called
  message, or an optional outcome message, and is empty otherwise; nothing on page open).
- **Motion:** only inside `prefers-reduced-motion: no-preference`.

## 3. Delivery

### 3.1 Sprint 1 (HW4 scope)

All four issues are done. The review and retrospective are in
[process/sprint-1.md](process/sprint-1.md).

| Issue | Title                                                       | Module(s)    | Branch                   | Depends on | Status    |
| ----- | ----------------------------------------------------------- | ------------ | ------------------------ | ---------- | --------- |
| #1    | Set up project spec, Claude Code rules, permissions, and CI | —            | `chore/1-project-setup`  | —          | Done (#5) |
| #2    | Guest registration and sign-in                              | db, auth     | `feature/2-auth`         | #1         | Done (#6) |
| #3    | Queue domain logic (TDD)                                    | queue-domain | `feature/3-queue-domain` | #1         | Done (#7) |
| #4    | HW4 session log and reflection                              | docs         | `docs/4-hw4-reflection`  | #1         | Done (#8) |

#2 and #3 share only the conventions in §2.1 and can be developed in parallel.

### 3.2 Sprint 2

Owners, points, the order of work, file ownership, the review, and the retrospective are in
[process/sprint-2.md](process/sprint-2.md). Status is as of 2026-12-14; the numbers in
parentheses are the pull requests.

| Issue | Title                                                                     | Module(s)                                | Branch                                           | Depends on                 | Status                                                                                                                        |
| ----- | ------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| #12   | HW5: `/tdd-issue` skill (v1 → v2) and PostgreSQL MCP                      | tooling                                  | `chore/12-tdd-skill-v1`, `chore/12-tdd-skill-v2` | —                          | Done (#18, #20)                                                                                                               |
| #9    | Queue schema, service day, and shared queue helpers                       | db, queue-service                        | `feature/9-queue-schema`                         | #12 pull request 1         | Done (#19)                                                                                                                    |
| #13   | Claude Code quality tools: review skill, hooks, security agent, AI review | tooling, CI                              | `chore/13-claude-quality-tools`                  | —                          | Done (#27)                                                                                                                    |
| #14   | Guest joins, follows, and cancels a queue entry                           | queue-service, guest-ui                  | `feature/14-guest-queue`                         | #9; pull request after #13 | Done (#23)                                                                                                                    |
| #15   | Staff runs the queue                                                      | db (staff seed), queue-service, staff-ui | `feature/15-staff-queue`                         | #9; pull request after #13 | Done (#41)                                                                                                                    |
| #16   | Deploy to Vercel with Neon PostgreSQL                                     | db, deployment                           | `chore/16-deploy`                                | production check: #14, #15 | Open: #24 and #30 merged and the production staff seed run; the production hand check and the secret-scanning evidence remain |
| #17   | E2E test in CI, merged coverage, and README                               | CI, docs                                 | `chore/17-e2e-coverage-readme`                   | #14, #15                   | Done (#44, #45)                                                                                                               |
| #11   | Sprint records                                                            | docs                                     | `docs/11-*` (one branch per pull request)        | —                          | #31 and #32 merged; closes with the Sprint 2 records pull request                                                             |
| #21   | Fix critical cross-spawn advisory failing the dependency audit            | dependencies                             | `chore/21-audit-fix`                             | —                          | Done (#22)                                                                                                                    |
| #25   | Lockfile entries without resolved/integrity                               | dependencies                             | `chore/25-lockfile-integrity`                    | —                          | Done (#43)                                                                                                                    |
| #28   | HW5: `/review-pr` v1 → v2 and Playwright MCP                              | tooling                                  | `chore/28-review-pr-v2`                          | #13                        | Done (#29)                                                                                                                    |
| #33   | Run the CI AI review on Sonnet, once per PR                               | CI                                       | `chore/33-ci-review-once-sonnet`                 | #13                        | Done (#37)                                                                                                                    |
| #34   | Property-based tests for the queue domain with fast-check                 | queue-domain (tests)                     | `chore/34-property-tests`                        | —                          | Done (#39)                                                                                                                    |
| #35   | Mutation testing for the queue domain with Stryker                        | queue-domain (tests)                     | `chore/35-mutation-testing`                      | —                          | Done (#40)                                                                                                                    |
| #36   | Document auto-memory use and summarize OWASP in CLAUDE.md                 | docs                                     | `docs/36-auto-memory`                            | —                          | Done (#38)                                                                                                                    |
| #42   | Log refused requests and failed sign-ins (OWASP A09)                      | auth, queue-service                      | `feature/<n>-security-logging`                   | —                          | Open, future work                                                                                                             |

#14 and #15 share only the #9 helpers and were developed in parallel, each in its own worktree.
#10 (integration-test coverage) was folded into #17 and delivered in #44. #26 (the record of how
AI agents were directed) was folded into #11 and delivered in #31.

## 4. Risks

| Risk                                                                      | Mitigation                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js 16 / Auth.js APIs differ from older docs (`middleware` → `proxy`) | Read `node_modules/next/dist/docs/` and installed types first; enforce roles in every server action / route handler, not only in `proxy`                                                                 |
| Auth.js compatibility with Next 16 unproven                               | Spike sign-in first in #2; fall back to a minimal session library if blocked                                                                                                                             |
| Race conditions in join / call next / transitions                         | Counter row, compare-and-set, `SKIP LOCKED`, unique indexes (§2.3); integration race tests                                                                                                               |
| Service-day boundary and leftover entries                                 | Service day computed once from the configured time zone and passed in; leftover entries are unit-tested in the domain (#3); midnight, UTC-vs-local, and DST tests for `serviceDayFor` are criteria of #9 |
| Serverless driver without transactions                                    | Require a pooled driver with interactive transactions (§2.3)                                                                                                                                             |
| IDOR on guest actions                                                     | Ownership from the session only (§2.3); tests for another guest's entry                                                                                                                                  |
| Merge conflicts between parallel branches                                 | Shared config settled in #1; one threshold line per module; lockfile conflicts resolved from `main`                                                                                                      |

## 5. Change log

- **v7 (end of Sprint 2, #11):** §3.1 and §3.2 gain a Status column with each issue's pull
  requests; §3.2 lists the Sprint 2 issues where the backlog list was (first done in #32), adds
  the issues opened during the sprint (#33–#36, and #42 as future work), and records that #10 and
  #26 were folded into #17 and #11.
- **v6 (#14 review follow-ups):** §2.3 "Actions" runs `requireGuest` before
  `restaurantTimeZone()`, the time-zone error never repeats the value, and pages await
  `connection()` before `auth()`; §2.3 "Cancel" also scopes the lookup to the restaurant; §2.5
  `StatusAnnouncer` also announces the outcome (owner's decision) and empties itself otherwise.
- **v5 (#14):** §2.3 records the guest join (the `23505` handling), cancel (session-scoped lookup
  and the `expectedStatus` rule), the actions' `requireGuest` and `refresh()`, and the shared
  restaurant time-zone reader; new §2.5 records the design tokens, surfaces, font, and shared UI
  components that #15 reuses.
- **v4 (#9):** §2.3 records the queue-service `ServiceError` / `ServiceResult`, where
  `compareAndSetStatus`, `loadQueue`, `QUEUE_ENTRY_COLUMNS`, `RESTAURANT_ID`, and `serviceDayFor`
  live, and the error → HTTP mapping, including 409 for `already_in_queue` and `queue_empty`,
  which PRD §6.2 does not list. A `23505` maps to `already_in_queue` only for
  `queue_entries_one_active_per_guest`; a `queue_entries_number_key` clash is a server error.
- **v3 (#3):** §2.2 updated to the interface settled test-first: snake_case error codes matching
  the PRD, `callNext` instead of `selectNextToCall`, `not_found` / `forbidden` instead of
  `NOT_OWNER` / `FORBIDDEN_ROLE`, check order for `transition`, `serviceDayFor` moved to
  queue-service.
- **v2:** addressed the independent review — first-join race (counter row), compare-and-set for
  all transitions and `SKIP LOCKED` for call-next, service day in the domain interface, leftover
  entries, typed `Result`/`QueueError`, ordering by number, shared conventions between #2 and #3,
  test environments and integration setup, platform and security risks.
- **v1:** initial draft.
