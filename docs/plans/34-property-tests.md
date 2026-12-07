# #34 Property-based tests for the queue domain with fast-check

- Issue: #34 · Branch: `chore/34-property-tests` from `main` (`b658aba`) · Module: queue-domain
  (`src/lib/queue/`), tests only
- Spec: PRD §4.1–§4.3, US-02, US-05 · Interface: [plan.md §2.2](../plan.md) · Earlier work:
  [3-queue-domain.md](3-queue-domain.md)
- Built with `/tdd-issue` v2; reviewed by a second Claude session (writer/reviewer) before the PR

## Goal

The queue domain is covered by 166 example-based tests (`queue.test.ts`, #3). This issue adds
property-based tests with fast-check: each rule is checked over many generated queues, so a rule
that holds for the hand-picked examples but not in general is caught, and a failure shrinks to
the smallest counterexample. No domain code changes unless a property finds a real bug.

## Explore findings

_Read-only exploration before any change. Sources: issue #34, `CLAUDE.md` and its imports,
`docs/plan.md` §2.2, `docs/PRD.md` §4, `src/lib/queue/queue.ts` and `queue.test.ts`,
`docs/plans/3-queue-domain.md`, `vitest.config.mts`, `package.json`, the `/tdd-issue` skill, and
the published fast-check 4.11.0 package (type declarations read from its tarball, not installed)._

### What exists today

- **Domain (`src/lib/queue/queue.ts`, 148 lines):** `validatePartySize`, `nextQueueNumber`
  (optional `restaurantId`), `canJoin`, `activeQueue`, `partiesAhead`, `transition`, `callNext`.
  The status table (`NEXT_STATUSES`) and the role per target (`ROLE_FOR`) are data; `isActive`
  is internal. `transition` checks role → ownership → expiry and table. `callNext` checks the
  role itself, then delegates to `transition`. Every function is pure and returns new objects.
- **Tests (`queue.test.ts`, 166 tests):** example tables, including the 75-case status × target
  × actor table. Every test builds entries with ids like `entry-1`, not UUIDs, and one
  restaurant (`"main"`).
- **Coverage:** `src/lib/queue/**` gates at 90% and is at 100% (`queue.ts` is hidden from the
  report because it is fully covered).
- **Unit project:** includes `src/**/*.test.{ts,tsx}` in node, so a new
  `src/lib/queue/queue.property.test.ts` runs under `npm test` with no config change, and the
  coverage `exclude` (`src/**/*.test.{ts,tsx}`) already leaves it out of the counted files.
- **Baseline self-check on `b658aba`:** lint, format:check, typecheck pass; `npm test` 13 files,
  265 tests pass. Three runs of `npm test`: Vitest duration 1.93 s, 1.79 s, 1.76 s (wall 2.40 s,
  2.01 s, 1.97 s). `queue.test.ts` alone: 133 ms. `npm audit --audit-level=high` passes; the
  only finding is one **low** (`minimatch` under `@typescript-eslint`), which this issue does not
  touch.
- **Worktree note:** the worktree tool's `npm install` had rewritten `package-lock.json`; it was
  restored with `git checkout -- package-lock.json` and reinstalled with `npx npm@11.19.1 ci`
  (skill §0.3). The tree is clean.

### fast-check 4.11.0 (checked in the published package)

- `latest` is 4.11.0 (published 2026-11-21); `next` is `5.0.0-beta` (2026-11-27). One runtime
  dependency, `pure-rand ^8.0.0`; MIT; `engines.node >=12.17.0` (we run Node 24); ships ESM and
  CJS with its own types.
- APIs this plan uses: `fc.assert`, `fc.property`, `fc.uniqueArray` with a custom
  `comparator` (two uniqueness rules at once), `fc.shuffledSubarray`, `fc.uuid`, `fc.date`,
  `fc.integer`, `fc.double`, `fc.string`, `fc.object`, `fc.oneof`, `fc.constantFrom`,
  `fc.option`, `fc.record`.
- In 4.x `fc.date()` may generate `Invalid Date` unless `noInvalidDate: true` is passed. The
  default `numRuns` is 100.
