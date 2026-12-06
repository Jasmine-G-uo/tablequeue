import { readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestPool } from "../test/db";
import { testDatabaseUrl } from "../test/env";
import { migrate } from "./migrate.mjs";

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
  it.todo(
    "Migration gives up with a clear error when another session holds the migration lock longer than the bound (default 60 s).",
  );
  it.todo("The lock bound applies only to the migration lock, not to the migrations themselves.");
});
