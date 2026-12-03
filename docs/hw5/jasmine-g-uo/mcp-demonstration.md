# MCP demonstration: checking #9's schema through the read-only database server

The project connects Claude Code to its PostgreSQL database through a read-only MCP server and
uses it inside the TDD loop to check that a migration produced the schema the plan specifies.

- **Configuration:** [`.mcp.json`](../../../.mcp.json) registers `tablequeue-db`, DBHub
  `@bytebase/dbhub@2.1.0`, read-only through [`db/dbhub.toml`](../../../db/dbhub.toml), connected to
  the local Docker database by default (`${MCP_DATABASE_URL:-postgres://tablequeue:tablequeue@localhost:5433/tablequeue}`).
- **Setup docs:** [docs/claude/mcp.md](../../claude/mcp.md) (the `claude mcp add --scope project …`
  command, starting the database, the optional variable, checking with `/mcp`, troubleshooting).
- **Why DBHub:** the reference PostgreSQL server is archived; the comparison is in
  [docs/plans/12-tdd-skill.md](../../plans/12-tdd-skill.md#postgresql-mcp-servers-checked).

## The server in Claude Code

| Screenshot                                                               | Shows                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| [01-mcp-approval.png](screenshots/01-mcp-approval.png)                   | First start in a new worktree: Claude Code asks before running a project server |
| [02-mcp-connected.png](screenshots/02-mcp-connected.png)                 | `/mcp`: `✔ tablequeue-db · 2 tools` under Project MCPs                          |
| [03-mcp-detail.png](screenshots/03-mcp-detail.png)                       | `Status: ✔ connected` and the pinned DBHub command                              |
| [04-mcp-tools-readonly.png](screenshots/04-mcp-tools-readonly.png)       | Both tools marked `read-only`                                                   |
| [08-mcp-query-interactive.png](screenshots/08-mcp-query-interactive.png) | An interactive query of `pg_indexes` showing the partial index's `WHERE`        |

These are re-rendered captures of real sessions; how they were made is in
[README.md](README.md#how-the-screenshots-were-made).

## The workflow: verifying a migration during TDD (#9)

#9's acceptance criteria create two tables (`queue_entries`, `queue_counters`), a unique queue
number per restaurant and day, and a partial unique index that allows one active entry per guest.
The integration tests prove those constraints work. The MCP check answers a different question:
does the database the app will use now have exactly the schema the plan describes? Issue #12 asks
for this check after #9's migration runs.

During the headless `/tdd-issue 9` run, after criterion 3's green commit, the session applied the
migration to the dev database and made four read-only calls. Results are trimmed (`…`) and
reformatted from JSON into short listings; the full session log is kept outside the repo.

```text
[Bash] npm run db:migrate 2>&1 | tail -3
applied 003_queue.sql
```

**1. Tables and columns.** `search_objects` with `object_type: "table"`, `pattern: "queue_%"`,
`detail_level: "full"`:

```text
"name": "queue_counters", "column_count": 3, …
  "indexes": [ { "name": "queue_counters_pkey", "columns": ["restaurant_id", "service_day"], "unique": true, "primary": true } ]
"name": "queue_entries", "column_count": 9, …
  columns: id uuid default gen_random_uuid(), restaurant_id uuid, guest_id uuid, party_size integer,
           service_day date, number integer, status text, joined_at timestamptz, status_changed_at timestamptz (all NOT NULL)
```

Confirms: every `QueueEntry` field from plan §2.2 is a column, and the counter table's primary key
is `(restaurant_id, service_day)`, which the numbering upsert's `ON CONFLICT` needs.

**2. Indexes.** `search_objects` with `object_type: "index"`:

```text
queue_counters_pkey                  (restaurant_id, service_day)          unique, primary
queue_entries_number_key             (restaurant_id, service_day, number)  unique
queue_entries_one_active_per_guest   (restaurant_id, guest_id, service_day) unique
queue_entries_pkey                   (id)                                  unique, primary
```

Confirms the index names and columns, but shows the one-active-entry index as a plain unique
index: the result has no field for a partial index's condition (checked again at
`detail_level: "full"`, which returns the same fields).

**3. Constraints.** `execute_sql` on `pg_constraint`:

```text
queue_entries   queue_entries_guest_id_fkey     FOREIGN KEY (guest_id) REFERENCES users(id)
queue_entries   queue_entries_number_key        UNIQUE (restaurant_id, service_day, number)
queue_entries   queue_entries_party_size_check  CHECK (((party_size >= 1) AND (party_size <= 20)))
queue_entries   queue_entries_status_check      CHECK ((status = ANY (ARRAY['waiting'::text, 'called'::text, 'seated'::text, 'skipped'::text, 'cancelled'::text])))
queue_counters  queue_counters_pkey             PRIMARY KEY (restaurant_id, service_day)
…
```

Confirms the party-size range (PRD §4.1) and the five states (PRD §4.2) are enforced by the
database, not only by the domain code.

**4. The partial index's condition.** `execute_sql` on `pg_indexes`:

```text
queue_entries_one_active_per_guest
  CREATE UNIQUE INDEX queue_entries_one_active_per_guest ON public.queue_entries USING btree
  (restaurant_id, guest_id, service_day) WHERE (status = ANY (ARRAY['waiting'::text, 'called'::text]))
```

Confirms the `WHERE status IN ('waiting','called')` that makes it "one **active** entry": a
seated, skipped, or cancelled entry does not block a guest from joining again (US-06).

## Read-only in practice

From pull request 1's verification (headless, `--mcp-config .mcp.json --strict-mcp-config`):

```text
select current_database() as db, current_user as usr   →  "db": "tablequeue", "usr": "tablequeue"
create table mcp_probe(x int)                           →  "code": "READONLY_VIOLATION"
```

With `MCP_DATABASE_URL` set to the test database, the same query returned `tablequeue_test`.

## What it enabled, and what it does not do

- **Before:** the host has no `psql`, so looking at the schema was possible only through
  `docker exec … psql`, a write-capable superuser shell outside the allow rules that has to be
  granted per run.
- **With the server:** the same inspection is read-only, structured, and part of the TDD loop.
  Writes are rejected twice, by DBHub's SQL check and by a read-only transaction. The check
  confirmed something the tests do not show directly: each constraint and index has the name,
  columns, and condition the plan specifies.
- **It does not prove behavior.** It looks; the integration tests prove the constraints reject
  bad rows. It also sees whatever schema the shared local database has, which is the branch that
  migrated last, so it is run from the branch being checked.
