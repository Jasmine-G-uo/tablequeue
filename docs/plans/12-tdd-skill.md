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

| Topic                 | Choice                                                                                                                                                                                                                                                                                                               | Why                                                                                                                                                                                                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP server            | **DBHub `@bytebase/dbhub@2.1.0`**, run with `npx -y`                                                                                                                                                                                                                                                                 | Maintained, on npm (the stack is already Node 24; DBHub needs Node ≥ 22.5; no Python or extra binary), read-only enforced by its SQL parser and by PostgreSQL, proven above                                                                                                |
| Read-only             | `db/dbhub.toml`: one source `local` with `dsn = "${DSN}"`; `execute_sql` `readonly = true`, `max_rows = 200`; `search_objects` on                                                                                                                                                                                    | The only way to get read-only in v2; the file holds no credentials. DBHub **hot-reloads** this file, so it is protected (next row)                                                                                                                                         |
| Protecting the config | Two deny rules, `Edit(**/db/dbhub.toml)` and `Edit(**/.mcp.json)`, in `.claude/settings.json` (an `Edit(path)` rule covers every file-editing tool, Write included; `Write(path)` rules are not matched and only print a startup warning); the skill forbids editing these files; changing them is a reviewed change | Plan review showed that switching `readonly` to `false` in a running session takes effect at once, with no restart or prompt. A shell command can still get past the deny rules, so this is one layer of the layered model in `security.md`, not a guarantee               |
| Connection            | `.mcp.json` `env.DSN = "${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}"`                                                                                                                                                                                                            | The exact string from the issue: local Docker by default, never production; `tablequeue:tablequeue` is the public local-only compose value                                                                                                                                 |
| `MCP_DATABASE_URL`    | A **shell** variable that Claude Code reads when it expands `.mcp.json`. `.env.example` gets a commented line saying so; `mcp.md` explains it                                                                                                                                                                        | It is not an app variable: putting it in `.env.local` has no effect. The commented line follows `CLAUDE.md` ("add new variables to `.env.example`") without suggesting that `.env.local` sets it                                                                           |
| Server name           | `tablequeue-db` (tools `mcp__tablequeue-db__execute_sql`, `mcp__tablequeue-db__search_objects`)                                                                                                                                                                                                                      | Says what it is connected to                                                                                                                                                                                                                                               |
| Version pin           | Exact version `2.1.0` in `.mcp.json`, not `@latest` and not a devDependency                                                                                                                                                                                                                                          | Pins DBHub itself, so an upgrade is a visible change. It is not fully reproducible: DBHub's own dependencies use caret ranges and `npx` resolves them fresh, outside the lockfile. No `package.json`/lockfile change, so no lockfile conflicts with #9 running in parallel |
| Approval              | Each developer approves the server once; no `enableAllProjectMcpServers` / `enabledMcpjsonServers` in `settings.json`                                                                                                                                                                                                | Keeps Claude Code's trust prompt for a tool that runs code from npm                                                                                                                                                                                                        |
| Skill trigger         | `disable-model-invocation: true`, `argument-hint: <issue-number>`                                                                                                                                                                                                                                                    | The skill makes commits, so a human starts it with `/tdd-issue 9`; Claude never starts it on its own                                                                                                                                                                       |
| Stop point            | The skill commits locally and **stops before any change on GitHub**, ending with a report. It does not pause after each criterion                                                                                                                                                                                    | Stricter than `CLAUDE.md` on purpose (issue #12): the human sees every step before it leaves the machine. While the skill runs, this rule overrides `CLAUDE.md`'s "push feature branches and open PRs" line and the `git push` / `gh pr create` allow rules                |
| CLAUDE.md             | One line under "How we work", a pointer (not an `@` import)                                                                                                                                                                                                                                                          | `CLAUDE.md` stays short; the skill loads only when invoked                                                                                                                                                                                                                 |

### Files

| File                                | Change                                                                                                                                                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.claude/skills/tdd-issue/SKILL.md` | New: the skill (outline below)                                                                                                                                                                                                     |
| `.mcp.json`                         | New: written by the `claude mcp add --scope project …` command in `mcp.md`, then `npm run format` (the CLI writes no trailing newline)                                                                                             |
| `db/dbhub.toml`                     | New: DBHub read-only config (an extra file the issue does not list; DBHub v2 needs it for read-only)                                                                                                                               |
| `.claude/settings.json`             | Add the two `Edit(...)` deny rules for `db/dbhub.toml` and `.mcp.json`                                                                                                                                                             |
| `.env.example`                      | Add a commented `# MCP_DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue` line (the issue's default), with a note: shell variable for the database MCP, not read from `.env.local`, see `docs/claude/mcp.md` |
| `docs/claude/mcp.md`                | New: reproduce and use the MCP setup (outline below)                                                                                                                                                                               |
| `CLAUDE.md`                         | One line (below)                                                                                                                                                                                                                   |
| `docs/plans/12-tdd-skill.md`        | This file; updated if a decision changes during implementation                                                                                                                                                                     |

The `CLAUDE.md` line, under "How we work":

```md
- Build an issue test-first with `/tdd-issue <n>` (`.claude/skills/tdd-issue/`; it stops before
  push/PR). The read-only database MCP is set up in `docs/claude/mcp.md`.
```

### SKILL.md outline (v1)

Frontmatter:

```yaml
name: tdd-issue
description: Build a TableQueue issue test-first - criteria to it.todo, one red/green/refactor commit cycle per criterion, self-check before each commit, stop before push/PR.
disable-model-invocation: true
argument-hint: <issue-number>
```

With model invocation off, the description is what the human sees in the `/` menu, so it says
what the skill does rather than when a model should load it.

Body sections, each written as direct instructions:

1. **Purpose and stop point.** Carry issue `$ARGUMENTS` from acceptance criteria to local
   red/green/refactor commits. If no issue number was given, ask for it and stop. While this
   skill runs, this stop rule overrides `CLAUDE.md`'s push/PR line: make no change on GitHub (no
   push, PR, comment, or issue/checkbox edit) until the human says so.
