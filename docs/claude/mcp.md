# Database MCP server

Claude Code can look at the local PostgreSQL database through a read-only MCP server named
`tablequeue-db`. It is registered for the whole team in `.mcp.json` (project scope), so a fresh
clone only needs the database running and a one-time approval.

## What and why

- **Server:** [DBHub](https://github.com/bytebase/dbhub) (`@bytebase/dbhub`, MIT), pinned to
  **2.1.0** and started with `npx`. It has two tools: `search_objects` (schemas, tables, columns,
  indexes) and `execute_sql`.
- **Read-only:** `db/dbhub.toml` sets `readonly = true` on `execute_sql` and caps results at
  200 rows. DBHub checks every statement with the PostgreSQL parser and runs it inside a
  `BEGIN READ ONLY` transaction, so writes fail with `READONLY_VIOLATION`.
- **Connection:** `${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}`.
  By default this is the local Docker database, and it never reaches production. The
  `tablequeue:tablequeue` login is the public local-only value from `docker-compose.yml`, not a
  secret.
- **Why not the reference server:** `@modelcontextprotocol/server-postgres` is archived and marked
  deprecated on npm ("no security guarantees"). The alternatives that were considered are
  compared in [plans/12-tdd-skill.md](../plans/12-tdd-skill.md).

## Prerequisites

- Node 24 (`.nvmrc`). DBHub needs Node ≥ 22.5.
- Docker.
- Network access the first time: `npx` downloads DBHub, so the first start is slow.

## 1. Start the local database and its schema

```bash
docker compose up -d
```

Run this from the repo root. In a second git worktree, do not start another one: the database
from the first checkout is already on port 5433, and a second `docker compose up -d` fails with
"port is already allocated". Reuse it.

`npm run db:migrate` reads `DATABASE_URL` only from `.env.local`. A fresh clone or worktree has
none, so first do one of these:

- The human copies `.env.example` to `.env.local` and fills it in. Claude never reads that file.
- Or pass the URL just for this command:

  ```bash
  DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue npm run db:migrate
  ```

Every worktree shares the one database on port 5433, so its schema is whatever branch ran the
migrations last. Before inspecting a branch's tables, run the migrations from that branch's
worktree. For example, run #9's migrations from the #9 worktree before checking its tables.

## 2. Add the server (how `.mcp.json` was made)

`.mcp.json` is committed, so this step is already done. To reproduce it:

```bash
claude mcp add --scope project tablequeue-db \
  --env 'DSN=${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}' \
  -- npx -y @bytebase/dbhub@2.1.0 --config db/dbhub.toml
npm run format
```

- **Single quotes:** they stop the shell from expanding `${…}`, so `.mcp.json` keeps the
  variable and Claude Code expands it each time it starts the server.
- **Name before `--env`:** `--env` takes several values, so if it comes first it swallows the
  server name ("Invalid environment variable format").
- **`npm run format`:** the CLI writes no trailing newline and long arrays, which Prettier then
  fixes.
- **Why a TOML file:** DBHub 2.x removed the `--readonly` flag. Read-only can only be set in a
  config file, and `--config` cannot be combined with `--dsn`. The file takes the connection from
  `${DSN}`, which `.mcp.json` sets.

## 3. Optional: `MCP_DATABASE_URL`

`MCP_DATABASE_URL` is a **shell** variable. Claude Code reads it when it starts the server, so
setting it in `.env.local` has no effect. To look at another local database, for example the
integration-test database, export it before starting `claude`:

```bash
export MCP_DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue_test
claude
```

Never point it at production. If it must ever point at a shared database, use a read-only
database role (see "What it does not do").

## 4. Check the connection

1. Start `claude` **from the repo root**. The `--config db/dbhub.toml` path is relative to the
   directory `claude` was started in.
2. Approve `tablequeue-db` when Claude Code asks: choose "Use this MCP server". Claude Code
   remembers the choice per project path, so **every new git worktree asks again**. The default
   option is "Continue without using this MCP server", and Esc rejects the server.
3. Run `/mcp`: `tablequeue-db` shows as connected, with the tools `execute_sql` and
   `search_objects`.
4. From a shell, `claude mcp get tablequeue-db` shows the scope as "Project config (shared via
   .mcp.json)". Before you approve it, the status line reads "⏸ Pending approval". The
   environment is printed as `DSN=${MCP_DATABASE_URL}`, without the `:-…` default. That is
   expected: the CLI hides the default, and `.mcp.json` still has it.

Troubleshooting:

- **"Connection closed" / failed:** the database is not running, `claude` was started outside the
  repo root, or `db/dbhub.toml` is missing. With a missing config file, DBHub exits instead of
  starting without read-only (it fails closed).
- **"Pending approval", or the server was rejected by mistake:** run
  `claude mcp reset-project-choices`, start `claude` again, and approve.
- **Node older than 22.5:** DBHub does not start. Use the version in `.nvmrc`.

## What it enables

- Inspecting tables, columns, keys, and indexes with `search_objects` while building, without
  leaving the session or writing a throwaway script.
- Running `SELECT`s with `execute_sql`, for example to check what a migration created. For #9:
  after `003_queue.sql` runs, confirm that `queue_entries` exists, that `queue_counters` has its
  primary key on `(restaurant_id, service_day)`, and that the partial unique index for one
  active entry per guest is there. `search_objects` lists that index as a plain unique index (at
  `detail_level` `summary` and `full`) without its `WHERE` condition; query `pg_indexes` with
  `execute_sql` to see it.
- The tools appear as `mcp__tablequeue-db__search_objects` and `mcp__tablequeue-db__execute_sql`.
  `/tdd-issue` uses them after a migration when the issue asks for the check, but they never
  replace a test.

## What it does not do

- **No writes.** `INSERT`, `UPDATE`, `DELETE`, DDL, and multi-statement tricks are rejected with
  `READONLY_VIOLATION`. Schema changes go through migrations.
- **The read-only setting lives in `db/dbhub.toml`, and DBHub hot-reloads that file.** Changing
  `readonly` to `false` takes effect in the running session at once, with no restart or prompt.
  Claude Code's Edit tool is therefore denied on `db/dbhub.toml` and `.mcp.json`
  (`.claude/settings.json`), the `/tdd-issue` skill forbids editing them, and any change to them
  is a reviewed change. A shell command can still get past a deny rule (see the layered model in
  `security.md`).
- **Not a permission boundary.** Read-only mode is a guardrail. The local `tablequeue` user is a
  superuser, which is acceptable only because this is a throwaway local database.
- **Outside the lockfile.** `npx` fetches DBHub from npm, so `npm audit` in CI does not cover it,
  and DBHub's own dependencies resolve within their version ranges at download time. Upgrading
  the pinned version is a deliberate, reviewed change.
