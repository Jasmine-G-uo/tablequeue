# #12 `/tdd-issue` skill and PostgreSQL MCP

- Issue: #12 (HW5) · This plan covers **pull request 1 only** (skill v1 and MCP)
- Branch: `chore/12-tdd-skill-v1` from `main` · Pull request 2 (`chore/12-tdd-skill-v2`) gets its
  own section after tasks 1 and 2
- Rules the skill encodes: [testing.md](../claude/testing.md),
  [conventions.md](../claude/conventions.md), [workflow.md](../claude/workflow.md),
  [security.md](../claude/security.md)

## Explore findings

_Read-only exploration before any change. Sources: issue #12, `CLAUDE.md` and its imports,
`.claude/settings.json`, `.github/pull_request_template.md`, the existing plans, issues #9 and #14,
`docker-compose.yml`, the npm registry, and the GitHub repositories of the candidate servers
(checked 2026-11-30)._

### What exists today

- No `.claude/skills/`, no `.mcp.json`, no `docs/claude/mcp.md`. `.claude/settings.json` holds the
  allow/deny rules (no `git add -A`, no force-push, no push to `main`, no reading `.env*`) and
  enables the superpowers plugin.
- `docker-compose.yml` runs `postgres:17` on host port **5433** as user `tablequeue` (the image's
  superuser) with databases `tablequeue` (dev, `npm run db:migrate`) and `tablequeue_test`
  (integration tests, created by `db/init/`). The dev database currently has `users`,
  `login_attempts`, and `schema_migrations`.
- Docker Compose names the project after the folder, so `docker compose up -d` inside a second
  worktree starts a second container on the same port and fails with "port is already
  allocated". The database started from the main checkout is the same service and can be reused.
- How red commits were made in #3 (e.g. `fb6ab5d`, `01cadf0`): only the test file changes, and the
  body quotes the failing output (`Cannot find module './queue'`,
  `TypeError: nextQueueNumber is not a function`). In those commits `npm test` and usually
  `npm run typecheck` fail **on purpose**. "Run the self-check before every commit" therefore needs
  a precise meaning for red commits (see the SKILL.md outline).
- The #3 incident (typecheck broken for two green commits because only `npm test` was run) is
  the reason the skill demands the **full** self-check, typecheck included, before green commits.

### PostgreSQL MCP servers checked

| Server                                                 | Distribution   | Maintenance                                                      | Read-only                                                                                    | Notes                                                                                                             |
| ------------------------------------------------------ | -------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `@modelcontextprotocol/server-postgres`                | npm 0.6.2      | **Archived**; npm marks it deprecated ("no security guarantees") | Always (read-only only)                                                                      | Ruled out by the issue                                                                                            |
| **DBHub** (`@bytebase/dbhub`)                          | npm 2.1.0, MIT | Active: 2.1.0 released 2026-11-21, ~4k stars                     | `readonly = true` per tool in a TOML file; SQL parser check **plus** `BEGIN READ ONLY` in PG | Node only, 2 tools (`execute_sql`, `search_objects`); documents itself as the replacement for the archived server |
| Postgres MCP Pro (`crystaldba/postgres-mcp`)           | PyPI / Docker  | Active repo, last release v0.3.0 (2025-05)                       | `--access-mode=restricted`                                                                   | Needs `uv`/Python or Docker; not installed here; adds a second runtime                                            |
| MCP Toolbox for Databases (`googleapis/genai-toolbox`) | Go binary      | Active (v1.18.0, 2026-11-20)                                     | Via custom tool definitions                                                                  | Separate binary download; ~29 tools (~15× DBHub's tool-definition size)                                           |
| `@henkey/postgres-mcp-server`                          | npm 1.0.7      | Last publish 2026-06                                             | No restricted mode found                                                                     | AGPL-3.0; exposes write tools                                                                                     |

### DBHub proof against the local Docker database

Run from a scratch folder (not committed), against the running compose database on port 5433:

1. **Plain stdio run** with a TOML file that sets `readonly = true` on `execute_sql`: startup shows
   both tools locked (`🔒 execute_sql`, `🔒 search_objects`); `select current_database(),
current_user` returned `tablequeue` / `tablequeue`; `search_objects` listed `login_attempts`,
   `schema_migrations`, `users`; `create table …` and `select 1; delete from schema_migrations`
   were both rejected with `READONLY_VIOLATION`.
2. **Through Claude Code.**
   `claude mcp add --scope project tablequeue-db --env 'DSN=${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}' -- npx -y @bytebase/dbhub@2.1.0 --config <toml>`
   wrote the `${…:-…}` text into `.mcp.json` unchanged (single quotes stop the shell expanding it).
   Started with `claude -p --mcp-config .mcp.json`, Claude Code expanded the default, the query
   returned `tablequeue`, and a `create table` was rejected as read-only.
3. **Override.** With `MCP_DATABASE_URL` pointing at `tablequeue_test`, the same query returned
   `tablequeue_test`.
4. **Pitfalls found.**
   - `--env` is variadic: written **before** the server name, it swallows the name
     ("Invalid environment variable format"). The name goes first.
   - DBHub v2 removed `--readonly`; read-only needs `--config <toml>`, and `--config` cannot be
     combined with `--dsn`. The TOML reads the DSN from `${DSN}`, which `.mcp.json` sets from
     `MCP_DATABASE_URL`.
   - The `--config` path is relative to the directory `claude` was started from.
     `${CLAUDE_PROJECT_DIR}` is that same directory, not the git root, so it does not help.
     Started from a subdirectory, the server fails with "Connection closed".
   - Project-scoped servers stay "Pending approval" until each developer approves them once in
     an interactive `claude` session.
   - DBHub loads a `.env` file from the working directory (`.env.local` only when
     `NODE_ENV=development`). The repo has no `.env`, and with `--config` the DSN comes from the
     TOML anyway.
