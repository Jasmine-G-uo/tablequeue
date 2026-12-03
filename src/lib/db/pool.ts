import "server-only";
import { Pool, type QueryResultRow } from "pg";
import { withExplicitSslMode } from "./ssl-mode.mjs";

/** Anything that can run a parameterized query: a Pool, a PoolClient inside a transaction, etc. */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[]; rowCount: number | null }>;
}

/** A pool that can lend one connection for a transaction. `pg.Pool` satisfies it. */
export interface Database extends Queryable {
  connect(): Promise<Queryable & { release(): void }>;
}

/** Runs `fn` inside BEGIN/COMMIT on one connection, rolling back if it throws. */
export async function withTransaction<T>(
  db: Database,
  fn: (tx: Queryable) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

let pool: Pool | undefined;

/**
 * The app-wide pool. Library code takes a `Queryable` instead, so tests can pass their own.
 *
 * On Vercel `DATABASE_URL` is Neon's pooled (PgBouncer) URL. Its `sslmode=require` is passed to pg
 * as `sslmode=verify-full` (Neon's advice for node-postgres): the same verified TLS, without pg's
 * alias warning, and unchanged when pg 9 gives `require` libpq's weaker meaning. PgBouncer
 * absorbs many small client pools, so each instance keeps a few connections and closes idle ones
 * after 5 s; a client that dies while idle (for example after an instance suspends) is reported
 * through the error listener below instead of crashing.
 */
export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    pool = new Pool({
      connectionString: withExplicitSslMode(connectionString),
      max: 5,
      idleTimeoutMillis: 5000,
    });
    // An idle client can fail (e.g. the server closes it). Without a listener that error would
    // crash the instance; log the message only, never the connection string.
    pool.on("error", (error) => {
      console.error("database pool error:", error.message);
    });
  }
  return pool;
}
