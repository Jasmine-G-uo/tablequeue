# Issue #16: Deploy to Vercel with Neon PostgreSQL

## Explore findings

_Read-only exploration before any change. Sources: issue #16, `CLAUDE.md`, `docs/claude/*.md`,
`docs/plan.md` (AD-4), `scripts/migrate.mjs`, `src/lib/db/pool.ts`, `src/auth.ts`,
`src/lib/auth/config.ts`, `.env.example`, `.github/workflows/ci.yml`, `package.json`,
`next.config.ts`, the installed packages in `node_modules/` (next 16.4.6, next-auth
5.0.0-beta.32 / @auth/core 0.41.3, pg 8.23.1 / pg-connection-string 2.14.1 / pg-pool 3.14.0), the
Neon docs for the Vercel-managed integration, and the Vercel docs on builds, environment
variables and connection pooling._

### What the owner has already set up

- Vercel project `tablequeue`, imported from `Jasmine-G-uo/tablequeue`, production branch `main`,
  production URL <https://tablequeue-ecru.vercel.app/>. Every PR already gets a preview deploy
  and every push to `main` deploys production (criterion 1 is met by the import).
- Vercel env vars: `RESTAURANT_TIME_ZONE` (Production + Preview) and `AUTH_SECRET` (separate
  Sensitive values for Production and Preview).
- Neon is connected through **Vercel Storage** (the Vercel-managed integration), confirmed from
  the owner's Vercel screen: resource `tablequeue-db` (region `iad1`, Free plan, no Better Auth,
  no Realtime), connected for Production + Preview. "Create database branch for deployment" is
  on for Preview only, not Production. The custom prefix is `DATABASE`, which gives the names
  `DATABASE_URL` (pooled, through PgBouncer) and `DATABASE_URL_UNPOOLED` (direct), plus
  `PGHOST` and the rest. "Sensitive" is on, so the values are write-only in Vercel.
- Nothing has been redeployed since the database was connected. The current production
  deployment runs against an empty database with no schema.
- GitHub secret scanning and push protection are enabled. `gh api repos/Jasmine-G-uo/tablequeue`
  returns `secret_scanning: enabled`, `secret_scanning_push_protection: enabled`, and
  `secret_scanning_non_provider_patterns: disabled`. The repository is public.

### What the code does today

- **Migrations:** `scripts/migrate.mjs` applies `db/migrations/*.sql` in order. Each file runs in
  its own transaction and is recorded in `schema_migrations`. The CLI entry reads only
  `DATABASE_URL`, and `npm run db:migrate` adds `--env-file-if-exists=.env.local`. Node's
  `--env-file` does not override variables already set in the environment, so an explicit
  `DATABASE_URL=… npm run db:migrate` wins over `.env.local`. The runner takes no lock, so two
  runs at the same moment can both try the same file. One then fails on the `schema_migrations`
  primary key or on the DDL.
- **Pool:** `src/lib/db/pool.ts` lazily builds one `pg.Pool({ connectionString: DATABASE_URL,
max: 5 })` per server instance. It sets no SSL options and no idle timeout. `src/auth.ts`
  passes `NextAuth` a lazy config function, so the build never opens a connection.
- **Build:** `npm run build` is `next build` and needs no database. The CI `build` job has no
  Postgres service, so the build must stay database-free in CI.
- **CI** sets throwaway `AUTH_SECRET`, `DATABASE_URL`, `TEST_DATABASE_URL`, and
  `RESTAURANT_TIME_ZONE` in the workflow file.
- **`.env.example`** lists `DATABASE_URL`, `TEST_DATABASE_URL`, `AUTH_SECRET`,
  `RESTAURANT_TIME_ZONE`, and `AUTH_TRUST_HOST=true` (for local `next start`).
- There is no `vercel.json`.

### Auth.js on Vercel (installed versions)

