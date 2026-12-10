import { readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestPool } from "../test/db";
import { testDatabaseUrl } from "../test/env";
import { MIGRATION_LOCK_ID, migrate } from "./migrate.mjs";

// Each run migrates a throwaway schema, so it starts from nothing without touching the shared
// test tables that the other integration files use. The schema name is interpolated into SQL
// below because identifiers can't be bound as parameters; it is a constant generated here from
// a UUID (letters, digits, underscores), never input.
const schema = `migrate_race_${randomUUID().replaceAll("-", "")}`;
const pool = createTestPool();

function urlForSchema(name: string): string {
  const url = new URL(testDatabaseUrl());
  url.searchParams.set("options", `-c search_path=${name}`);
  return url.toString();
}

beforeAll(() => pool.query(`CREATE SCHEMA ${schema}`));
afterAll(async () => {
  await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await pool.end();
});

describe("migrate (PostgreSQL)", () => {
  it("two migrations started at the same moment both succeed and apply each file once", async () => {
    const url = urlForSchema(schema);
    const silent = { log: () => {} };

    const results = await Promise.allSettled([migrate(url, silent), migrate(url, silent)]);

    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    const files = (await readdir(new URL("../db/migrations/", import.meta.url)))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const { rows } = await pool.query<{ name: string }>(
      `SELECT name FROM ${schema}.schema_migrations ORDER BY name`,
    );
    expect(rows.map((r) => r.name)).toEqual(files);
  });
});

describe("migrate: migration lock bound (PostgreSQL)", () => {
  // Each test migrates its own throwaway schema (same naming and cleanup as above).
  const lockSchemas: string[] = [];
  async function freshSchema(): Promise<string> {
    const name = `migrate_lock_${randomUUID().replaceAll("-", "")}`;
    lockSchemas.push(name);
    await pool.query(`CREATE SCHEMA ${name}`);
    return name;
  }
  afterAll(async () => {
    for (const name of lockSchemas) await pool.query(`DROP SCHEMA IF EXISTS ${name} CASCADE`);
  });

  /** Sessions waiting for (not holding) a lock on the given table. */
  async function waitersOn(table: string): Promise<number> {
    const { rows } = await pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND relation = $1::regclass",
      [table],
    );
    return rows[0].n;
  }

  async function pollUntil(done: () => Promise<boolean>, what: string): Promise<void> {
    for (let waited = 0; waited < 3000; waited += 20) {
      if (await done()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`timed out waiting until ${what}`);
  }

  it("Migration gives up with a clear error when another session holds the migration lock longer than the bound (default 60 s).", async () => {
    const url = urlForSchema(await freshSchema());
    const holder = await pool.connect();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let run: Promise<void> | undefined;
    try {
      await holder.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
      run = migrate(url, { log: () => {}, lockTimeoutMs: 200 });
      // Raced against a timer, so an unbounded wait fails the assertion instead of hanging.
      const stillWaiting = new Promise<string>((resolve) => {
        timer = setTimeout(() => resolve("still waiting"), 3000);
      });
      await expect(Promise.race([run, stillWaiting])).rejects.toThrow(
        /gave up after 0\.2 s waiting for the migration lock/,
      );
    } finally {
      clearTimeout(timer);
      await holder.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]).catch(() => {});
      holder.release();
      await run?.catch(() => {}); // settled either way before the schema is dropped
    }
  }, 10_000);

  it("The lock bound applies only to the migration lock, not to the migrations themselves.", async () => {
    const name = await freshSchema();
    const url = urlForSchema(name);
    await migrate(url, { log: () => {} }); // schema_migrations exists from here on
    const blocker = await pool.connect();
    let run: Promise<void> | undefined;
    try {
      // Another session (think: the app mid-transaction) holds the table.
      await blocker.query("BEGIN");
      await blocker.query(`LOCK TABLE ${name}.schema_migrations IN ACCESS EXCLUSIVE MODE`);
      let settled = false;
      run = migrate(url, { log: () => {}, lockTimeoutMs: 200 });
      run.then(
        () => (settled = true),
        () => (settled = true),
      );
      // Measure from the moment the run is queued behind the table lock, however long it took
      // to connect and take the migration lock; then hold well past the 200 ms bound.
      await pollUntil(
        async () => settled || (await waitersOn(`${name}.schema_migrations`)) > 0,
        "the run waits for schema_migrations",
      );
      await new Promise((resolve) => setTimeout(resolve, 600));
      await blocker.query("COMMIT");
      await expect(run).resolves.toBeUndefined();
    } finally {
      await blocker.query("ROLLBACK").catch(() => {}); // only matters if a step above threw
      blocker.release();
      await run?.catch(() => {});
    }
  }, 10_000);
});
