// Helpers for integration tests: one pool per test file, and a way to start each test clean.
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { testDatabaseUrl } from "./env";

/** A guest row inserted with plain SQL, so no bcrypt runs. Returns the user id. */
export async function insertGuest(pool: Pool): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO users (email, password_hash) VALUES ($1, 'not-a-real-hash') RETURNING id",
    [`guest-${randomUUID()}@example.com`],
  );
  return rows[0].id;
}

export function createTestPool(): Pool {
  return new Pool({ connectionString: testDatabaseUrl(), max: 4 });
}

export async function truncate(pool: Pool, tables: string[]): Promise<void> {
  await pool.query(`TRUNCATE ${tables.join(", ")} RESTART IDENTITY CASCADE`);
}
