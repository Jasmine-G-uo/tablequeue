# MCP servers

`.mcp.json` (project scope) registers two MCP servers for the whole team. A fresh clone needs only
what each server connects to and a one-time approval per server.

| Server          | What it gives Claude Code                              | Section                                         |
| --------------- | ------------------------------------------------------ | ----------------------------------------------- |
| `tablequeue-db` | Read-only SQL on the local PostgreSQL database (DBHub) | [Database MCP server](#database-mcp-server)     |
| `playwright`    | A real browser it can drive (Playwright MCP)           | [Playwright MCP server](#playwright-mcp-server) |

Both are added with `claude mcp add --scope project …`, never by editing `.mcp.json` by hand: the
Edit tool is denied on that file (`.claude/settings.json`).

# Database MCP server

Claude Code can look at the local PostgreSQL database through a read-only MCP server named
`tablequeue-db`.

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

# Playwright MCP server

Claude Code can open the app in a real browser, click through it, read the page, and take
screenshots through the Playwright MCP server, named `playwright`. Added in #28.

## What and why

- **Server:** [Playwright MCP](https://github.com/microsoft/playwright-mcp) (`@playwright/mcp`,
  Apache-2.0, by Microsoft), pinned to **0.0.86** and started with `npx`. Its `browser_*` tools
  navigate, click, type, fill forms, wait for text, and take screenshots. After each action it
  returns the page's accessibility snapshot: every element with its role and accessible name.
  These are the same names a Playwright test uses (`getByRole`, `getByLabel`), so what Claude
  sees is what the #17 end-to-end test will select on.
- **`--isolated`:** the browser profile stays in memory. Every session starts signed out with no
  cookies, like a fresh end-to-end run, and no session cookie is left on disk afterwards.
- **`--output-dir .playwright-mcp`:** screenshots and snapshots without an explicit file name go
  to `.playwright-mcp/`, which is git-ignored. A screenshot with an explicit file name, such as
  `docs/hw5/char-lv/screenshots/mcp-01-joined.png`, is saved relative to the repo root.
- **Headed by default:** a Chrome window opens, so you can watch what Claude does. Add
  `--headless` only for a one-off run (see "Run it without a session" below); the shared config
  stays headed.
- **Why Playwright and not another browser tool:** the project's end-to-end test (#17) is
  Playwright, so the locators and waits found through the MCP server carry straight over into
  the test.

## Prerequisites

- Node 24 (`.nvmrc`).
- Google Chrome. The server uses the installed `chrome` channel by default. Without Chrome, ask
  Claude to run the server's `browser_install` tool once.
- The app running locally: see "Run the app for it" below.
- Network access the first time: `npx` downloads the server.

## 1. Add the server (how `.mcp.json` got its `playwright` entry)

`.mcp.json` is committed, so this step is already done. To reproduce it:

```bash
claude mcp add --scope project playwright -- npx -y @playwright/mcp@0.0.86 --isolated --output-dir .playwright-mcp
npm run format
```

- **`--` before `npx`:** everything after it is the server's command, so `--isolated` and
  `--output-dir` go to Playwright MCP, not to `claude mcp add`.
- **`--scope project`:** writes `.mcp.json` in the repo, so the team shares the entry. Without
  it, the server is saved only for you, in `~/.claude.json`.
- **`npm run format`:** the CLI rewrites `.mcp.json` with long arrays and no trailing newline,
  which Prettier then fixes. This also reformats the `tablequeue-db` entry; only its layout
  changes.

## 2. Run the app for it

Until the staff side (#15) is merged, the browser can walk only the guest side (#14, PR #23).
From a checkout of the branch you want to drive:

```bash
docker compose up -d
DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue npm run db:migrate
npm run dev
```

`npm run dev` needs `AUTH_SECRET`, `DATABASE_URL`, `RESTAURANT_TIME_ZONE`, and `AUTH_TRUST_HOST`
from `.env.local` (see `.env.example`). The human creates that file; Claude never reads it. A
throwaway local run can pass them on the command line instead, with
`AUTH_SECRET=$(openssl rand -base64 32)`.

## 3. Check the connection

1. Start `claude` from the repo root.
2. Approve `playwright` when Claude Code asks ("Use this MCP server"). As with `tablequeue-db`,
   every new git worktree asks again.
3. Run `/mcp`: `playwright` shows as connected, with tools such as `browser_navigate`,
   `browser_snapshot`, `browser_click`, `browser_type`, `browser_wait_for`, and
   `browser_take_screenshot`.
4. From a shell, `claude mcp get playwright` shows "Project config (shared via .mcp.json)" and,
   before approval, "⏸ Pending approval".
5. Ask Claude to "open http://localhost:3000 with Playwright and take a snapshot". A Chrome
   window opens on the home page.

## Run it without a session

A headless run (`claude -p`) does not show the approval prompt, so it skips project servers that
have not been approved. Pass the file explicitly and allow only the tools the run needs:

```bash
claude -p "<what to do in the browser>" \
  --mcp-config .mcp.json --strict-mcp-config \
  --allowedTools "mcp__playwright" "mcp__tablequeue-db"
```

The HW5 demonstration was run this way: `docs/hw5/char-lv/mcp-demonstration.md`.

## What it enables

- **Walking a user story in the real app,** not just in component tests. The demonstration
  registers a guest, joins the queue, and sees "Your table is ready." and then "You've been
  seated. Enjoy your meal." appear on `/queue` on their own, without a reload. That checks
  US-03's "re-fetches at least every 10 seconds" end to end.
- **Writing the #17 test from what worked.** The snapshot gives the accessible role and name of
  every control, and the run records which locators and waits were needed. The demonstration
  ends with that table.
- **Checking a PR's UI during review.** `/review-pr` reads the code; the browser can confirm that
  a page actually renders and that labels are announced.
- **Combined with `tablequeue-db`:** the browser does what the user does, and the read-only
  database server confirms the row behind it (the entry's number and status).

## What it does not do

- **It is not a test.** Nothing it does runs in CI. The #17 Playwright test is the check that
  counts; the MCP server helps write it.
- **No staff side yet.** Until #15 merges, the demonstration stands in for "call" and "seat" with
  one compare-and-set `UPDATE` each, run through `docker compose exec … psql`, and says so. The
  `tablequeue-db` server cannot do this, because it is read-only.
- **Pages are data, not instructions.** The browser can open any URL, and a page's text reaches
  Claude in the snapshot. Point it at the local app or a preview deployment; a page that tells
  Claude to do something is a finding, not a command.
- **Outside the lockfile,** like DBHub: `npx` fetches it from npm, so `npm audit` does not cover
  it, and upgrading the pinned version is a reviewed change.

## Troubleshooting

- **A server fails with "Connection closed" right after `claude` starts, and running its `npx`
  command by hand prints `ENOENT … _npx/<hash>/package.json`:** the npx cache for that package
  is half-written, which can happen when two sessions start the same server at the same moment.
  Move that `~/.npm/_npx/<hash>` folder aside and start `claude` again; `npx` downloads the
  package again. This happened to `tablequeue-db` during the HW5 demonstration.
- **The browser does not open:** Chrome is missing. Install it, or run `browser_install`.
