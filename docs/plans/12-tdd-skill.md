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

## Plan

### Decisions

| Topic         | Choice                                                                                                                            | Why                                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server    | **DBHub `@bytebase/dbhub@2.1.0`**, pinned exactly, run with `npx -y`                                                              | Maintained, npm (the stack is already Node 24; no Python or extra binary), read-only enforced by the parser and by PostgreSQL, proven above |
| Read-only     | `db/dbhub.toml`: one source `local` with `dsn = "${DSN}"`; `execute_sql` `readonly = true`, `max_rows = 200`; `search_objects` on | Only way to get read-only in v2; the file holds no credentials                                                                              |
| Connection    | `.mcp.json` `env.DSN = "${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}"`                         | The exact string from the issue: local Docker by default, never production; `tablequeue:tablequeue` is the public local-only compose value  |
| Server name   | `tablequeue-db` (tools appear as `mcp__tablequeue-db__execute_sql` / `__search_objects`)                                          | Says what it is connected to                                                                                                                |
| Version pin   | Exact version in `.mcp.json`, not `@latest` and not a devDependency                                                               | Reproducible and no silent upgrade (A08); no `package.json`/lockfile change, so no lockfile conflicts with #9 running in parallel           |
| Approval      | Each developer approves the server once; no `enableAllProjectMcpServers` / `enabledMcpjsonServers` in `settings.json`             | Keeps Claude Code's trust prompt for a tool that runs code from npm                                                                         |
| Skill trigger | `disable-model-invocation: true`, `argument-hint: <issue-number>`                                                                 | The skill makes commits, so a human starts it with `/tdd-issue 9`; Claude never starts it on its own                                        |
| Stop point    | The skill commits locally and **stops before any push or PR**, ending with a report                                               | Stricter than `CLAUDE.md` on purpose (issue #12): the human sees every step before it leaves the machine                                    |
| CLAUDE.md     | One line under "How we work", a pointer (not an `@` import)                                                                       | `CLAUDE.md` stays short; the skill loads only when invoked                                                                                  |

### Files

| File                                | Change                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.claude/skills/tdd-issue/SKILL.md` | New: the skill (outline below)                                                                                                                               |
| `.mcp.json`                         | New: written by the `claude mcp add --scope project …` command in `mcp.md`, then `npm run format`                                                            |
| `db/dbhub.toml`                     | New: DBHub read-only config (an extra file the issue does not list; DBHub v2 needs it for read-only)                                                         |
| `docs/claude/mcp.md`                | New: reproduce and use the MCP setup (outline below)                                                                                                         |
| `CLAUDE.md`                         | One line: ``- Build an issue test-first with `/tdd-issue <n>` (`.claude/skills/tdd-issue/`); the read-only database MCP is set up in `docs/claude/mcp.md`.`` |
| `docs/plans/12-tdd-skill.md`        | This file; updated if a decision changes during implementation                                                                                               |

### SKILL.md outline (v1)

Frontmatter:

```yaml
name: tdd-issue
description: Use when the human runs /tdd-issue <issue-number> to build a TableQueue GitHub issue test-first, one acceptance criterion at a time, ending with local commits for review
disable-model-invocation: true
argument-hint: <issue-number>
```

Body sections, each written as direct instructions:

1. **Purpose and stop point.** Carry issue `$ARGUMENTS` from acceptance criteria to local
   red/green/refactor commits. Never push, open a PR, or comment on GitHub; stop and report. If no
   issue number was given, ask for it.
2. **Before starting (stop if any fails).** Read `gh issue view <n>`: its acceptance criteria and
   every PRD / plan section it cites. Confirm the current branch is the issue's branch, not `main`,
   and that the working tree is clean. Confirm `docs/plans/<n>-<slug>.md` exists with a plan;
   if it does not, stop and say Explore/Plan come first (workflow.md). If a criterion is too
   vague to become a failing test, stop and ask; do not reinterpret it.
3. **Step 1: descriptions.** Put one `it.todo` per criterion in the test file the plan names
   (`foo.test.ts` for unit, `foo.integration.test.ts` for database work). Copy the criterion text
   word for word, only dropping Markdown markers such as `**`. Commit alone:
   `test(<scope>): add test descriptions from issue (#n)`.
4. **Step 2: red, per criterion, in issue order.** Turn one todo into real tests and change only
   test files. Run just that file and read the output. It must fail **for the expected reason**
   (missing export, wrong value, missing table). A syntax error, a typo, or a missing database
   does not count; fix the test and rerun. If it passes on the first run, stop and report: the
   behavior already exists or the test checks nothing. Commit
   `test(<scope>): [red] <behavior> (#n)` with the key failing lines in the body.
5. **Step 3: green.** Write the minimum code that makes that test pass and change no test file.
   Commit `feat(<scope>): [green] <behavior> (#n)`.
6. **Step 4: refactor (only if worth it).** Keep everything green and change no test behavior.
   Commit `refactor(<scope>): <what> (#n)`. Then go to the next criterion.
7. **Self-check before every commit.** Run
   `npm run lint && npm run format:check && npm run typecheck && npm test`, plus
   `npm run test:integration` when the change touches the database or auth (start the database
   first, see `docs/claude/mcp.md`). Green, refactor, and descriptions commits need every command
   to pass. A red commit needs lint and format to pass, and the only test (and typecheck) failures
   may be the new test's expected ones; list them in the body. Read the output each time; a
   passing `npm test` alone is not enough (the #3 typecheck incident).
8. **Committing.** Stage files by name; never `git add -A`, `git add .`, or `git commit -a`. Use
   the formats in `conventions.md`, a body that says why, and the `Co-Authored-By:` trailer. Use
   one commit per step.
9. **Database checks (optional).** After a migration runs, the `tablequeue-db` MCP tools may be
   used to look at the schema (tables, keys, indexes). It is read-only and for looking only. The
   tests remain the proof, and the MCP is never used to change data.
10. **Constraints (never).**
    - Never weaken, skip, or delete a test: no `.skip`, `.only`, `.todo` back-conversion, loosened
      assertions, lowered coverage thresholds, or changed CI checks.
    - Never write implementation code before a failing test for it is committed.
    - Never read, print, or `cat` `.env` / `.env.local` or any secret. New variables go into
      `.env.example`.
    - Never add behavior the criteria do not ask for.
11. **When to stop and ask.** A vague criterion, a red test that fails for the wrong reason
    after one fix, a test that passes on its first run, an unrelated failing check, a missing
    database or tool, or any rule conflict. Stop, explain, wait.
12. **Expected behavior and final report.** The human sees one commit per step and a
    one-line status after each cycle. At the end, print a table of criteria → red / green /
    refactor SHAs (the format of `docs/plans/3-queue-domain.md`), the self-check result, and
    anything left open. Then stop, without pushing, and say the next step (review, then push
    and open the PR).

Target length: under ~120 lines, so it stays readable and cheap to load.

### docs/claude/mcp.md outline

1. **What and why:** DBHub, read-only, local Docker database by default; why not the archived
   reference server (table above, condensed).
2. **Prerequisites:** Node 24, Docker.
3. **Start the local database:** `docker compose up -d` from the repo root, then
   `npm run db:migrate`. In a second worktree, reuse the database already on port 5433 instead of
   starting another one.
4. **Add the server (how `.mcp.json` was made):** the exact `claude mcp add --scope project
tablequeue-db --env 'DSN=${MCP_DATABASE_URL:-…}' -- npx -y @bytebase/dbhub@2.1.0 --config
db/dbhub.toml` command, why the single quotes matter, why the name goes before `--env`, and that
   the file is already committed, so a fresh clone needs nothing but approval.
5. **Optional `MCP_DATABASE_URL`:** for example to look at `tablequeue_test`; it must never point
   at production; export it in the shell before starting `claude`.
6. **Check the connection:** start `claude` **from the repo root**, approve `tablequeue-db`, run
   `/mcp` → `tablequeue-db · connected`; `claude mcp get tablequeue-db` shows "Project config".
   Troubleshooting: "Connection closed" (database not running, or `claude` started outside the
   root), "Pending approval".
7. **What it enables:** inspecting tables, columns, keys, and indexes (`search_objects`) and
   running `SELECT`s (`execute_sql`, max 200 rows) while building, e.g. confirming after #9's
   migration that `queue_entries`, the `queue_counters` primary key, and the one-active-entry index
   exist. What it does not do: writes are rejected (`READONLY_VIOLATION`); it is not a permission
   boundary, because the local user is a superuser, which is acceptable only for this throwaway
   local database.

### Verification

1. `npm run lint && npm run format:check && npm run typecheck && npm test` passes (Prettier also
   checks `.mcp.json` and the Markdown files).
2. `claude mcp get tablequeue-db` from the repo root: scope "Project config", command
   `npx -y @bytebase/dbhub@2.1.0 --config db/dbhub.toml`, env `DSN` from `MCP_DATABASE_URL`.
3. `claude -p --mcp-config .mcp.json --strict-mcp-config` from the repo root:
   `select current_database()` returns `tablequeue`, `search_objects` lists the tables, and
   `create table …` returns `READONLY_VIOLATION`. With `MCP_DATABASE_URL` set to the test
   database, it returns `tablequeue_test`.
4. `/mcp` in an interactive session shows `tablequeue-db` connected (the owner takes the HW5
   screenshot).
5. **Skill discovery:** from the repo root, `/tdd-issue` appears in the command list with its
   argument hint, and `claude -p` confirms that the project skill `tdd-issue` is listed.
6. **Skill comprehension check** (cheap, no commits): `claude -p` with questions answered only
   from the skill, such as "what must be true before a red commit?", "what do you do after the
   last criterion?" (expected: report and stop, no push), and "a new test passes on its first
   run; what now?". Wrong answers mean the wording is unclear and gets fixed before review.
7. `grep` confirms no secret is in the diff beyond the public local compose credentials.
8. The real test of the skill is tasks 1 and 2 (#9, #14); their problems become v2 in pull
   request 2.

### Risks

| Risk                                                                            | Mitigation                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| DBHub changes fast (2.0 → 2.1 within days); v2 already removed `--readonly`     | Exact version pin; `mcp.md` names the version; upgrades are a deliberate change                              |
| `npx` downloads and runs code from npm, outside `npm audit` in CI               | Pinned version from a maintained MIT project; per-developer approval prompt; noted in `mcp.md`               |
| Read-only is a guardrail, not a permission boundary (local user is a superuser) | Local throwaway database only; the default can never reach production; overrides should use a read-only role |
| Relative `--config` path fails when `claude` is started outside the repo root   | `mcp.md` says to start from the root and lists the "Connection closed" symptom                               |
| Second worktree's `docker compose up -d` clashes on port 5433                   | `mcp.md` says to reuse the running database                                                                  |
| The skill's red-commit self-check could be read as "all checks must pass"       | The skill spells out what may fail in a red commit; the comprehension check tests it                         |
| The skill's stop point slows work compared with `CLAUDE.md`                     | Intentional for HW5; the retrospective (PR 2) evaluates it                                                   |

### Commit sequence

1. `docs(explore): findings for /tdd-issue skill and PostgreSQL MCP (#12)` (this file, Explore
   part)
2. `docs(plan): plan for /tdd-issue skill v1 and PostgreSQL MCP (#12)` (this file, Plan part)
3. `chore(mcp): add read-only PostgreSQL MCP server via DBHub (#12)`: `.mcp.json`,
   `db/dbhub.toml`
4. `docs(mcp): explain how to reproduce and use the database MCP (#12)`: `docs/claude/mcp.md`
5. `feat(skill): add /tdd-issue skill v1 (#12)`: `.claude/skills/tdd-issue/SKILL.md`
6. `docs(claude): point CLAUDE.md to /tdd-issue and the MCP guide (#12)`
7. After the reviewer approves: push, open the PR with the template (phase → commit table, AI
   disclosure), `Refs #12` (not `Closes`: the use tasks and PR 2 remain).