- `@auth/core/lib/utils/env.js` `setEnvDefaults` sets
  `trustHost ??= !!(AUTH_URL ?? AUTH_TRUST_HOST ?? VERCEL ?? CF_PAGES ?? NODE_ENV !== "production")`.
  Vercel exposes the system variable `VERCEL=1` at build and at runtime (Vercel docs, "System
  environment variables"), so **no host setting is needed on Vercel**, provided "Automatically
  expose System Environment Variables" stays on in the project settings (the default).
- `AUTH_URL` / `NEXTAUTH_URL` would pin every request to one origin (`next-auth/lib/env.js`
  `reqWithEnvURL`, `createActionURL`). Each preview has its own URL, so `AUTH_URL` must **not**
  be set in Vercel. Credentials sign-in needs no OAuth callback URL.
- The secret comes from `AUTH_SECRET` (also `AUTH_SECRET_1..3` for rotation).
- `buildAuthConfig` uses `useSecureCookies` and the `__Secure-` cookie prefix when
  `NODE_ENV === "production"`. Vercel builds Preview and Production with
  `NODE_ENV=production` over HTTPS, so both get Secure cookies.

### Next.js 16 (bundled docs)

- `node_modules/next/dist/docs/01-app/01-getting-started/17-deploying.md` lists Vercel as a
  verified adapter. Nothing in `next.config.ts` (`cacheComponents`, `partialPrefetching`,
  Turbopack CSS rule) is Vercel-specific.
- `02-guides/environment-variables.md`: variables without `NEXT_PUBLIC_` stay on the server and
  are read at runtime. We have no `NEXT_PUBLIC_` variables, so a value changed in Vercel takes
  effect on the next deploy without code changes.

### Neon through Vercel Storage (Neon docs, "Vercel-Managed Integration")

- With no prefix, the integration injects `DATABASE_URL` (**pooled**, PgBouncer),
  `DATABASE_URL_UNPOOLED` (**direct**), `PGHOST`, `PGHOST_UNPOOLED`, `PGUSER`, `PGDATABASE`,
  `PGPASSWORD`, legacy `POSTGRES_*`, and `NEON_PROJECT_ID`. We use only the first two.
- **Production** uses the integration's dedicated production branch (the Neon default branch
  at creation).
- **Preview:** for each deployment Neon creates, or reuses, a branch named
  `preview/<git-branch>` from the default branch. Its connection variables are "injected via
  webhook at deployment time, overriding preview environment variables for this deployment
  only", and they do not show in the Vercel settings. Neon's own recommended flow is to "run
  migrations in build step so schema matches code", so the injected variables are present
  during the build.
- Preview branches are deleted only when their Vercel deployments are removed (6-month default
  retention), not when the PR closes.
- A preview branch is a **copy of the default branch's data**. If production is the default
  branch, preview code can read a snapshot of production users (emails and password hashes),
  but it cannot write to live data.

### pg against Neon

- Neon connection strings carry `sslmode=require` (and `channel_binding=require`). In
  pg-connection-string 2.14.1, `sslmode=require` is an alias for `verify-full`, which checks the
  certificate and host name. Neon uses a public CA, so it works with no extra SSL options. pg
  prints one `SECURITY WARNING` about the alias per process.
- pg ignores `channel_binding` in the URL. Channel binding is turned on only by the
  `enableChannelBinding: true` client option. Without it, pg authenticates with plain
  SCRAM-SHA-256 over TLS, which Neon accepts.
- **Vercel Fluid compute:** Vercel's guidance for `pg` pools is to create the pool at module
  scope, call `attachDatabasePool(pool)` from `@vercel/functions` so idle clients are released
  before an instance suspends, and use a short idle timeout (about 5 s). The pooled
  `DATABASE_URL` goes through Neon's PgBouncer, which accepts many client connections, so a few
  connections per instance is safe.

### Risks found

1. **Preview isolation fails silently.** If the Neon webhook does not override a preview
   deployment, the Preview environment's static `DATABASE_URL` would be used. If that static
   value points at the production branch, a preview would migrate and write production.
2. **A migration succeeds but `next build` fails.** The database is then ahead of the
   production code. Migrations must stay backward compatible (add, never drop or rename in the
   same deploy).
