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
- Neon is being connected through **Vercel Storage** (the Vercel-managed integration) for
  Production + Preview, with "Create database branch for deployment" on Preview and no prefix.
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
