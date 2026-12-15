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

- With the configured prefix `DATABASE`, the integration injects `DATABASE_URL` (**pooled**, PgBouncer),
  `DATABASE_URL_UNPOOLED` (**direct**), `PGHOST`, `PGHOST_UNPOOLED`, `PGUSER`, `PGDATABASE`,
  `PGPASSWORD`, legacy `POSTGRES_*`, and `NEON_PROJECT_ID`. We use only the first two.
- **Production** uses the integration's dedicated production branch (the Neon default branch
  at creation).
- **Preview:** for each deployment Neon creates, or reuses, a branch named
  `preview/<git-branch>` from the default branch. Its connection variables are "injected via
  webhook at deployment time, overriding preview environment variables for this deployment
  only", and they do not show in the Vercel settings. Neon's own recommended flow is to "run
  migrations in build step so schema matches code", which suggests the injected variables are
  normally present during the build. That is not guaranteed: Neon users report that the first
  build of a new Git branch can start before the per-deployment variables are injected. That
  build then sees the static Preview values, which point at the production branch.
- Preview branches are deleted only when their Vercel deployments are removed (6-month default
  retention), not when the PR closes.
- A preview branch is a **copy of the default branch's data**. If production is the default
  branch, preview code can read a snapshot of production users (emails and password hashes),
  but it cannot write to live data.

### pg against Neon

- Neon connection strings carry `sslmode=require` (and `channel_binding=require`). In
  pg-connection-string 2.14.1, `sslmode=require` is an alias for `verify-full`, which checks the
  certificate and host name. Neon uses a public CA, so it works with no extra SSL options. pg
  prints one `SECURITY WARNING` about the alias per process (handled later by asking for
  `verify-full` explicitly; see "Preview evidence and the pg SSL warning").
- pg ignores `channel_binding` in the URL. Channel binding is turned on only by the
  `enableChannelBinding: true` client option. Without it, pg authenticates with plain
  SCRAM-SHA-256 over TLS, which Neon accepts.
- **Vercel Fluid compute:** Vercel's guidance for `pg` pools is to create the pool at module
  scope, call `attachDatabasePool(pool)` from `@vercel/functions` so idle clients are released
  before an instance suspends, and use a short idle timeout (about 5 s). The pooled
  `DATABASE_URL` goes through Neon's PgBouncer, which accepts many client connections, so a few
  connections per instance is safe. (Code review dropped `attachDatabasePool` because of its
  production dependency tree; see the Runtime pool row.)

### Risks found

1. **Preview isolation fails silently.** If the Neon webhook has not overridden a preview
   deployment (for example, the first build of a new branch), the Preview environment's static
   `DATABASE_URL` / `DATABASE_URL_UNPOOLED` are used. Those point at the production branch, so
   the preview would migrate and write production.
2. **A migration succeeds but `next build` fails.** The database is then ahead of the
   production code. Migrations must stay backward compatible (add, never drop or rename in the
   same deploy).
3. **Concurrent migrations.** Vercel Hobby runs one build at a time, so two builds don't
   overlap. A manual `npm run db:migrate` during a build can still run `migrate` at the same
   time as the build.
4. **Previews are not reachable by the partner.** Vercel Authentication protects previews by
   default, and on a Hobby team only the owner can sign in.
5. **Push protection blind spots.** Provider patterns are on and non-provider patterns are off.
   A random `AUTH_SECRET` or a `postgres://` URL with a password may not be detected. The
   `.gitignore` (`.env*`) and Claude's deny rules stay as the other layers.

## Plan

### Decisions

