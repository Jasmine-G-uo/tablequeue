import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestPool, truncate } from "../../../test/db";

const pool = createTestPool();

const RESTAURANT = "00000000-0000-4000-8000-000000000001";
const OTHER_RESTAURANT = "00000000-0000-4000-8000-000000000002";
const DAY = "2026-11-20";
const NOW = new Date("2026-11-20T18:00:00Z");

let guestCount = 0;

/** A guest row inserted with plain SQL, so no bcrypt runs. */
async function createGuest(): Promise<string> {
  guestCount += 1;
  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO users (email, password_hash) VALUES ($1, 'not-a-real-hash') RETURNING id",
    [`guest${guestCount}@example.com`],
  );
  return rows[0].id;
}

interface EntryRow {
  restaurantId?: string;
  guestId: string;
  partySize?: number;
  serviceDay?: string;
  number: number;
  status?: string;
}

function insertEntry(row: EntryRow) {
  return pool.query(
    `INSERT INTO queue_entries
       (restaurant_id, guest_id, party_size, service_day, number, status, joined_at, status_changed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
    [
      row.restaurantId ?? RESTAURANT,
      row.guestId,
      row.partySize ?? 2,
      row.serviceDay ?? DAY,
      row.number,
      row.status ?? "waiting",
      NOW,
    ],
  );
}

beforeEach(() => truncate(pool, ["queue_entries", "queue_counters", "users"]));
afterAll(() => pool.end());

// Acceptance criteria from issue #9 (plan §2.2–2.3, AD-4).
describe("queue schema (PostgreSQL)", () => {
  it("**Tables:** Migration `003_queue.sql` creates `queue_entries` with every column in plan §2.2 (party size limited to 1–20, status limited to the five states) and `queue_counters` with a primary key on `(restaurant_id, service_day)`.", async () => {
    const { rows: columns } = await pool.query(
      `SELECT column_name AS name, data_type AS type, is_nullable AS nullable
         FROM information_schema.columns
        WHERE table_name = 'queue_entries'
        ORDER BY ordinal_position`,
    );
    expect(columns).toEqual([
      { name: "id", type: "uuid", nullable: "NO" },
      { name: "restaurant_id", type: "uuid", nullable: "NO" },
      { name: "guest_id", type: "uuid", nullable: "NO" },
      { name: "party_size", type: "integer", nullable: "NO" },
      { name: "service_day", type: "date", nullable: "NO" },
      { name: "number", type: "integer", nullable: "NO" },
      { name: "status", type: "text", nullable: "NO" },
      { name: "joined_at", type: "timestamp with time zone", nullable: "NO" },
      { name: "status_changed_at", type: "timestamp with time zone", nullable: "NO" },
    ]);

    // Status: each of the five states is accepted, anything else is not.
    const states = ["waiting", "called", "seated", "skipped", "cancelled"];
    for (const [i, status] of states.entries()) {
      await insertEntry({ guestId: await createGuest(), number: i + 1, status });
    }
    await expect(
      insertEntry({ guestId: await createGuest(), number: 10, status: "pending" }),
    ).rejects.toMatchObject({ code: "23514", constraint: "queue_entries_status_check" });

    // Party size: 1 and 20 are accepted, 0 and 21 are not.
    await insertEntry({ guestId: await createGuest(), number: 11, partySize: 1 });
    await insertEntry({ guestId: await createGuest(), number: 12, partySize: 20 });
    for (const partySize of [0, 21]) {
      await expect(
        insertEntry({ guestId: await createGuest(), number: 13, partySize }),
      ).rejects.toMatchObject({ code: "23514", constraint: "queue_entries_party_size_check" });
    }

    // Counters: primary key on (restaurant_id, service_day).
    const { rows: keys } = await pool.query(
      `SELECT conname AS name, pg_get_constraintdef(oid) AS def
         FROM pg_constraint
        WHERE conrelid = 'queue_counters'::regclass AND contype = 'p'`,
    );
    expect(keys).toEqual([
      { name: "queue_counters_pkey", def: "PRIMARY KEY (restaurant_id, service_day)" },
    ]);
    const insertCounter = () =>
      pool.query(
        "INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES ($1, $2, 1)",
        [RESTAURANT, DAY],
      );
    await insertCounter();
    await expect(insertCounter()).rejects.toMatchObject({
      code: "23505",
      constraint: "queue_counters_pkey",
    });
  });
  it("**Unique number:** A second entry with the same restaurant, service day, and number is rejected by the database.", async () => {
    await insertEntry({ guestId: await createGuest(), number: 1 });

    await expect(insertEntry({ guestId: await createGuest(), number: 1 })).rejects.toMatchObject({
      code: "23505",
      constraint: "queue_entries_number_key",
    });

    // Controls: the same number on another day or at another restaurant is fine.
    await insertEntry({ guestId: await createGuest(), number: 1, serviceDay: "2026-11-21" });
    await insertEntry({ guestId: await createGuest(), number: 1, restaurantId: OTHER_RESTAURANT });
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM queue_entries");
    expect(rows[0].n).toBe(3);
  });
  it.todo(
    "**One active entry:** A second `waiting` or `called` entry for the same guest, restaurant, and service day is rejected by the database, while a new entry after a final one is allowed.",
  );
});
