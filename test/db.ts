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

export function createTestPool(): Pool {
  return new Pool({ connectionString: testDatabaseUrl(), max: 4 });
}

export async function truncate(pool: Pool, tables: string[]): Promise<void> {
  await pool.query(`TRUNCATE ${tables.join(", ")} RESTART IDENTITY CASCADE`);
}