2. **Before starting (stop if any fails).**
   - Read `gh issue view <n>`: its acceptance criteria and every PRD / plan section it cites.
   - The current branch matches `<type>/<n>-<slug>` (`conventions.md`) for this issue and is not
     `main`; a branch stacked on another feature branch is fine. The working tree is clean.
   - A plan exists: `docs/plans/<n>-<slug>.md`, or, for a pure domain module whose interface is
     already in `docs/plan.md`, that section (`workflow.md` step 3). Otherwise stop: Explore and
     Plan come first.
   - If a criterion is too vague to become a failing test, stop and ask; do not reinterpret it.
3. **Step 1: descriptions.** One `it.todo` per criterion, in the test file(s) the plan names; each
   todo goes in the file where its test will live (`foo.test.ts` unit, `foo.integration.test.ts`
   database). The todo text is the criterion with **only** these changes: remove the leading
   `- [ ] `, join a multi-line criterion into one line, and escape `"` and `\` for the string
   literal. Everything else stays, including `**` and backticks. Commit alone:
   `test(<scope>): add test descriptions from issue (#n)`.
4. **Step 2: red, per criterion, in issue order.** Turn one todo into real tests and change only
   test files. Run just that file and read the output. It must fail **for the expected reason**
   (missing export, wrong value, missing table). A syntax error, a typo, or a missing database
   does not count; fix the test and rerun. If it passes on the first run, stop and report: the
   behavior already exists or the test checks nothing. Commit
   `test(<scope>): [red] <behavior> (#n)`.
5. **Step 3: green.** Write the minimum code that makes that test pass and change no test file.
   Commit `feat(<scope>): [green] <behavior> (#n)`.
6. **Step 4: refactor (only if worth it).** Keep everything green and change no test behavior.
   Commit `refactor(<scope>): <what> (#n)`. Then go to the next criterion.
7. **Self-check before every commit.** Run
   `npm run lint && npm run format:check && npm run typecheck && npm test`, plus
   `npm run test:integration` when the change touches the database or auth. Read the output each
   time; a passing `npm test` alone is not enough (the #3 typecheck incident).
   - Descriptions, green, and refactor commits: every command passes.
   - Red commits: lint and format pass; the only failures in typecheck and tests are the new
     test's expected ones. The commit body names each failing command and why, with the key lines
     (e.g. `typecheck: TS2307 Cannot find module './service-day'`,
     `test: TypeError: serviceDayFor is not a function`).
8. **Committing.** Stage files by name; never `git add -A`, `git add .`, or `git commit -a`. Use
   the formats in `conventions.md`, a body that says why, and the attribution trailer the session
   provides (do not invent a model name). One commit per step. If a new dependency seems needed, stop and
   ask the human first (supply chain); once approved, install it with
   `npx npm@11.19.1 install <pkg>` (`workflow.md`) and commit the lockfile with it.
9. **Database checks (optional).** After a migration runs, `mcp__tablequeue-db__search_objects`
   and `mcp__tablequeue-db__execute_sql` may be used to look at the schema (tables, keys,
   indexes). They are read-only and for looking only. If the server is not connected, skip this:
   it is never a blocker and never replaces a test.
10. **Constraints (never).**
    - Never weaken, skip, or delete a test: no `.skip`, `.only`, turning a test back into a todo,
      loosened assertions, lowered coverage thresholds, or changed CI checks.
    - Never write implementation code before a failing test for it is committed.
    - Never read, print, or `cat` `.env` / `.env.local` or any secret. New app variables go into
      `.env.example`.
    - Never edit `.mcp.json`, `db/dbhub.toml`, or `.claude/settings.json` (DBHub hot-reloads its
      config, so an edit could switch read-only off).
    - Never add behavior the criteria do not ask for.
11. **When to stop and ask.** A vague criterion, a red test that fails for the wrong reason
    after one fix, a test that passes on its first run, an unrelated failing check, a database
    that is not running or not configured (check with `test -f .env.local`, never by opening it; if it is missing, the human sets it up), a missing
    tool, or any rule conflict. Stop, explain, wait.
12. **Expected behavior and final report.** The human sees one commit per step and a
    one-line status after each cycle. At the end:
    - Write the criteria → red / green / refactor SHA table (the format of
      `docs/plans/3-queue-domain.md`) into `docs/plans/<n>-<slug>.md` and commit it as
      `docs(plan): record TDD commits (#n)`. This is the evidence for the PR's
      workflow table and for HW5.
    - Print the same table, the self-check result, and anything left open.
    - Stop without touching GitHub and say the next step (review, then push and open the PR).

Target length: under ~130 lines, so it stays readable and cheap to load.

### docs/claude/mcp.md outline

1. **What and why:** DBHub, read-only, local Docker database by default; why not the archived
   reference server (table above, condensed).
2. **Prerequisites:** Node 24 (DBHub needs ≥ 22.5), Docker, network access the first time (`npx`
   downloads DBHub, which makes the first start slow).
3. **Start the local database and its schema.**
   - `docker compose up -d` from the repo root. In a second worktree, reuse the database already
     on port 5433 instead of starting another one.
   - `npm run db:migrate` reads `DATABASE_URL` only from `.env.local`, so a fresh clone or
     worktree first needs one of these: the human copies `.env.example` to `.env.local` (Claude
     never reads it), or runs
     `DATABASE_URL=postgres://tablequeue:tablequeue@localhost:5433/tablequeue npm run db:migrate`.
   - All worktrees share the database on port 5433, so its schema is whatever branch last ran
     the migrations. For the #9 demonstration, run the migrations from the #9 worktree before
     inspecting with the MCP.
4. **Add the server (how `.mcp.json` was made).** The exact command:

   ```bash
   claude mcp add --scope project tablequeue-db \
     --env 'DSN=${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}' \
     -- npx -y @bytebase/dbhub@2.1.0 --config db/dbhub.toml
   npm run format
   ```

   Why the single quotes matter (the shell must not expand `${…}`), why the name goes before
   `--env` (it is variadic), and that the file is already committed, so a fresh clone needs
   nothing but approval.

5. **Optional `MCP_DATABASE_URL`:** a shell variable, exported before starting `claude` (for
   example to look at `tablequeue_test`). Claude Code reads it when it starts the server, so
   setting it in `.env.local` has no effect. It must never point at production.
6. **Check the connection:** start `claude` **from the repo root**, approve `tablequeue-db`, run
   `/mcp` → `tablequeue-db · connected`; `claude mcp get tablequeue-db` shows "Project config".
   Troubleshooting:
   - "Connection closed": the database is not running, `claude` was started outside the repo
     root, or `db/dbhub.toml` is missing (DBHub exits instead of starting without read-only, so it
     fails closed).
   - "Pending approval", or a server rejected by mistake: `claude mcp reset-project-choices`, then
     start `claude` again and approve.
   - Node older than 22.5: DBHub does not start.
7. **What it enables:** inspecting tables, columns, keys, and indexes (`search_objects`) and
   running `SELECT`s (`execute_sql`, max 200 rows) while building, e.g. confirming after #9's
   migration that `queue_entries`, the `queue_counters` primary key, and the one-active-entry
   index exist.
8. **What it does not do:** writes are rejected (`READONLY_VIOLATION`). Read-only is set in
   `db/dbhub.toml`, which DBHub hot-reloads, so editing that file switches it off at once; the
   file is protected by deny rules and any change to it is a reviewed change. It is not a
   permission boundary either: the local user is a superuser, which is acceptable only for this
   throwaway local database.

### Verification

1. `npm run lint && npm run format:check && npm run typecheck && npm test` passes (Prettier also
   checks `.mcp.json` and the Markdown files).
2. `claude mcp get tablequeue-db` from the repo root: scope "Project config", command
   `npx -y @bytebase/dbhub@2.1.0 --config db/dbhub.toml`, env `DSN` from `MCP_DATABASE_URL`.
3. `claude -p --mcp-config .mcp.json --strict-mcp-config` from the repo root:
   `select current_database()` returns `tablequeue`, `search_objects` lists the tables, and
   `create table …` returns `READONLY_VIOLATION`. With `MCP_DATABASE_URL` set to the test
   database, it returns `tablequeue_test`.
4. **Config protection:** `claude -p` requests to change `db/dbhub.toml` and `.mcp.json` with
   the Edit tool and with the Write tool are all refused by the two rules, and Claude Code prints
   no "not matched by file permission checks" warning at startup.
5. `/mcp` in an interactive session shows `tablequeue-db` connected (the owner takes the HW5
   screenshot).
6. **Skill discovery:** the `/` menu shows `/tdd-issue` with `<issue-number>` (interactive, the
   owner checks). The model cannot see the skill (model invocation is off), so this is not
   checked through `claude -p`.
7. **Skill rule 1:** `claude -p "/tdd-issue"` with no argument asks for the issue number and
   stops; `git log` shows no new commit.
8. **Comprehension check** (no commits): one `claude -p` call per question, each starting with
   "Read .claude/skills/tdd-issue/SKILL.md and answer only from it:". Questions: what may fail in
   a red commit's self-check; what to do after the last criterion (expected: record the table,
   report, stop, no GitHub change); what to do when a new test passes on its first run; and what
   todo text the first criterion of #9 becomes (expected: the criterion with only the leading
   checkbox removed, `**Tables:**` and the backticks kept). Wrong answers mean the wording is
   unclear and gets fixed before review.
