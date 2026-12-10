// Helpers for integration tests: one pool per test file, and a way to start each test clean.
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { QueueEntry, QueueStatus } from "@/lib/queue/queue";
import { RESTAURANT_ID } from "@/lib/queue-service/restaurant";
import { testDatabaseUrl } from "./env";

export interface NewEntry {
  guestId: string;
  serviceDay: string;
  number: number;
  status: QueueStatus;
  partySize?: number;
  joinedAt?: Date;
}

/**
 * Inserts an entry directly, bypassing the join path, and returns it as the `QueueEntry` the
 * queue-service should produce. It also raises the day's counter to at least `number`, or the
 * next join's upsert would hand out a number that is already taken (#9's risk note).
 */
export async function insertEntry(pool: Pool, row: NewEntry): Promise<QueueEntry> {
  const joinedAt = row.joinedAt ?? new Date(`${row.serviceDay}T17:00:00Z`);
  const entry = {
    restaurantId: RESTAURANT_ID,
    guestId: row.guestId,
    partySize: row.partySize ?? 2,
    serviceDay: row.serviceDay,
    number: row.number,
    status: row.status,
    joinedAt,
    statusChangedAt: joinedAt,
  };
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO queue_entries
       (restaurant_id, guest_id, party_size, service_day, number, status, joined_at, status_changed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
    [
      entry.restaurantId,
      entry.guestId,
      entry.partySize,
      entry.serviceDay,
      entry.number,
      entry.status,
      joinedAt,
    ],
  );
  await pool.query(
    `INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES ($1, $2, $3)
     ON CONFLICT (restaurant_id, service_day)
     DO UPDATE SET last_number = GREATEST(queue_counters.last_number, EXCLUDED.last_number)`,
    [entry.restaurantId, entry.serviceDay, entry.number],
  );
  return { id: rows[0].id, ...entry };
}

/** A guest row inserted with plain SQL, so no bcrypt runs. Returns the user id. */
export async function insertGuest(pool: Pool): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO users (email, password_hash) VALUES ($1, 'not-a-real-hash') RETURNING id",
    [`guest-${randomUUID()}@example.com`],
  );
  return rows[0].id;
}

export function createTestPool(max = 4): Pool {
  return new Pool({ connectionString: testDatabaseUrl(), max });
}

/**
 * Opens every connection the pool may hold and returns their backend pids, so a race test knows
 * which backends are its own. The connections go back to the pool idle and are reused.
 */
export async function backendPids(pool: Pool): Promise<number[]> {
  const clients = await Promise.all(
    Array.from({ length: pool.options.max ?? 10 }, () => pool.connect()),
  );
  try {
    const pids = await Promise.all(
      clients.map(
        async (c) => (await c.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0].pid,
      ),
    );
    return pids;
  } finally {
    for (const c of clients) c.release();
  }
}

/**
 * Polls until at least `count` of the given backends wait on a lock, and throws after the timeout
 * instead of hanging. Only the test's own pids in this database count, because the local
 * database is shared with other worktrees.
 */
export async function waitForLockWaiters(
  pool: Pool,
  { pids, count, timeoutMs }: { pids: number[]; count: number; timeoutMs: number },
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { rows } = await pool.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid = ANY($1)`,
      [pids],
    );
    if (rows[0].waiting >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(
    `${count} of backends ${pids.join(", ")} were not blocked within ${timeoutMs} ms`,
  );
}

export async function truncate(pool: Pool, tables: string[]): Promise<void> {
  await pool.query(`TRUNCATE ${tables.join(", ")} RESTART IDENTITY CASCADE`);
}
