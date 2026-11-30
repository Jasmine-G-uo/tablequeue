# /tdd-issue: database steps

Read from `SKILL.md` before the first integration criterion.

- **A migration edited after it ran.** The runner applies a file once, so in the **test** database
  only, drop that migration's objects and delete its `schema_migrations` row, then rerun:
  `docker exec <container> psql -U tablequeue -d tablequeue_test -c "DROP TABLE IF EXISTS …; DELETE FROM schema_migrations WHERE name = '<file>';"`
  (`<container>` from `docker ps`). This command is not in the allow rules: ask the human, unless
  the run was started with it in `--allowedTools`. Never reset the dev database.
- **MCP checks.** `mcp__tablequeue-db__search_objects` and `mcp__tablequeue-db__execute_sql` look at
  tables, keys, and indexes (`docs/claude/mcp.md`) after `npm run db:migrate`. They are read-only
  and never replace a test. `search_objects` does not show a partial index's `WHERE`; query
  `pg_indexes` for it. Required when the issue asks for them (then a missing server is a stop),
  otherwise optional.