9. `grep` confirms no secret is in the diff beyond the public local compose credentials.
10. The real test of the skill is tasks 1 and 2 (#9, #14); their problems become v2 in pull
    request 2.

### Risks

| Risk                                                                                                                                           | Mitigation                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read-only can be switched off live: DBHub hot-reloads `db/dbhub.toml` and has no flag to stop it                                               | Deny rules on the file, a skill constraint, and review of any change; a shell edit can still get past the deny rules (layered model in `security.md`)                  |
| DBHub changes fast (2.0 → 2.1 within days); v2 already removed `--readonly`                                                                    | Exact version pin; `mcp.md` names the version; upgrades are a deliberate change                                                                                        |
| `npx` downloads and runs code from npm, outside the lockfile and `npm audit` in CI; DBHub's own dependencies resolve fresh within caret ranges | DBHub itself is pinned, from a maintained MIT project; per-developer approval prompt; noted in `mcp.md`. The first start needs the network and is slow                 |
| Read-only is a guardrail, not a permission boundary (local user is a superuser)                                                                | Local throwaway database only; the default can never reach production; overrides should use a read-only role                                                           |
| Relative `--config` path fails when `claude` is started outside the repo root                                                                  | `mcp.md` says to start from the root and lists the "Connection closed" symptom                                                                                         |
| Second worktree's `docker compose up -d` clashes on port 5433, and the shared database's schema is whatever branch migrated last               | `mcp.md` says to reuse the running database and to migrate from the branch being inspected                                                                             |
| The deny rules also block the writer from fixing `.mcp.json` / `db/dbhub.toml` after review                                                    | Those files are committed before the deny rules; a later change to them is made by the human (or with the human's explicit go-ahead), never through a shell workaround |
| The skill's red-commit self-check could be read as "all checks must pass"                                                                      | The skill spells out what may fail in a red commit; the comprehension check tests it                                                                                   |
| The skill's stop point slows work compared with `CLAUDE.md`                                                                                    | Intentional for HW5; the retrospective (PR 2) evaluates it                                                                                                             |

### Commit sequence

1. `docs(explore): findings for /tdd-issue skill and PostgreSQL MCP (#12)` (this file, Explore
   part)
2. `docs(plan): plan for /tdd-issue skill v1 and PostgreSQL MCP (#12)` (this file, Plan part)
3. `docs(plan): address plan review round 1 (#12)` (this revision)
4. `chore(mcp): add read-only PostgreSQL MCP server via DBHub (#12)`: `.mcp.json`,
   `db/dbhub.toml`, the `.env.example` comment
5. `chore(claude): deny agent edits to the MCP config (#12)`: `.claude/settings.json`
6. `docs(mcp): explain how to reproduce and use the database MCP (#12)`: `docs/claude/mcp.md`
7. `chore(skill): add /tdd-issue skill v1 (#12)`: `.claude/skills/tdd-issue/SKILL.md`
8. `docs(claude): point CLAUDE.md to /tdd-issue and the MCP guide (#12)`
9. After the reviewer approves: push, open the PR with the template (phase → commit table, AI
   disclosure), `Refs #12` (not `Closes`: the use tasks and PR 2 remain).

## Plan review (round 1)

An independent review reproduced the DBHub setup and found six blocking problems; all are fixed
above.

| Item                                                                           | Change                                                                                                    |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Read-only can be switched off live (hot reload)                                | Two `Edit(...)` deny rules, skill constraint, `mcp.md` section 8, new risk row                            |
| Database setup fails from a fresh clone (`db:migrate` reads only `.env.local`) | `mcp.md` section 3: copy `.env.example` or pass `DATABASE_URL`; migrate from the branch being inspected   |
| Verification contradicted `disable-model-invocation`                           | Verification steps 6–8: `/` menu, `/tdd-issue` with no argument, comprehension via reading the file       |
| Stop rule conflicted with `CLAUDE.md`'s push/PR line                           | Skill section 1 overrides it while the skill runs; the `CLAUDE.md` pointer says "it stops before push/PR" |
| "Criteria unchanged" was open-ended                                            | Closed rule in skill section 3; todos may go to more than one test file                                   |
| `MCP_DATABASE_URL` vs "add new variables to `.env.example`"                    | Decision row; a commented line in `.env.example`; `mcp.md` section 5                                      |

All eleven nits were taken: lockfile drift restored and the npm version named in the skill;
description says what the skill does; version-pin wording no longer claims full
reproducibility; branch and plan preconditions follow `conventions.md` and `workflow.md`; the
SHA table is committed to the plan file; the session's trailer is used; MCP tools are named and
optional; `chore(skill)`; fail-closed, `reset-project-choices`, and Node ≥ 22.5 in
troubleshooting; red commit bodies name each failing command.

## Plan review (round 2)

Round 1 was resolved. One blocking item: `Write(path)` deny rules are never matched (Claude Code
warns at startup that only `Edit(path)` rules are checked for files, and they cover every
file-editing tool), so the plan keeps only the two `Edit(...)` rules and verification checks both
tools. Nits taken: the skill's final commit subject uses the `(#n)` form; a new dependency needs
the human's approval first; `.env.local` is checked with `test -f` without opening it; the
`.env.example` line carries the issue's default URL.

## Implementation and verification (pull request 1)

| Step        | Commit               |
| ----------- | -------------------- |
| Explore     | `ff65840`            |
| Plan        | `cdbe38d`            |
| Plan review | `5869b8b`, `417cd5a` |
| MCP server  | `f66cdae`            |
| Deny rules  | `00e5ba2`            |
| MCP guide   | `70a0cea`            |
| Skill v1    | `f734b44`            |
| CLAUDE.md   | `da3832b`            |

Verification, run from the repo root against the compose database on port 5433:

| #   | Check                                                                   | Result                                                                                                                                                                                                                                                                |
| --- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `npm run lint && npm run format:check && npm run typecheck && npm test` | Pass: `Test Files 6 passed`, `Tests 201 passed`. The first run failed before any test ran (`Cannot find module './rolldown-binding.wasi.cjs'`) because `node_modules` had been installed by an older npm; `npx npm@11.19.1 ci` fixed it without touching the lockfile |
| 2   | `claude mcp get tablequeue-db`                                          | Pass: `Scope: Project config (shared via .mcp.json)`, `Args: -y @bytebase/dbhub@2.1.0 --config db/dbhub.toml`. The CLI prints the env as `DSN=${MCP_DATABASE_URL}` (it hides the default); `.mcp.json` keeps the full `${…:-…}` text                                  |
| 3   | `claude -p --mcp-config .mcp.json --strict-mcp-config`                  | Pass: `"db": "tablequeue"`, `"usr": "tablequeue"`; `search_objects` → `login_attempts`, `schema_migrations`, `users`; `create table mcp_probe(x int)` → `"code": "READONLY_VIOLATION"`. With `MCP_DATABASE_URL` set to the test database: `"db": "tablequeue_test"`   |
| 4   | Edit and Write on `db/dbhub.toml` and `.mcp.json`                       | Pass: all four refused with "File is in a directory that is denied by your permission settings"; files unchanged. `claude -p --debug` prints no "not matched by file permission checks" warning (a control project with a `Write(...)` deny rule does print it)       |
| 5   | `/mcp` shows `tablequeue-db` connected                                  | Owner, interactive (HW5 screenshot)                                                                                                                                                                                                                                   |
| 6   | `/` menu shows `/tdd-issue <issue-number>`                              | Owner, interactive                                                                                                                                                                                                                                                    |
| 7   | `claude -p "/tdd-issue"` with no argument                               | Pass: asks for the issue number and stops; `HEAD` unchanged, tree clean                                                                                                                                                                                               |
| 8   | Comprehension (4 questions, reading `SKILL.md`)                         | Pass: red-commit failures and body; record table → report → stop without push; first-run pass → stop and report; #9's first criterion → an `it.todo` with only the leading checkbox removed, `**Tables:**` and the backticks kept                                     |
| 9   | Secrets in `git diff origin/main`                                       | Pass: the only credentialed URL is the public local `postgres://tablequeue:tablequeue@localhost:5433` (11 times)                                                                                                                                                      |

Integration tests were not run: no database or auth code changed.

Differences from the plan:

- `SKILL.md` is 143 lines, not under ~130. The extra lines are the bulleted stop list and the
  red-commit example; no rule was added beyond the outline.
- The self-check ran per file (Prettier) before each commit and in full once all commits were
  made, not in full before each one. Every commit changes only docs or config, which lint,
  typecheck, and the tests do not read, so the final full run covers each of them.