3. **Concurrent migrations.** Two production builds (two quick merges) or two deploys of one
   preview branch can run `migrate` at the same time.
4. **Previews are not reachable by the partner.** Vercel Authentication protects previews by
   default, and on a Hobby team only the owner can sign in.
5. **Push protection blind spots.** Provider patterns are on and non-provider patterns are off.
   A random `AUTH_SECRET` or a `postgres://` URL with a password may not be detected. The
   `.gitignore` (`.env*`) and Claude's deny rules stay as the other layers.

## Plan

### Decisions

| Topic                    | Decision                                                                                                                                                                                                                                                                                                    | Why                                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| When migrations run      | `vercel.json` sets `"buildCommand": "npm run vercel-build"`; `package.json` gets `"vercel-build": "npm run db:migrate && npm run build"`. Every Production and Preview deploy migrates its own database, then builds.                                                                                       | One committed place, no dashboard override to click. Neon's documented flow runs migrations in the build step. `npm run build` stays database-free, so the CI `build` job is unchanged.                                                                                                                                                   |
| Failure stops the deploy | `migrate.mjs` already exits 1 on any error, so `&&` skips `next build` and the deployment fails. A failed Production build is never promoted, so the previous production deploy stays live.                                                                                                                 | The schema is never behind the code that is served.                                                                                                                                                                                                                                                                                       |
| Which URL migrates       | The `migrate.mjs` CLI entry uses `DATABASE_URL_UNPOOLED`, falling back to `DATABASE_URL`. When `VERCEL` is set and `DATABASE_URL_UNPOOLED` is missing, it refuses to run and the build fails. It logs `migrating <host> (<VERCEL_ENV>)`: the host only, never the user or password.                         | DDL and session-level locks belong on a direct connection, not PgBouncer. Failing closed on Vercel catches a missing Neon connection. The host in the build log is the preview isolation proof. Local and CI runs are unchanged (no unpooled variable, so the fallback applies).                                                          |
| Concurrent migrations    | `migrate()` takes `pg_advisory_lock(<constant>)` after connecting and releases it in `finally`.                                                                                                                                                                                                             | Two quick merges, or two pushes to one PR, can build at the same time. The second run waits, then finds nothing to apply. This works only on a direct connection, which is the row above.                                                                                                                                                 |
| Runtime pool             | `pool.ts` keeps `DATABASE_URL` (pooled) and `max: 5`, adds `idleTimeoutMillis: 5000`, and calls `attachDatabasePool(pool)` from `@vercel/functions` right after creating it. No `ssl` option.                                                                                                               | This follows Vercel's Fluid-compute guidance for `pg`. PgBouncer absorbs many small pools. `sslmode=require` in Neon's URL already gives verified TLS. AD-4 holds: still a `pg` pool with interactive transactions. Before using `attachDatabasePool`, check in the installed package that it does nothing outside Vercel (local, tests). |
| Auth.js host             | No `AUTH_URL` or `AUTH_TRUST_HOST` in Vercel. `VERCEL=1` makes Auth.js trust the host. `.env.example` gets a comment that `AUTH_URL` must stay unset.                                                                                                                                                       | `AUTH_URL` would pin every preview to one origin. Auth.js 0.41.3 already trusts the host on Vercel.                                                                                                                                                                                                                                       |
| Preview isolation guard  | **Proposed (open question 1):** a Preview-only, non-secret Vercel variable `PRODUCTION_DATABASE_HOST`. The migrate CLI refuses to run when `VERCEL_ENV=preview` and the target host equals it.                                                                                                              | This turns risk 1 (webhook override missing) from silent into a failed build. Injection applies to the whole deployment, so a build that passes means the runtime uses the same preview branch.                                                                                                                                           |
| Secrets gate             | `security.md` gains a "Secrets detection gate" section: GitHub secret scanning with push protection blocks a push that contains a detected secret (our equivalent of a pre-commit hook), plus its limits and the layers around it. Screenshot at `docs/claude/img/secret-scanning.png`, added by the owner. | Issue criterion.                                                                                                                                                                                                                                                                                                                          |

