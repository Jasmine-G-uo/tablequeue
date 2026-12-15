# CLAUDE.md

Guidance for Claude Code in this repository. This file stays short; detailed rules live in the
imported files below and load with it.

## Project

TableQueue is a digital waitlist for one restaurant: guests register, join the queue, see how many
parties are ahead, and cancel; staff call the next party and mark it seated or skipped.

**Stack:** Next.js 16 (App Router, `src/`) · TypeScript (strict) · Tailwind 4 · PostgreSQL ·
Auth.js · Vitest · Vercel. Node 24 (`.nvmrc`).

## Context (imported)

- Product spec — user stories, state machine, non-functional requirements: @docs/PRD.md
- Architecture and delivery plan: @docs/plan.md
- Architecture decisions and their reasons: @docs/claude/architecture.md
- Coding and git conventions: @docs/claude/conventions.md
- Testing strategy (TDD is mandatory): @docs/claude/testing.md
- Team workflow (sprints, issues, branches, PRs, review): @docs/claude/workflow.md
- Security rules, OWASP Top 10, Definition of Done: @docs/claude/security.md
- Context management (`/clear`, `/compact`, `--continue`, subagents): @docs/claude/context-management.md
- Auto-memory versus the repository docs, and what goes where: @docs/claude/memory.md
- Next.js 16 agent rules (maintained by `next dev`): @AGENTS.md

## Commands

```bash
npm run dev                # dev server (also regenerates AGENTS.md)
npm run build
npm run lint               # ESLint (next core-web-vitals + typescript + prettier)
npm run format             # Prettier write; format:check to verify
npm run typecheck          # next typegen && tsc --noEmit (typegen must run first)
npm test                   # Vitest "unit" project
npm run test:integration   # Vitest "integration" project (real PostgreSQL)
npm run test:coverage      # unit + integration, one v8 report over src/lib/** (needs the test database)
npm run test:e2e           # Playwright guest + staff flow on the built app (build, migrate, seed-staff first)
npx vitest run --project unit src/lib/queue/queue.test.ts   # one file
npx vitest run --project unit -t "name of the test"         # one test
```

## Validate your own work

Before every commit, run and read the output of:

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

Add `npm run test:integration` for database or auth changes. Never report something as done
without this passing.

## Deployment

Vercel deploys a preview for every PR and production on every merge to `main`. The build runs
`npm run vercel-build`, which migrates that environment's Neon database (the production branch,
or the PR's own `preview/<branch>` branch) through `DATABASE_URL_UNPOOLED`, then runs
`next build`. A failed migration fails the deploy. A preview build stopped by the preview guard
is redeployed once. Migrations must stay backward compatible with the code already running
(Instant Rollback does not undo them), and an applied migration is never edited: add a new one.
A PR that adds an env var lists it in the PR body and in `.env.example`; the owner adds it in
Vercel (Preview and Production) before merge.

## How we work

Every change starts from a GitHub issue whose acceptance criteria are the failing tests. One
branch per issue → Explore → Plan (committed to `docs/plans/`) → test-first implementation →
PR with AI disclosure → green CI → partner review → merge commit. Details in `workflow.md` and
`testing.md`.

- Build an issue test-first with `/tdd-issue <n>`, or `/tdd-issue <n> <k>` to stop after
  criterion k (`.claude/skills/tdd-issue/`; it stops before push/PR). Two MCP servers are set up
  in `docs/claude/mcp.md`: the read-only database (`tablequeue-db`) and a browser
  (`playwright`), for walking a flow in the running app and writing the #17 end-to-end test.
- Review a PR with `/review-pr <n>` (C.L.E.A.R., v2; posts only after the human confirms) in a
  session that did not write it. It reads the PR head, not the working tree, builds on the
  reviews already on the PR, and asks the read-only `security-reviewer` agent
  (`.claude/agents/`) for the Risk section. Hooks run on their own: Prettier formats each file
  you edit or write, and the Stop hook runs `npm test` and sends failures back once per turn
  (only reports after a `[red]` commit). CI adds an advisory AI review comment once per PR
  (`claude-review.yml`, Sonnet); request another with
  `gh workflow run claude-review.yml -f pr_number=<n>`.

## Do

- Read the issue's acceptance criteria and the matching PRD section before touching code.
- Write the failing test first; keep the red commit with its failing output.
- Keep domain code pure; pass `now` and the service day in.
- Check `node_modules/next/dist/docs/` before using a Next.js API from memory.
- Write decisions into the plan or docs as you make them.
- Stage files by name and keep each commit to one logical step.
- Push feature branches and open PRs as part of the workflow; ask before anything irreversible
  (merging, deleting branches, changing repo settings, posting outside GitHub).

## Don't

- Don't `git add -A`, `git add .`, `git commit -a`, force-push, or push to `main`.
- Don't read or print real `.env` files or secrets; add new variables to `.env.example` instead.
- Don't skip, weaken, or delete a test or CI check to get green.
- Don't trust a client-supplied user or entry id; take ownership from the session.
- Don't build SQL by string concatenation.
- Don't add features beyond the issue (multi-restaurant, notifications, ETAs are non-goals).
- Don't self-approve or merge without the partner's review.

## Key invariants

- Queue states: `waiting → called → seated | skipped`; the owning guest may cancel from `waiting`
  or `called`. Ordering is always by queue `number`, never `joinedAt`.
- An entry is **active** only if `waiting`/`called` **and** on today's service day; leftover
  entries from earlier days are expired and cannot transition.
- Domain functions in `src/lib/queue/` are pure and return `Result<T>` / `QueueError`.
- User ids are string UUIDs; roles are exactly `"guest" | "staff"`.
- Ownership always comes from the session, never from a client-supplied id.

## Security (OWASP Top 10; all ten rows and CSRF in [security.md](docs/claude/security.md))

- **A01 access:** role checks in every server action and route handler; ownership from the session.
- **A03 injection:** parameterized SQL only; every request body is validated before use.
- **A02/A05/A07 auth:** salted hashes, sign-in lockout, 8 h sessions, no secrets in repo or logs.
- **Gates:** `npm audit` (A06), secret scanning (A05), `npm ci` and branch protection (A08).