| Topic                    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| When migrations run      | `vercel.json` sets `"buildCommand": "npm run vercel-build"` explicitly (we don't rely on Vercel auto-detecting a `vercel-build` script); `package.json` gets `"vercel-build": "npm run db:migrate && npm run build"`. Every Production and Preview deploy migrates its own database, then builds.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | One committed place, no dashboard override to click. Neon's documented flow runs migrations in the build step. `npm run build` stays database-free, so the CI `build` job is unchanged.                                                                                                                                                                                                                                                                                                                      |
| Failure stops the deploy | `migrate.mjs` already exits 1 on any error, so `&&` skips `next build` and the deployment fails. A failed Production build is never promoted, so the previous production deploy stays live.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The schema is never behind the code that is served.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Which URL migrates       | The `migrate.mjs` CLI entry uses `DATABASE_URL_UNPOOLED`, falling back to `DATABASE_URL`. When `VERCEL` is set and `DATABASE_URL_UNPOOLED` is missing, it refuses to run and the build fails. It logs `migrating <host> (<VERCEL_ENV>)`: the host only, never the user or password.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | DDL and session-level locks belong on a direct connection, not PgBouncer. Failing closed on Vercel catches a missing Neon connection. The host in the build log is the preview isolation proof. Local and CI runs are unchanged (no unpooled variable, so the fallback applies).                                                                                                                                                                                                                             |
| Concurrent migrations    | `migrate()` takes `pg_advisory_lock(<constant>)` after connecting and releases it in `finally`. On Vercel the lock always runs on the `DATABASE_URL_UNPOOLED` connection, never through PgBouncer (local and CI runs fall back to `DATABASE_URL`, which is a direct connection there).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Vercel Hobby runs one build at a time, so the real overlap is a manual `npm run db:migrate` (for example, the owner against production) while a build is migrating. The second run waits, then finds nothing to apply. This works only on a direct connection, which is the row above.                                                                                                                                                                                                                       |
| Runtime pool             | `pool.ts` keeps `DATABASE_URL` (pooled) and `max: 5`, adds `idleTimeoutMillis: 5000` and `pool.on("error", …)`, which logs the error message and never the URL. No `ssl` option; an aliased `sslmode` in the URL is passed as `verify-full` (see "Preview evidence and the pg SSL warning"). **No `@vercel/functions` / `attachDatabasePool`** (code review B2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | PgBouncer absorbs many small pools, and the short idle timeout plus the error listener already cover a client that dies while idle. `@vercel/functions`' root import pulls `@vercel/oidc` → `@vercel/cli-exec` → `execa` → `cross-spawn` into every serverless function (about 12 production packages; `npm audit --omit=dev` went from clean to 1 critical) for a small benefit. `sslmode=require` in Neon's URL already gives verified TLS. AD-4 holds: still a `pg` pool with interactive transactions.   |
| Auth.js host             | No `AUTH_URL` or `AUTH_TRUST_HOST` in Vercel. `VERCEL=1` makes Auth.js trust the host. `.env.example` gets a comment that `AUTH_URL` must stay unset.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `AUTH_URL` would pin every preview to one origin. Auth.js 0.41.3 already trusts the host on Vercel.                                                                                                                                                                                                                                                                                                                                                                                                          |
| Preview isolation guard  | **Mandatory and fail-closed (plan review B1, code review B1).** A build counts as Vercel when `VERCEL` or `VERCEL_ENV` is set. Every Vercel build except `VERCEL_ENV=production` (preview, development, or unset) needs a Preview-only, non-secret Vercel variable `PRODUCTION_DATABASE_HOST` holding the production branch's direct host. The migrate CLI refuses to run if the variable is unset or empty, if it is not a bare host name (`/^[a-z0-9.-]+$/i` after trim, so no URL, port, path or password), or if it equals the migrate target's host (`DATABASE_URL_UNPOOLED`) **or the runtime pool's host (`DATABASE_URL`)**; a missing `DATABASE_URL` fails closed too (partner review), and a URL that does not parse is refused with a fresh error that names only the variable. **Outside the threat model:** the guard compares the URL's host field, so hand-made URLs with a `?host=` override, a %-encoded host, or a scheme-less `user:pw@host` string are not covered; the URLs it guards are Neon-injected or the static Neon values. Hosts are compared lower-cased with trailing dots and `-pooler` stripped (a value of only dots counts as unset), and the refusal never echoes the variable's value. The error says: "Preview build stopped: the database is production or unverified. Redeploy this deployment; if it fails again, check PRODUCTION_DATABASE_HOST." **If a preview build fails on the guard, Redeploy it** (Vercel → Deployments → ⋯ → Redeploy); by then Neon has injected the branch variables. | The static Preview values exist and point at production, and the first build of a new branch can run before the injection. The guard turns risk 1 from silent into a failed build. A missing, malformed, or unknown-environment setup fails too, so nothing slips through as "local". Injection applies to the whole deployment and env vars are fixed at build time, so checking both URLs in the build proves the runtime pool is off production too (partner review turned this assumption into a check). |
| Secrets gate             | `security.md` gains a "Secrets detection gate" section: GitHub secret scanning with push protection blocks a push that contains a detected secret (our equivalent of a pre-commit hook), plus its limits and the layers around it. Screenshot at `docs/claude/img/secret-scanning.png`, added by the owner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Issue criterion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

### Environment variables

"Secret" is Vercel's current name for what the dashboard used to call Sensitive (write-only
after saving).

| Variable                               | Local (`.env.local`)                         | CI (workflow `env`)       | Preview (Vercel)                                                                        | Production (Vercel)                                   | Type in Vercel                 |
| -------------------------------------- | -------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------ |
| `DATABASE_URL`                         | docker compose URL                           | throwaway service URL     | injected per deploy by Neon: pooled URL of `preview/<git-branch>`                       | Neon integration: pooled URL of the production branch | integration-managed, Sensitive |
| `DATABASE_URL_UNPOOLED`                | unset (falls back to `DATABASE_URL`)         | unset                     | injected per deploy by Neon: direct URL of `preview/<git-branch>`                       | Neon integration: direct URL                          | integration-managed, Sensitive |
| `TEST_DATABASE_URL`                    | docker test database                         | throwaway service URL     | not set                                                                                 | not set                                               | —                              |
| `AUTH_SECRET`                          | own random value                             | throwaway string          | own random value (done)                                                                 | own random value, different from Preview (done)       | Secret                         |
| `RESTAURANT_TIME_ZONE`                 | `America/Los_Angeles`                        | `America/Los_Angeles`     | `America/Los_Angeles` (done)                                                            | `America/Los_Angeles` (done)                          | Config                         |
| `AUTH_TRUST_HOST`                      | `true`, only for `next start`                | not set                   | **not set** (`VERCEL=1` covers it)                                                      | **not set**                                           | —                              |
| `AUTH_URL`                             | not set                                      | not set                   | **never set**                                                                           | **never set**                                         | —                              |
| `PRODUCTION_DATABASE_HOST` (required)  | not set                                      | not set                   | production branch's direct host without `-pooler`, e.g. `ep-….neon.tech` (not a secret) | not set                                               | Config                         |
| Staff seed variables (named in #15)    | only in the one-off shell that runs the seed | throwaway values in tests | not set                                                                                 | not set                                               | —                              |
| `VERCEL`, `VERCEL_ENV`                 | —                                            | —                         | system (auto)                                                                           | system (auto)                                         | —                              |
| `PG*`, `POSTGRES_*`, `NEON_PROJECT_ID` | —                                            | —                         | injected, unused                                                                        | injected, unused                                      | integration-managed, Sensitive |

### Files

- New: `vercel.json`, `scripts/migrate.test.ts` (unit, URL selection and logging),
  `scripts/migrate.integration.test.ts` (two concurrent `migrate()` runs into a fresh schema).
- Changed: `scripts/migrate.mjs` (exported `migrationTarget(env)` + advisory lock + host log),
  `package.json` (`vercel-build`; `engines.node` `"24.x"` to match `.nvmrc` so Vercel doesn't
  pick a newer major; no new dependencies), `package-lock.json` (only the root `engines` line), `src/lib/db/pool.ts` (+ `pool.test.ts`), `vitest.config.mts`
  (unit and integration `include` also match `scripts/**`), `.env.example` (comments for
  `DATABASE_URL_UNPOOLED`, `PRODUCTION_DATABASE_HOST`, and `AUTH_URL`), `docs/claude/security.md`,
  `docs/claude/architecture.md` (AD-9 deployment), `CLAUDE.md`.
- Not changed: `.github/workflows/ci.yml` (`npm run build` stays database-free), `next.config.ts`.

### Commit sequence

The criteria of #16 are mostly infrastructure. The code changes are still built test-first:

1. `docs(explore)` and `docs(plan)` (this file).
2. `test(db): [red] migrate targets the unpooled URL and fails closed on Vercel (#16)`: unit
   tests for `migrationTarget(env)`. With `DATABASE_URL_UNPOOLED` set it is used. Without it,
   `DATABASE_URL` is used. With `VERCEL=1` and no unpooled URL it throws. The logged line holds
   the host and never the password. Guard cases, all with `VERCEL_ENV=preview`: throws when
   `PRODUCTION_DATABASE_HOST` is unset or empty; throws when the target host equals it (also
   when either side has `-pooler` or different case); passes for a different host. With
   `VERCEL_ENV=production` the guard does not apply. Code review added: `VERCEL_ENV` unset or
   `development` fails closed, `VERCEL_ENV` alone counts as Vercel, and a value that is not a
   bare host name is refused without being echoed. Partner review added: the runtime
   `DATABASE_URL` host is checked the same way, and a missing `DATABASE_URL` fails closed.
3. `feat(db): [green] …`: implement in `scripts/migrate.mjs`.
4. `test(db): [red] concurrent migrations apply each file once (#16)`: integration test that
   creates a throwaway schema, runs two `migrate()` calls with `Promise.all` and
   `options=-c search_path=<schema>`, asserts both resolve and every file appears once in
   `schema_migrations`, then drops the schema. If the race does not fail reliably without the
   lock, say so in the commit body instead of faking a red.
5. `feat(db): [green] serialize migrations with an advisory lock (#16)`.
6. `test(db): [red] …` and `feat(db): [green] …` for the pool: `idleTimeoutMillis` is 5000,
   `max` is 5, and an `error` event is logged by message without the connection string or
   password. (The `attachDatabasePool` part was built and then removed in code review B2:
   `refactor(db): drop @vercel/functions and attachDatabasePool`.)
7. `chore(deploy): migrate before build on Vercel (#16)`: `vercel.json`, `vercel-build`, and
   `engines.node: "24.x"`.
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
A failed migration fails the deploy; a preview build that the preview guard stops is redeployed
once. Migrations must stay backward compatible with the code already running (Instant Rollback
does not undo them), and an applied migration is never edited: add a new one. A PR that adds an
env var lists it in the PR body and in `.env.example`; the owner adds it in Vercel (Preview and
Production) before merge.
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

## Preview databases

Each preview deployment gets its own Neon branch, `preview/<git-branch>`, copied from the
default (production) branch. Unmerged code therefore never reads or writes live data, but it
can read a **copy** of production data as of the branch's creation, including guest emails and
password hashes. We accept this at our scope (one restaurant, few real users); who can open a
preview is set by Vercel Deployment Protection (decided in `docs/plans/16-deploy.md`). The
migrate step refuses to run a preview build
against the production host.
```

### Owner steps (minimal)

Before this PR merges:

1. **Vercel → Settings → Environment Variables:** confirm that "Automatically expose System
   Environment Variables" is on (it is by default), and that `DATABASE_URL` and
   `DATABASE_URL_UNPOOLED` are listed for Production. Do not add `AUTH_URL` or
   `AUTH_TRUST_HOST`.
2. **Add `PRODUCTION_DATABASE_HOST`** (required; every preview build fails without it): Vercel →
   Settings → Environment Variables → Add, environment **Preview only**, type Config (not a
   secret). The value is the production branch's direct host from the Neon console. That is the
   part between `@` and `/` of the production direct connection string, without `-pooler`, for
   example `ep-xxxx-yyyy.us-east-1.aws.neon.tech`.
3. **Screenshot:** save the repository's Settings → Code security → Secret Protection page,
   showing secret scanning and push protection on, as `docs/claude/img/secret-scanning.png`
   and commit it on this branch (or send it to the writer to commit).
4. **Previews and Vercel Authentication:** turn Vercel Authentication off for previews (review
   decision 4).
5. **No custom `VERCEL_*` variables** (follow-up F3): in Vercel → Settings → Environment
   Variables, confirm that no variable named `VERCEL_ENV` (or any other `VERCEL_*` name) is
   defined. The preview guard trusts the system `VERCEL_ENV`, and Vercel does not reserve those
   names.

After each PR merges (owner chore, Neon Free plan branch limit): in the Neon console, delete
that PR's `preview/<git-branch>` branch. Deleting a preview branch is also how a preview
database is reset; the next deploy of that Git branch creates it again from production.

Preview isolation proof, on this PR's preview deployment:

1. The preview **build log** shows `migrating ep-AAA… (preview)`, and the next production build
   log shows `migrating ep-BBB… (production)`, where `ep-AAA` ≠ `ep-BBB`.
2. **Neon console → Branches** lists `preview/chore/16-deploy`.
3. **Data check:** on the preview URL, register `preview-check-16@example.com`. In the Neon SQL
   editor, run
   `SELECT count(*) FROM users WHERE email = 'preview-check-16@example.com';`.
   It returns `1` on `preview/chore/16-deploy` and `0` on the production branch.
4. Add the two build-log lines and the two query results to the PR body as evidence.
5. Evidence for criterion 4 in the PR body: the variable list per environment (names only),
   plus "host setting: none needed (`VERCEL=1` makes Auth.js 0.41.3 trust the host); `AUTH_URL`
   must stay unset, because it would pin every preview to one origin".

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

### Operational notes

- **Instant Rollback** in Vercel switches back to an earlier build without rebuilding, so it
  runs no migrations and undoes none. We have no down-migrations, so every migration must work
  with the code of the previous production deployment (add columns or tables; drop or rename
  only in a later PR, once no deployed code uses them).
- **Never edit an applied migration.** `schema_migrations` records file names only, so an edited
  file never re-runs. Fix forward with a new `NNN_*.sql`.
- **Reset a preview database** by deleting its Neon branch; the next deploy recreates it.
- **Neon Free branch limit:** delete `preview/*` branches after their PR merges (owner chore
  above).
- **A deploy fails with "gave up after 60 s waiting for the migration lock"** (follow-up F1):
  another session still holds the migration lock, usually a manual `npm run db:migrate` that is
  still running or hung. Let it finish and redeploy. To find a stuck holder, run this in the Neon
  SQL editor on that branch:
  `SELECT pid, state, query_start FROM pg_stat_activity WHERE pid IN (SELECT pid FROM pg_locks WHERE locktype = 'advisory' AND classid = 0 AND objid = 6983016 AND objsubid = 1 AND granted);`
  The owner may then end it with `SELECT pg_terminate_backend(<pid>);` and redeploy.

### Delivery notes

- The PR says `Part of #16`, not `Closes #16`. The staff seed and the hand check depend on #14
  and #15 and close the issue later.
- Push and open the PR only after reviewer B approves the plan and the code. Never merge.
- `package-lock.json` in this worktree has an uncommitted change that this issue did not make
  (`libc` fields removed, probably by another npm version). It is never committed.
- PR body: the CI audit job fails only on the pre-existing dev-only `cross-spawn` advisory
  (GHSA-ghv9-86vm-4v8m, through eslint), which #21 / PR #22 fixes. This PR adds no production
  advisory (`npm audit --omit=dev`: 0 vulnerabilities). Criterion 7 stays unticked until the
  owner's screenshot `docs/claude/img/secret-scanning.png` is committed.

### Review decisions (round 1, reviewer B)

1. **Preview guard:** mandatory and fail-closed (B1). See the Decisions table.
2. **Static Preview `DATABASE_URL`:** static Preview values exist and point at production. They
   can't be read back (Sensitive) or unscoped by hand, so the guard is the check.
3. **Production data in previews:** accepted, recorded in `security.md` ("Preview databases").
4. **Vercel Authentication on previews: off (owner's decision).** Previews are open to anyone
   with the link (Vercel → Settings → Deployment Protection), so the partner can open them and
   run the preview checks. Accepted trade-off: preview URLs are public (public repository, and
   the Vercel bot posts them in PR comments); a preview holds a copy of production data plus
   test data, but no page shows another guest's data; production is already public. The option
   not taken was to keep it on, so that only the owner could open previews and post the
   evidence. Recorded in `security.md` ("Preview databases").
5. **Scope:** keep the advisory lock in #16. (`attachDatabasePool` was kept here, then dropped in
   code review B2.)

### Review decisions (code round 1, reviewer B)

1. **B1 guard bypasses:** `VERCEL=1` with `VERCEL_ENV` unset (labelled "local") and a
   `PRODUCTION_DATABASE_HOST` holding a full connection string both got past the guard. Fixed:
   every non-production Vercel build is guarded, the variable must be a bare host name, and its
   value is never echoed.
2. **B2 `@vercel/functions`:** removed with `attachDatabasePool`. The pool keeps `max: 5`,
   `idleTimeoutMillis: 5000` and the error listener.
3. **Nits:** the security.md screenshot link stays and criterion 7 stays unticked until the
   image is committed; the race test notes that its interpolated schema name is a generated
   constant; the PR body explains the pre-existing audit failure.

### Review decisions (code round 2, reviewer B)

1. **Approved.** Every bypass probe fails closed; `npm audit --omit=dev` reports 0; the lockfile
   differs from `main` only in `engines` (24.x).
2. **Optional nit, fixed test-first:** a trailing dot in `PRODUCTION_DATABASE_HOST`
   (`ep-prod….neon.tech.`, a fully qualified name for the same endpoint) let a preview pass
   against production. `normalizeHost` now strips trailing dots on both sides, and a value made
   only of dots counts as unset.

### Review decisions (partner review of PR #24)

1. **Approved**, with one non-blocking suggestion the owner asked to apply: the guard checked
   only `DATABASE_URL_UNPOOLED`, while the runtime pool uses `DATABASE_URL`. Applied
   test-first: every non-production Vercel build also compares `DATABASE_URL`'s host
   (normalised the same way) with `PRODUCTION_DATABASE_HOST` and stops if either matches. A
   missing `DATABASE_URL` fails closed with its own message ("DATABASE_URL is not set, so the
   runtime database cannot be checked"), because the runtime database could not be verified;
   production builds are unaffected. No value is echoed.
2. **Reviewer B (approved, 20 env probes fail closed), optional items taken:** an unparsable
   `DATABASE_URL` or `DATABASE_URL_UNPOOLED` is refused with a fresh `Error` ("<label> build
   stopped: DATABASE_URL is not a valid URL"), so Node's `TypeError` and its `input` (the raw
   URL with the password) never reach a log; built test-first. The guard row now lists what is
   outside the threat model: hand-made URLs with a `?host=` override, %-encoded hosts, or a
   scheme-less `user:pw@host`.

### Preview evidence and the pg SSL warning

1. **Preview isolation proven** on the redeployed `chore/16-deploy` preview (owner's screens):
   the build log shows `migrating [REDACTED] (preview)` (Vercel redacts the host because it is
   part of a Sensitive value) followed by `applied 001_users.sql` and
   `applied 002_login_attempts.sql`, so the guard passed; Neon lists `preview/chore/16-deploy`
   next to `main`; registering on the preview URL worked. Recorded in the PR body.
2. **pg SSL warning:** the build log printed pg-connection-string's "SECURITY WARNING: The SSL
   modes 'prefer', 'require', and 'verify-ca' are treated as aliases for 'verify-full'". Neon's
   node-postgres guides recommend `sslmode=verify-full`, and the injected URLs can't be edited
   (Sensitive, integration-managed), so `src/lib/db/ssl-mode.mjs` rewrites an aliased mode to
   `verify-full` for both the migrate target and the app pool, built test-first. Code review
   (approved) added two edge hardenings: only the query string is rewritten (a password that
   contains `&sslmode=require&` is untouched), and keys match case-sensitively as in pg. TLS
   behaviour is unchanged today (certificate and host name verified) and stays that way when
   pg 9 gives `require` libpq's weaker meaning. A URL with `uselibpqcompat=true` is left alone.

## Follow-ups (partner review of PR #24, after merge)

Branch `chore/16-followups`. The PR says `Part of #16`. These items come from the partner's second
review (Approve, three non-blocking suggestions). The owner added them to issue #16 as the
block "Follow-ups (partner review of PR #24)". As for every issue, the criteria are first
committed unchanged as `it.todo` (`testing.md` step 1), then built red → green one at a time.

### Criteria (issue #16, "Follow-ups"; the `it.todo` text)

- **C1** Migration gives up with a clear error when another session holds the migration lock
  longer than the bound (default 60 s).
- **C2** The lock bound applies only to the migration lock, not to the migrations themselves.
- **C3** A failed run's error is printed without the user or password of any connection URL.
- **C4** A failed run's error is printed without the value of any password=… pair.
- **C5** An error without credentials is printed unchanged.

C1 and C2 have their todos in `scripts/migrate.integration.test.ts`; C3–C5 in
`scripts/migrate.test.ts`. So commit 2 has exactly five todos, each text once (`grep -F -c`
gives 1 per criterion). C1's unit part is not a second todo: it is created at C1's red, in
`scripts/migrate.test.ts`, as a `describe` titled with C1's text (`/tdd-issue` step 1, a
criterion spread over several files). From then on C1's text appears twice.

**Two plan-review nits go beyond the five texts** (decided by the coordinator for B and the
owner):

- N2 (refuse `lockTimeoutMs` ≤ 0, because `lock_timeout = 0` means no limit) is part of **C1**:
  without it a caller can switch the bound off, so the run never gives up. Tested in C1's unit
  `describe`.
- N4's fallback (a thrown non-Error, or an `AggregateError` with an empty message, still
  prints) is **left out**: no sixth criterion. The CLI keeps printing `error.message`; see
  "Not covered" under F2. N4's other part, keeping `process.exit(code)`, is kept (no behavior
  change).

### F1. Bound the wait for the migration lock (C1, C2)

**Problem.** `migrate()` calls `pg_advisory_lock(6983016)`, which waits with no limit. A stuck
manual `npm run db:migrate` (or a half-open session that PostgreSQL has not noticed yet) would
hold every later deploy until Vercel's build time limit, with no message.

**Method: `lock_timeout` for that one statement.** Before the lock,
`SELECT set_config('lock_timeout', $1, false)` (parameterized; `SET` cannot take a bind
parameter); after the lock, `RESET lock_timeout`, so the bound never applies to the migrations
themselves (a migration that briefly waits for the app's open transactions is not cut off).

- **Docs (PostgreSQL 17, §19.11.1):** `lock_timeout` aborts "any statement that waits longer than
  the specified amount of time while attempting to acquire a lock on a table, index, row, or
  other database object", and "the limit applies both to explicit locking requests … and to
  implicitly-acquired locks". §13.3.5 says advisory locks are listed in `pg_locks` "like all
  locks in PostgreSQL" and share the regular lock table. The docs do not name advisory locks in
  the `lock_timeout` entry, so this was checked by hand on the local `postgres:17` (same image
  as CI): with one session holding `pg_advisory_lock(42)`, another session's
  `SET lock_timeout = '1s'; SELECT pg_advisory_lock(42)` failed after 1 s with
  `ERROR 55P03: canceling statement due to lock timeout` (`lock_not_available`). Criterion 1's
  integration test pins this on every CI run.
- **Not chosen:** `pg_try_advisory_lock` in a retry loop (client-side timers and more code for
  the same result); `statement_timeout` (would also cut off a slow statement that is not
  waiting for a lock).
- **Bound:** 60 s by default, an exported constant `MIGRATION_LOCK_TIMEOUT_MS = 60_000`. Our
  migrations take seconds, so a legitimate concurrent run finishes well inside it, and a stuck
  one costs a deploy one minute instead of the build limit. `migrate(url, { lockTimeoutMs })`
  overrides it so tests can use ~200 ms. Not configurable by env var (no need). A value that is
  not a whole number from 1 to 2147483647 (`lock_timeout`'s maximum in ms) is refused before
  connecting: `0` (`lock_timeout = 0` means no limit; N2, part of C1), negative, fractional,
  `NaN`, `Infinity`, a string, or above the maximum (where `set_config` would fail with a less
  clear error): `migrate: lockTimeoutMs must be a whole number of milliseconds from 1 to
2147483647`.
- **Error** (only for `55P03` from the lock statement; anything else is rethrown unchanged):
  `migrate: gave up after 60 s waiting for the migration lock: another db:migrate is still
running on this database. Let it finish (or end it), then redeploy.` The delay in the text is
  `lockTimeoutMs / 1000` (`0.2 s` in the test).
- **Operational note** (added to "Operational notes"): to find a stuck holder, in the Neon SQL
  editor `SELECT pid, state, query_start FROM pg_stat_activity WHERE pid IN (SELECT pid FROM
pg_locks WHERE locktype = 'advisory' AND classid = 0 AND objid = 6983016 AND objsubid = 1 AND granted);`, then
  `SELECT pg_terminate_backend(<pid>);` (owner only).

**Tests:**

- **C1, integration** (own throwaway schema): a pool client takes
  `pg_advisory_lock(MIGRATION_LOCK_ID)`; inside `try`, `migrate(url, { lockTimeoutMs: 200 })` is
  raced against a 3 s timer and must reject with
  `/gave up after 0.2 s waiting for the migration lock/`; `finally` clears the timer, unlocks
  and releases the holder, then awaits the run (settled either way) before cleanup.
  **Expected red:** the race resolves with the timer's value (`"still waiting"`), because the
  lock wait is unbounded today.
- **C1, unit** (`describe` with C1's text, no database): `MIGRATION_LOCK_TIMEOUT_MS` is
  `60_000` (the "default 60 s"; the default parameter of `migrate` is that constant); and
  `migrate("postgres://u:p@127.0.0.1:1/x", { lockTimeoutMs })` rejects with
  `/lockTimeoutMs must be a whole number of milliseconds from 1 to 2147483647/` for `0`, `-1`,
  `1.5`, `NaN`, `Infinity`, `"200"` and `2147483648`. **Expected red:** the constant is not
  exported yet (`undefined`), and `migrate` tries to connect and rejects with `ECONNREFUSED`,
  which does not match. Both C1 tests go in one red commit and one green commit.
- **C2, integration** (own throwaway schema): migrate the schema once, then a second session
  holds `LOCK TABLE <schema>.schema_migrations IN ACCESS EXCLUSIVE MODE` in an open transaction
  and commits after 600 ms; `migrate(url, { lockTimeoutMs: 200 })` must resolve. **Expected
  red** after C1's minimal green, which sets the timeout without resetting it: `55P03` on
  `SELECT name FROM schema_migrations`. Green adds the `RESET`.

The existing race test (two runs at once, each file applied once) stays and must still pass.

### F2. Redact credentials before printing an error to the build log (C3–C5)

**Problem.** The CLI prints `error.message` from `migrationTarget()` / `migrate()` straight to
the build log. pg's connect and SQL errors name only the host today, but nothing pins that.

**Method.** The CLI entry moves into an exported
`main(env, { run = migrate, log = console.log, error = console.error })` that returns the exit
code; the entry keeps `process.exit(await main(process.env))`, so the exit stays explicit. Its
`catch` prints `redact(error.message)`. `redact` is a private helper that replaces:

- the userinfo of any `scheme://user:password@` (or `scheme://user@`, `scheme://:password@`)
  with `[redacted]@`, keeping the scheme and host so the log stays useful; it matches up to the
  last `@` before whitespace, so an unencoded `/` or `:` in the password is still covered. It
  needs `://`, so a bare `owner@example.com` is left alone. A user given in the query string
  instead (`?user=…` / `&user=…`) is redacted too (added after the pre-review gates);
- the value of any `password=…` pair, case-insensitive (so `PGPASSWORD=…` too), with
  `password=[redacted]`. A single- or double-quoted value (`password='a b'`,
  `password="a b"`) ends at the closing quote, and a quote that never closes (a message cut off
  mid-value) takes the rest of the message (double quotes and cut-off values added after the
  pre-review gates). Inside a
  query string (`?password=` or `&password=`) an unquoted value ends at `&` or whitespace,
  because a literal `&` there would already have split the parameter (`…&password=s3cret&x=1`
  keeps `&x=1`). Anywhere else (libpq `key=value` form) an unquoted value ends only at
  whitespace, so `password=ab&cd` is redacted whole.

Not covered (stated, not guessed at):

- a password with unquoted spaces, or colon/JSON forms (`password: …`, `"password": "…"`).
  None of these reaches this code (URLs come from Neon or `.env.local`);
- a user in libpq `key=value` text (`user=…` without `?` or `&`): it is not part of a connection
  URL, and C4's test keeps it on purpose;
- a role name in a server message (`password authentication failed for user "neondb_owner"`):
  kept on purpose, because it is not a secret and names the role that failed (P1 below, pinned
  by a test);
- a doubled `""` inside a double-quoted value (P2 below): libpq does not treat double quotes as
  quoting;
- linear time for a long run of `a://` repeated with no `@` (P3 below): it stays quadratic, and
  pg never prints such a message;
- a message cut off inside a URL's userinfo (`postgresql://owner:s3cr` with no `@`): the rule
  needs the `@`, and redacting any trailing `scheme://x:y` would also hide a `host:port`;
- an unencoded `&` or `@` inside a query-string password (`?password=ab&cd` prints `&cd`;
  `postgresql://u:p@h/db?password=se@cret` prints `@cret`, because the userinfo rule runs to the
  last `@`): a correct URL encodes both, and Neon's generated passwords have neither;
- text glued to a closing quote (`password='x'TAIL` prints `TAIL`): libpq does not read it as
  part of the value;
- an error that is not an `Error`, or whose message is empty (N4, left out by decision). A thrown
  string makes `redact` throw a `TypeError` (its `message` is `undefined`), and a thrown `null`
  or `undefined` makes `failure.message` itself throw one: either way the catch throws a
  `TypeError`, `main` rejects, and Node prints that `TypeError` (not the thrown value) and exits
  non-zero.
  Node's `AggregateError` for a dual-stack `ECONNREFUSED` prints an empty line. All of these
  still fail the build; they only print less.
  A thrown non-Error is not expected (`migrate()`, `migrationTarget()` and pg throw `Error`s),
  but an empty-message `AggregateError` can happen on Vercel: pg's connect raises one when every
  address of the host refuses the connection. The build log then shows an empty line after
  `migrating <host> (<environment>)`, and the deploy fails.

**Tests** (`scripts/migrate.test.ts`, unit, through `main()` with a fake `run` that rejects):

- **C3:** `postgresql://owner:s3cret-pw@ep-example-123.us-east-1.aws.neon.tech/neondb`; two
  such URLs in one message separated by a space; `postgres://:s3cret-pw@…`; a password with an
  unencoded `/` and `:`; and `…/neondb?user=owner&password=s3cret-pw` → output has no
  `s3cret-pw` / `owner`, still has the host, and `main` returns 1.
- **C4:** `password=s3cret-pw`, `password = 's3cret pw'`, `PGPASSWORD=s3cret-pw`,
  `password=s3cret&pw host=x` (whole value redacted, `host=x` kept),
  `…?sslmode=require&password=s3cret-pw&x=1` (`&x=1` kept), `password="s3cret-a s3cret-b"`
  (`host=example` kept), and a message cut off inside `password='s3cret-a s3cret-b`.
- **C5:** one message that contains look-alikes of every rule, e.g.
  `migration 003_example.sql failed: column "password_hash" does not exist (owner@example.com, sslmode=require)`
  → printed exactly. **Expected first-run pass:** the test is written after the C3 and C4
  greens, and the message matches neither rule: the C3 rule needs `://` before the `@`, and the
  C4 rule needs `password`, optional spaces, then `=` (`password_hash` has `_`). That reason goes
  into the pin commit body. The test is there to catch redaction that is too broad. It is
  committed as `pin` per `first-run-pass.md`, with mutants that must each fail it: (a) `redact`
  returns `"[redacted]"` for everything; (b) the userinfo rule without `://` (redacts
  `owner@`); (c) the pair rule for any `key=` (redacts `sslmode=require`); (d) the pair rule
  without `=` (matches `password_hash`).

**Expected red** for C3 and C4: the printed message still contains `s3cret-pw`.

### Supporting change (own `chore(db)` commit after the todos, before any red)

Behavior unchanged, existing tests stay green: export `MIGRATION_LOCK_ID`; accept
`lockTimeoutMs` in `migrate`'s options without using it yet; extract `main()` (exit code,
injectable `log`, `error`, `run`) that still prints `error.message` as today; the entry calls
`process.exit(await main(process.env))`. (`MIGRATION_LOCK_TIMEOUT_MS` is not part of it: it is
what C1's red asks for.)

### F3. Also require `VERCEL_GIT_COMMIT_REF === "main"` for production? Recommendation: no

Evaluated against Vercel's docs (system environment variables, promoting a deployment, CLI
`deploy` / `redeploy` / `promote`, Git settings):

- `VERCEL_GIT_COMMIT_REF` is "the git branch of the commit the deployment was triggered by".
  **Promoting a preview deployment to production** is a documented flow that runs "a complete
  rebuild" as a new production deployment. That build is a real production deploy of a
  feature-branch commit, so its ref would not be `main` and the check would fail it. (The docs
  do not state the ref of a promoted build; this is inferred from the variable's definition, and
  the risk is that it blocks production.)
- **CLI production deploys** (`vercel --prod`) read Git metadata from the local checkout; a
  detached HEAD or a checkout without Git metadata "can lack the branch association", so the
  ref may be empty or another branch.
- **The production branch is a setting** (Project Settings → Environments → Branch Tracking).
  Hard-coding `main` would fail every production build the day it changes.
- Redeploys and staged production builds (auto-assign domains off, promoted later without a
  rebuild) keep whatever ref they were built with; Instant Rollback does not rebuild, so the
  check never runs there.
- **Security value is low.** The concern is a user-defined `VERCEL_ENV=production` scoped to
  Preview. `VERCEL_*` names are not on Vercel's reserved list, so `VERCEL_GIT_COMMIT_REF` can be
  user-defined in exactly the same way: the check adds no independent signal against the same
  misconfiguration. Anyone who can add project variables can also change the build command.
- Failing closed here does not protect data, it only blocks production deploys that are
  legitimate.

**Instead:** no code change. Add an owner step: in Vercel → Settings → Environment Variables,
confirm no custom variable named `VERCEL_ENV` (or any `VERCEL_*`) exists; record it in the
"Owner steps" list and in AD-9 as a rule ("never define `VERCEL_*` variables in the project").
Reviewer B agreed (plan review).

### Commit sequence

1. `docs(plan): plan the #16 follow-ups (#16)` (this section, revised after plan review).
2. `test(db): add follow-up test descriptions from issue (#16)`: C1–C5 as
   `it.todo`, unchanged, checked with `grep -F` against the issue text.
3. `chore(db): export the lock id and a testable CLI entry for migrate (#16)`.
4. C1: `test(db): [red] give up waiting for the migration lock after a bound (#16)` →
   `feat(db): [green] bound the migration lock wait with lock_timeout (#16)`.
5. C2: `test(db): [red] keep the lock bound off the migrations themselves (#16)` →
   `feat(db): [green] reset lock_timeout once the migration lock is held (#16)`.
6. C3: `test(db): [red] redact connection-URL credentials from printed errors (#16)` →
   `feat(db): [green] …`; C4: the same for the `password=` rule.
7. C5: `test(db): pin unchanged errors without credentials, passes on first run (#16)`, with
   each mutant and its failure in the body.
8. `docs(plan): …` (operational note, F3 owner step, AD-9 line, commit table).

Self-check before every commit, plus `npm run test:integration` (this touches the database).
This worktree has no `.env.local`, so integration tests run with the public local
`TEST_DATABASE_URL` from `.env.example` passed inline (approved; local Docker only). Before the
code review, `npm run build` runs once too.

### Pre-review gates (before reviewer B's code review; nothing is pushed until B approves)

The owner's rule for this branch: no push and no draft PR before B approves the code. So both
gates the partner uses run on the local diff instead:

1. **`security-reviewer` agent** (`security.md`, "Security sub-agent gate") on
   `git diff main...HEAD`, with the changed files named (`scripts/migrate.mjs`, both test files,
   docs). Every blocking finding is fixed with a new commit or answered in the report.
2. **`/review-pr`'s C.L.E.A.R. checklist** (`.claude/skills/review-pr/SKILL.md`) against the
   same local diff, in a fresh subagent that did not write the change and writes nothing (it
   cannot run `/review-pr <n>` itself, since there is no PR yet, and it posts nothing). Real
   findings are fixed with new commits.
3. Both outputs are saved, unedited, to
   `hw5-evidence/16-followups-review/` (outside the repository, next to the main checkout):
   `security-reviewer.md` and `clear-review.md`, with the reviewed SHA in each.
4. After B approves and the PR is opened: the security-reviewer summary goes in the PR body
   (`security.md`), and the validation section names both gates and what they found.

### Review decisions (plan review, reviewer B)

1. **B1 (blocking):** "no `it.todo`, the plan is the spec" conflicted with `testing.md` step 1
   and `/tdd-issue`. Fixed: the owner added C1–C5 to issue #16, and the todos come first.
2. **Nits applied:** `AND granted` in the operational query; `lockTimeoutMs` ≤ 0 refused (part
   of C1); C1's holder is released in `finally` and the timer cleared; the entry keeps
   `process.exit(code)`; the non-Error / empty-message fallback is left out (no sixth
   criterion; listed under "Not covered"); an unquoted `password=` value stops at `&` only
   inside a query string; the two URLs in C3 are separated by a space; C5 explains why it
   passes first and lists over-broad mutants.
3. **Round 2: B2 (blocking):** add the pre-review gates (security-reviewer and the C.L.E.A.R.
   checklist on the local diff, outputs saved as evidence). Added as "Pre-review gates". Nits
   applied: an empty-message `AggregateError` can happen on Vercel; C5's first-run reason is
   the C3/C4 rules, not today's code; C1's unit `describe` is not a second todo;
   `lockTimeoutMs` is capped at 2147483647; long line rewrapped.
4. **Round 3: B3 (blocking):** a personal absolute path in the evidence location. Replaced with
   `hw5-evidence/16-followups-review/` and folded into the unpushed commit; `git log -p
main..HEAD` shows no personal absolute path. B approved the plan.

### TDD commits (follow-ups)

Setup: `test(db)` descriptions `361674d`, `chore(db)` CLI entry and exports `97df01c`.

| Criterion                                    | Red       | Green     | Refactor |
| -------------------------------------------- | --------- | --------- | -------- |
| C1 Gives up after the bound (default 60 s)   | `4233822` | `24b775a` |          |
| C2 Bound only for the migration lock         | `f76f67f` | `283d936` |          |
| C3 No user or password of a connection URL   | `2892f5e` | `4cd09ce` |          |
| C4 No value of a password=… pair             | `315a9d3` | `14154ce` |          |
| C5 Error without credentials unchanged (pin) | `b2d3a65` | —         |          |
| C4 double-quoted and cut-off values (gates)  | `e72b550` | `2ae6780` |          |
| C3 `?user=` in a URL's query string (gates)  | `6ff643f` | `7dda53e` |          |
| P1 Role name kept in server messages (pin)   | `2b150fd` | —         |          |
| P2 libpq doubled quote (PR #30 review)       | `e38bcae` | `b400b01` |          |
| P3 Linear-time redaction (found timing P2)   | `46444e3` | `1ff51af` |          |
| P3 Any scheme before `://` (delta review)    | `18ff4ae` | `1c2fe60` |          |

Test-only follow-up from the gates: `d1541ee` (C2 times its table lock from when the run is
queued, so a slow connect cannot make it pass without `RESET`; removing `RESET` still fails it;
C1 and C2 release their clients in `finally`). From reviewer B's code review: `d4fe361` pins
`main`'s success path (returns 0, logs the target line); it passed on its first run because the
chore commit already returned 0, and the `return 1` and "no `log`" mutants each fail it.

No refactor commits: `redact` is three `replace` calls and the lock code is one guarded block,
so nothing was worth simplifying. C5 passed on its first run as planned; the four mutants all
failed it (pin commit body), and it still passes after the gate fixes.

Self-check at the last commit: lint, format check, typecheck, `npm test` (277 passed),
`npm run test:coverage` (277 passed, thresholds met), `npm run test:integration` (27 passed,
public local `TEST_DATABASE_URL`), `npm run build`. The shared local test database is also used
by other worktrees; two full integration runs during this work failed in the auth throttle and
registration tests while another run used it, and passed 27/27 when rerun alone.

### Pre-review gate results

Both gates ran on `0255aee` (local diff, no PR); outputs are saved unedited in
`hw5-evidence/16-followups-review/`.

- **security-reviewer:** no blocking findings. Taken: double-quoted and cut-off `password=`
  values (fixed test-first, `e72b550` / `2ae6780`); the wrong "thrown string prints
  `undefined`" note (corrected above). Not taken, recorded here: a no-op `error` listener on the
  migrate `pg.Client` and a `String(…)` fallback in `main` (the fallback is N4, left out by
  decision; the listener is outside C1–C5 and pg's connection errors name only the host);
  colon-form passwords (listed under "Not covered"); the entry check
  ``import.meta.url === `file://${process.argv[1]}` `` skips the CLI silently when the script
  path needs URL encoding (a space, `%`, a symlink). That line predates this branch and Vercel's
  path has none of those, so it is a suggested follow-up, not part of this PR.
- **C.L.E.A.R. checklist:** Approve, no blocking findings. Taken: double quotes (same fix);
  `?user=` in a URL's query string (fixed test-first, `6ff643f` / `7dda53e`); the "Not covered"
  note; C2's timing and client release (`d1541ee`); owner step 5 belongs to this PR too (see
  Delivery below). Accepted, recorded here: nothing checks that `migrate`'s default parameter
  is `MIGRATION_LOCK_TIMEOUT_MS` (a mutant `lockTimeoutMs = 30_000` survives), because a real
  test would wait 60 s; the constant itself is pinned at 60 000.

### Delivery (follow-ups PR)

- The PR says `Part of #16`, not `Closes #16`.
- Owner step before merge: step 5 under "Owner steps" (no custom `VERCEL_*` variable in Vercel).
  The PR body repeats it, because the list it sits in was written for PR #24.
- No new environment variable, dependency, or migration.

### Review decisions (code review, reviewer B)

1. **Approved** at `dec5e5f`, no blocking findings (all checks re-run, every red verified,
   non-Error throws exit 1, no personal paths).
2. **Nits taken** (so the partner finds nothing new): the "Not covered" note says the catch
   throws the `TypeError` (from `failure.message` for `null` / `undefined`, from `redact` for a
   string); `main`'s success path is pinned (`d4fe361`); AD-9 names `?user=`; the stuck-holder
   query also filters `classid = 0 AND objsubid = 1` (checked on `postgres:17`: a held
   `pg_advisory_lock(6983016)` shows `classid 0, objid 6983016, objsubid 1`).

### Review follow-ups (partner review of PR #30)

The partner approved PR #30 at `1008262` with two non-blocking items in Logic. The owner wants
both handled in this PR, so nothing is left open. Both belong to C4 / C3's redaction, so they get
no new criterion; the tests join `scripts/migrate.test.ts` like the gate fixes did.

**P1. Role names in server messages (`scripts/migrate.mjs:228` at `1008262`).** On a wrong password,
PostgreSQL replies `password authentication failed for user "neondb_owner"`, and the CLI prints
the role name. **Decision: keep it.** A role name is not a secret (Neon's default is
`neondb_owner`), and it tells the person reading the build log which role failed. AD-9 and the
`redact` JSDoc say so, so "redacted" is not read as covering it.

- Test: a new `it` in C3–C5's `describe`, "keeps a role name in a server message, without the
  password". (1) The plain server message is printed exactly. (2) The same message after a
  connection URL with `neondb_owner:s3cret-pw@` userinfo is printed exactly as
  `postgresql://[redacted]@<host>/neondb … for user "neondb_owner"`.
- **Expected first-run pass:** no code changes, because the C3 rule needs `://` before the `@`
  and the C4 rule needs `password`, optional spaces, then `=` (`password authentication` has a
  space and a word). Committed as `pin` (`first-run-pass.md`) with three mutants, each of which
  must fail it: (a) an extra rule that redacts `for user "…"`; (b) the pair rule without `=`
  (matches `password authentication`); (c) the userinfo rule removed (prints `s3cret-pw`).

**P2. libpq doubled quote in a single-quoted value (`scripts/migrate.mjs:199` at `1008262`).** The
quoted-value branch knows only backslash escapes, so `password='ab''cd'` prints `'cd'`.
**Decision: fix it** test-first.

- The suggested regex `'(?:[^'\\]|\\.|'')*'` is not enough on its own. On a message cut off
  after a doubled quote (`password='s3cret-a''s3cret-b`), it backtracks, takes the first quote of
  the pair as the closing quote, and prints `'s3cret-b`. So the closing quote must not be
  followed by another quote: `'(?:[^'\\]|\\.|'')*'(?!')`. The value then falls through to the
  cut-off branch (rest of the message). Checked in a scratch script against the old, suggested,
  and final regex.
- Tests (new rows in C4's case table): `password='s3cret-a''s3cret-b' host=example`; an escaped
  backslash then a doubled quote, `password='s3cret-a\\''s3cret-b' host=example`; a cut-off
  `password='s3cret-a''s3cret-b`; an empty value `password='' host=example`; and a long cut-off
  value (`password='`, 50 000 doubled quotes, then `s3cret-b`). Each one must print no `s3cret`
  and keep `host=example` where there is one.
- **Expected red:** the doubled-quote, backslash-then-doubled-quote, cut-off, and long rows print
  `s3cret-b` with today's regex. The empty-value row passes today too (`''` is an empty quoted
  value); it is there so the fix cannot break it.
- **Backtracking:** the three choices in the group start with different characters (not a quote
  or backslash, a backslash, a quote), and the lookahead checks one character, so a match is
  linear. Timed with `node` on 1 MB inputs: doubled quotes cut off, doubled quotes closed,
  backslash pairs then doubled quotes, an unclosed quote, and 100 000 `password='x` pairs; each
  takes under 20 ms for this rule with the final regex. The long row in the test would hit
  Vitest's 5 s timeout if this ever turned exponential.
- Not covered (added to F2's list): a doubled `""` inside a double-quoted value. libpq does not
  treat double quotes as quoting at all; the double-quoted branch is only for messages that quote
  a value themselves.

Commits: `docs(plan)` (this section) → `test(db): pin …` (P1) → `test(db): [red] …` (P2) →
`feat(db): [green] …` (P2, `scripts/migrate.mjs` only, with its JSDoc line) → `docs(db): …` (AD-9
and the `redact` JSDoc for P1, F2's list, the commit table). Gates before reviewer B: lint,
format check, typecheck, `npm test`, `npm run test:coverage`, `npm run test:integration`,
`npm run build`, then `/review-pr`'s checklist and the `security-reviewer` agent on
`git diff 1008262..HEAD`. Nothing is pushed until B approves.

**Done.** P1: pin `2b150fd` (three mutants each fail it). P2: red `e38bcae`, green `b400b01`
(regex and JSDoc only). AD-9 and the `redact` JSDoc now say role names in server messages are
kept on purpose; F2's "Not covered" list names role names and doubled `""`.

**P3. Found while timing P2, fixed (owner's decision, older code, not one of the review
items).** The C3 userinfo rule `([a-z][a-z0-9+.-]*:\/\/)\S*@` backtracked in quadratic time on
a long whitespace-free run of letters or digits with no `://`. From each start position the
scheme part read to the end of the run, then gave back one character at a time. Timed on that
rule alone: 10 000 letters 57 ms, 40 000 letters about 1 s; a whole `main` run on `password='`
plus a million letters did not finish within two minutes. It leaked nothing (the output was
correct, only late), and pg's messages are short, so no real build was affected.

- Fix, first try (`1ff51af`, unpushed): the scheme bounded to 32 characters
  (`[a-z][a-z0-9+.-]{0,31}:\/\/`). The claim "no output changes" was wrong: a later start only
  matches when a letter sits in the last 32 characters before `://`, so `a` plus 32 digits, or
  `postgresql+` plus 31 digits, before `://owner:pw@host` printed the userinfo. Found by the
  C.L.E.A.R. review of the delta.
- Fix, final (`1c2fe60`): the rule starts at `://` itself, `(:\/\/)\S*@`. The scheme before it
  stays in the text anyway, so matching it bought nothing. Any scheme is covered, and a run
  without `://` is never matched, so long runs of letters are linear. A scratch fuzz of 300 000
  short strings found no userinfo character that the original rule redacted and this one
  does not.
- Test (a new `it` in C3–C5's `describe`, owner's instruction: a time budget, not Vitest's
  timeout, which the test raises to 120 s so the budget decides): about 200 KB of letters before
  a normal URL must be redacted in under 200 ms, with exactly today's output; a row with a
  40-character prefix before the scheme pins the same output (it passed before the fix too). The
  red for the final fix adds two rows to C3's list (`a` plus 32 digits, `postgresql+` plus 31
  digits before `://`).
- Red `46444e3`: the output was right but took 25 228 ms. Green `1ff51af`: 10 of 10 runs under
  the budget. Red `18ff4ae` (the two rows print `s3cret-pw`), green `1c2fe60`: all rows pass 10
  of 10 runs, and each 1 MB timing input takes under 11 ms for a whole `main` run.
- Not covered: a run of `a://` repeated with no `@` stays quadratic (40 000 characters: about
  220 ms), because each `://` scans to the next whitespace for an `@`. A message like that does
  not come from pg.

### Review decisions (gates on the PR #30 follow-ups delta)

The C.L.E.A.R. checklist (fresh subagent, read-only) and the `security-reviewer` agent ran on
`git diff 1008262..HEAD` at `aa5376a`. Both found nothing blocking. As for the earlier gates,
the outputs are saved outside the repository, next to the main checkout, in
`hw5-evidence/16-followups-review/` (`clear-review-pr30-delta.md`,
`security-reviewer-pr30-delta.md`).

- **Taken:** the 32-character scheme bound dropped some redactions (C.L.E.A.R., L), fixed
  test-first (`18ff4ae` / `1c2fe60`, P3 above); the "Not covered" lists gain a cut-off userinfo,
  an unencoded `&` in a query-string password, and text glued to a closing quote, and the
  `redact` JSDoc points to F2's full list (security-reviewer); the test comment no longer
  mentions the bound; P1 and P2 name the line numbers as of `1008262`.
- **Not taken, recorded:**
  - `(?!\S)` instead of `(?!')` after a single-quoted value (C.L.E.A.R., L). A fuzzed
    `password='''password=a'1=Q0Q` prints `1=Q0Q`, but under the doubled-quote reading that text
    is outside the value, the same as `password='x'TAIL` before this PR. `(?!\S)` would hide the
    rest of every message that puts punctuation after a quoted value
    (`(password='x', host=…)`). Listed under "Not covered".
  - A wider timing budget (both reviewers suggested about 2 s). The owner set 200 ms; the 200 KB
    message takes under 1 ms locally since `1c2fe60`, and the regression it guards against
    took about 25 s, so the margin stays wide.
  - Role names (security-reviewer): kept, as decided in P1. Its caveat is an owner check before
    merge: the Vercel build logs are not public (they hold the role name and the target host).
  - The repository slug with the owner's GitHub handle in the Explore section (security-reviewer)
    predates this delta and is the public repository name; no change.
- **Re-check** (C.L.E.A.R. subagent on `aa5376a..bcfb349`): Approve, nothing blocking. It
  confirmed `18ff4ae` fails for the stated reason and `1c2fe60` passes, and its fuzz found nothing
  the original userinfo rule redacted that `(:\/\/)\S*@` misses. Taken: the evidence location is
  stated above, and an unencoded `@` in a query-string password joins F2's "Not covered" list
  (it printed the same at `1008262`).

### Secret-scanning evidence (final submission, 2026-12-14)

The screenshot in the owner's step 3 was replaced by API evidence. `docs/claude/security.md` now
records the output of `gh api repos/Jasmine-G-uo/tablequeue --jq .security_and_analysis`, which
shows `secret_scanning` and `secret_scanning_push_protection` both `enabled`, with the date and
the command. It is the evidence for criterion 7 in place of the image; the owner decides whether
it closes that criterion.