### Environment variables

"Secret" is Vercel's current name for what the dashboard used to call Sensitive (write-only
after saving).

| Variable                                              | Local (`.env.local`)                         | CI (workflow `env`)       | Preview (Vercel)                                                      | Production (Vercel)                                   | Type in Vercel                 |
| ----------------------------------------------------- | -------------------------------------------- | ------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------ |
| `DATABASE_URL`                                        | docker compose URL                           | throwaway service URL     | injected per deploy by Neon: pooled URL of `preview/<git-branch>`     | Neon integration: pooled URL of the production branch | integration-managed, Sensitive |
| `DATABASE_URL_UNPOOLED`                               | unset (falls back to `DATABASE_URL`)         | unset                     | injected per deploy by Neon: direct URL of `preview/<git-branch>`     | Neon integration: direct URL                          | integration-managed, Sensitive |
| `TEST_DATABASE_URL`                                   | docker test database                         | throwaway service URL     | not set                                                               | not set                                               | —                              |
| `AUTH_SECRET`                                         | own random value                             | throwaway string          | own random value (done)                                               | own random value, different from Preview (done)       | Secret                         |
| `RESTAURANT_TIME_ZONE`                                | `America/Los_Angeles`                        | `America/Los_Angeles`     | `America/Los_Angeles` (done)                                          | `America/Los_Angeles` (done)                          | Config                         |
| `AUTH_TRUST_HOST`                                     | `true`, only for `next start`                | not set                   | **not set** (`VERCEL=1` covers it)                                    | **not set**                                           | —                              |
| `AUTH_URL`                                            | not set                                      | not set                   | **never set**                                                         | **never set**                                         | —                              |
| `PRODUCTION_DATABASE_HOST` (if open question 1 = yes) | not set                                      | not set                   | production branch's direct host, e.g. `ep-….neon.tech` (not a secret) | not set                                               | Config                         |
| Staff seed variables (named in #15)                   | only in the one-off shell that runs the seed | throwaway values in tests | not set                                                               | not set                                               | —                              |
| `VERCEL`, `VERCEL_ENV`                                | —                                            | —                         | system (auto)                                                         | system (auto)                                         | —                              |
| `PG*`, `POSTGRES_*`, `NEON_PROJECT_ID`                | —                                            | —                         | injected, unused                                                      | injected, unused                                      | integration-managed, Sensitive |

### Files

- New: `vercel.json`, `scripts/migrate.test.ts` (unit, URL selection and logging),
  `scripts/migrate.integration.test.ts` (two concurrent `migrate()` runs into a fresh schema).
- Changed: `scripts/migrate.mjs` (exported `migrationTarget(env)` + advisory lock + host log),
  `package.json` (`vercel-build`, `@vercel/functions`), `package-lock.json` (generated with
  `npx npm@11.19.1 install`), `src/lib/db/pool.ts` (+ `pool.test.ts`), `vitest.config.mts`
  (unit and integration `include` also match `scripts/**`), `.env.example` (comments for
  `DATABASE_URL_UNPOOLED` and `AUTH_URL`), `docs/claude/security.md`,
  `docs/claude/architecture.md` (AD-9 deployment), `CLAUDE.md`.
- Not changed: `.github/workflows/ci.yml` (`npm run build` stays database-free), `next.config.ts`.

### Commit sequence

The criteria of #16 are mostly infrastructure. The code changes are still built test-first:

1. `docs(explore)` and `docs(plan)` (this file).
2. `test(db): [red] migrate targets the unpooled URL and fails closed on Vercel (#16)`: unit
   tests for `migrationTarget(env)`. With `DATABASE_URL_UNPOOLED` set it is used. Without it,
   `DATABASE_URL` is used. With `VERCEL=1` and no unpooled URL it throws. The logged line holds
   the host and never the password. (If open question 1 = yes: `VERCEL_ENV=preview` plus a host
   equal to `PRODUCTION_DATABASE_HOST` throws.)
3. `feat(db): [green] …`: implement in `scripts/migrate.mjs`.
4. `test(db): [red] concurrent migrations apply each file once (#16)`: integration test that
   creates a throwaway schema, runs two `migrate()` calls with `Promise.all` and
   `options=-c search_path=<schema>`, asserts both resolve and every file appears once in
   `schema_migrations`, then drops the schema. If the race does not fail reliably without the
   lock, say so in the commit body instead of faking a red.
5. `feat(db): [green] serialize migrations with an advisory lock (#16)`.
6. `test(db): [red] pool releases idle clients on Vercel (#16)` and `feat(db): [green] …`:
   `pool.test.ts` mocks `@vercel/functions` and asserts `attachDatabasePool` receives the pool
   and that `idleTimeoutMillis` is 5000.
7. `chore(deploy): migrate before build on Vercel (#16)`: `vercel.json` and `vercel-build`.
8. `docs(security): record secret scanning push protection as the secrets gate (#16)`.
9. `docs(claude): describe deployment and the env var rule (#16)`: `CLAUDE.md`, AD-9,
   `.env.example` comments.

Run the self-check (`npm run lint && npm run format:check && npm run typecheck && npm test`, plus
`npm run test:integration`, since this touches the database) before every commit.

### Text to add

**`CLAUDE.md`**, a new `## Deployment` section after "Validate your own work":

```markdown
## Deployment

Vercel deploys a preview for every PR and production on every merge to `main`. The build runs
`npm run vercel-build`, which migrates that environment's Neon database (production branch, or
the PR's own `preview/<branch>` branch) through `DATABASE_URL_UNPOOLED`, then runs `next build`.
A failed migration fails the deploy. Migrations must stay backward compatible with the code
already running. A PR that adds an env var lists it in the PR body and in `.env.example`; the
owner adds it in Vercel (Preview and Production) before merge.
```

**`docs/claude/security.md`**, a new section after "Secrets and environment files":

```markdown
## Secrets detection gate

GitHub secret scanning with **push protection** is enabled on the repository. A push that
contains a detected secret (provider tokens such as cloud, GitHub, or database-provider keys) is
rejected before it reaches GitHub, which is our equivalent of a pre-commit secrets check and
covers every contributor and tool, including Claude Code. Bypassing a block needs a stated
reason and is visible to the owner.

![Secret scanning and push protection enabled](img/secret-scanning.png)

It only detects known patterns. A random `AUTH_SECRET` or a hand-built `postgres://` URL may not
match, so the other layers still apply: `.env*` is git-ignored, Claude cannot read env files,
real values live only in `.env.local` and Vercel, and CI uses throwaway values.
```

### Owner steps (minimal)

Before this PR merges:

1. **Vercel → Settings → Environment Variables:** confirm that "Automatically expose System
   Environment Variables" is on (it is by default), and that `DATABASE_URL` and
   `DATABASE_URL_UNPOOLED` are listed for Production. Do not add `AUTH_URL` or
   `AUTH_TRUST_HOST`.
2. **Open question 1:** if the answer is yes, add `PRODUCTION_DATABASE_HOST` for Preview only.
   Its value is the production branch's direct host from the Neon console (the part between `@`
   and `/` in `DATABASE_URL_UNPOOLED`, without `-pooler`).
3. **Screenshot:** save the repository's Settings → Code security → Secret Protection page,
   showing secret scanning and push protection on, as `docs/claude/img/secret-scanning.png`
   and commit it on this branch (or send it to the writer to commit).

Preview isolation proof, on this PR's preview deployment:

1. The preview **build log** shows `migrating ep-AAA… (preview)`, and the next production build
   log shows `migrating ep-BBB… (production)`, where `ep-AAA` ≠ `ep-BBB`.
2. **Neon console → Branches** lists `preview/chore/16-deploy`.
3. **Data check:** on the preview URL, register `preview-check-16@example.com`. In the Neon SQL
   editor, run
   `SELECT count(*) FROM users WHERE email = 'preview-check-16@example.com';`.
   It returns `1` on `preview/chore/16-deploy` and `0` on the production branch.
4. Add the two build-log lines and the two query results to the PR body as evidence.

After merge (production):

1. The production database has no schema until then. Merging this PR triggers the first
   production build that migrates. The build log shows `migrating ep-BBB… (production)` and
   one `applied …` line for every file in `db/migrations/`. Confirm in the Neon SQL editor on the
   production branch: `SELECT name, applied_at FROM schema_migrations ORDER BY name;`.

After #15 merges (staff seed against production). The owner runs this, never Claude. Copy the
production branch's **direct** connection string from the Neon console. The Vercel copy is
Sensitive, so it can't be read back or pulled with `vercel env pull`. The script name and
variable names are the ones #15 adds to `package.json` and `.env.example`; `db:seed-staff`,
`STAFF_EMAIL`, and `STAFF_PASSWORD` below are placeholders until then:

```bash
read -rs PROD_DATABASE_URL   # paste the production direct URL; nothing is echoed
read -r STAFF_EMAIL
read -rs STAFF_PASSWORD      # at least 8 characters
DATABASE_URL="$PROD_DATABASE_URL" STAFF_EMAIL="$STAFF_EMAIL" STAFF_PASSWORD="$STAFF_PASSWORD" \
  npm run db:seed-staff
unset PROD_DATABASE_URL STAFF_EMAIL STAFF_PASSWORD
```

Variables set on the command line win over `.env.local` (`--env-file-if-exists` does not
override them), so this cannot touch the local database by mistake. Check in the Neon SQL editor:
`SELECT email, role FROM users WHERE role = 'staff';` returns one row. Running it again changes
nothing.

After #14 and #15 are deployed to production (hand check on
<https://tablequeue-ecru.vercel.app/>, phone-sized window for the guest and a second browser
profile for staff):

1. Register a new guest, sign in, join with party size 2. The page shows number 1 (or the next
   number) and "0 parties ahead".
2. In the other profile, sign in as staff and open the staff page. The entry is listed. Press
   "Call next".
3. Within 10 seconds the guest page shows "called" without a reload.
4. Staff marks the entry seated. The guest page shows the outcome and the join form.
5. Record the result (date, steps, pass/fail, screenshots) in the issue #16 thread, then close
   #16.

### Delivery notes

- The PR says `Part of #16`, not `Closes #16`. The staff seed and the hand check depend on #14
  and #15 and close the issue later.
- Push and open the PR only after reviewer B approves the plan and the code. Never merge.
- `package-lock.json` in this worktree has an uncommitted change that this issue did not make
  (`libc` fields removed, probably by another npm version). It is not staged. The lockfile
  change for `@vercel/functions` is regenerated with `npx npm@11.19.1 install`.

### Open questions

1. **Preview guard:** add the Preview-only `PRODUCTION_DATABASE_HOST` variable and check (one
   owner click), or rely on the build-log proof alone? Recommended: add it, because a missing
   override would otherwise silently migrate production.
2. **Static Preview `DATABASE_URL`:** the owner's screen shows the integration connected for
   Preview, so Vercel most likely stores static Preview values. They are Sensitive and can't be
   read back. Per Neon's docs these values are what a preview deployment falls back to when the
   per-deployment override is missing, and they probably point at the production branch.
   Integration-managed variables most likely can't be unscoped by hand. This makes the guard in
   question 1 the practical fail-closed check.
3. **Production data in previews:** preview branches copy the Neon default branch. Should the
   owner make a data-free `dev` branch the Neon default, keeping production as the integration's
   production branch, so previews never copy real users? Recommended at this scope: accept the
   copy for now and record it. Production is still empty, so no real guest data exists to copy
   yet.
4. **Partner access to previews:** Vercel Authentication blocks the partner on a Hobby team.
   Turn off Vercel Authentication for previews, or rely on the owner's checks? Previews hold
   only preview-branch data.
5. **Scope check:** the advisory lock and `attachDatabasePool` are not literal criteria of #16.
   They are deploy-safety changes that the new build step and serverless runtime make
   necessary. Keep them here, or split them into a follow-up issue?
