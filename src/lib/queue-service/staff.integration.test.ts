import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { QueueEntry, QueueStatus } from "@/lib/queue/queue";
import { createTestPool, truncate } from "../../../test/db";
import { QUEUE_ENTRY_COLUMNS } from "./entries";
import { RESTAURANT_ID } from "./restaurant";
import { callNextEntry, staffQueue } from "./staff";

const pool = createTestPool();
// 16:00 UTC on the 20th is 01:00 on the 21st in Tokyo, the zone the unit tests use.
const TODAY = "2026-11-21";
const YESTERDAY = "2026-11-20";
const NOW = new Date("2026-11-20T16:30:00Z");
// Staff act on any entry, so the staff id only feeds the domain actor; no users row is needed.
const STAFF_ID = "44444444-4444-4444-8444-444444444444";

/** Every entry in the table, oldest day first, then by number: to show what changed. */
async function allEntries(): Promise<QueueEntry[]> {
  const { rows } = await pool.query<QueueEntry>(
    `SELECT ${QUEUE_ENTRY_COLUMNS} FROM queue_entries ORDER BY service_day, number`,
  );
  return rows;
}

/**
 * A queue entry inserted with plain SQL, bypassing the guest join (#15 Delivery note), each with
 * its own guest so the one-active-entry index never gets in the way. Staff never join, so the
 * day's counter row is not touched.
 */
async function insertEntry(row: {
  number: number;
  status: QueueStatus;
  serviceDay?: string;
  partySize?: number;
}): Promise<QueueEntry> {
  const serviceDay = row.serviceDay ?? TODAY;
  const { rows: guests } = await pool.query<{ id: string }>(
    "INSERT INTO users (email, password_hash) VALUES ($1, 'not-a-real-hash') RETURNING id",
    [`guest-${randomUUID()}@example.com`],
  );
  const joinedAt = new Date(`${serviceDay}T00:${String(row.number).padStart(2, "0")}:00+09:00`);
  const { rows } = await pool.query<QueueEntry>(
    `INSERT INTO queue_entries
       (restaurant_id, guest_id, party_size, service_day, number, status, joined_at, status_changed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
     RETURNING ${QUEUE_ENTRY_COLUMNS}`,
    [RESTAURANT_ID, guests[0].id, row.partySize ?? 2, serviceDay, row.number, row.status, joinedAt],
  );
  return rows[0];
}

beforeEach(() => truncate(pool, ["queue_entries", "queue_counters", "users"]));
afterAll(() => pool.end());

// Acceptance criteria from issue #15 (US-05, US-06, plan §2.3).
describe("staff queue service (PostgreSQL)", () => {
  describe("**Queue list:** The staff page lists today's `waiting` and `called` entries in queue-number order, with number, party size, status, and time joined; entries from earlier days are not shown.", () => {
    it("returns today's waiting and called entries by number, without final ones or earlier days' leftovers", async () => {
      // Inserted out of number order, so the order must come from the query.
      const called5 = await insertEntry({ number: 5, status: "called", partySize: 6 });
      const waiting2 = await insertEntry({ number: 2, status: "waiting", partySize: 4 });
      await insertEntry({ number: 1, status: "seated" });
      await insertEntry({ number: 3, status: "skipped" });
      await insertEntry({ number: 4, status: "cancelled" });
      const waiting6 = await insertEntry({ number: 6, status: "waiting" });
      // Leftovers from yesterday, with lower numbers than any of today's.
      await insertEntry({ number: 1, status: "waiting", serviceDay: YESTERDAY });
      await insertEntry({ number: 2, status: "called", serviceDay: YESTERDAY });

      expect(await staffQueue(pool, { serviceDay: TODAY })).toEqual([waiting2, called5, waiting6]);
    });
  });

  describe('**Call next:** "Call next" changes the lowest-numbered `waiting` entry to `called`; with no `waiting` entries it changes nothing and returns `queue_empty`.', () => {
    it("calls today's lowest-numbered waiting entry and changes nothing else", async () => {
      const seated1 = await insertEntry({ number: 1, status: "seated" });
      const called2 = await insertEntry({ number: 2, status: "called" });
      // #4 before #3, so the choice must come from the number, not the insert order.
      const waiting4 = await insertEntry({ number: 4, status: "waiting" });
      const waiting3 = await insertEntry({ number: 3, status: "waiting" });
      // Yesterday's leftover has the lowest number but is expired (PRD §4.1).
      const leftover1 = await insertEntry({ number: 1, status: "waiting", serviceDay: YESTERDAY });

      const result = await callNextEntry(pool, { staffId: STAFF_ID, now: NOW, serviceDay: TODAY });

      const called3: QueueEntry = { ...waiting3, status: "called", statusChangedAt: NOW };
      expect(result).toEqual({ ok: true, value: called3 });
      expect(await allEntries()).toEqual([leftover1, seated1, called2, called3, waiting4]);
    });

    it("with no waiting entries today changes nothing and returns queue_empty", async () => {
      await insertEntry({ number: 1, status: "called" });
      await insertEntry({ number: 2, status: "seated" });
      await insertEntry({ number: 3, status: "cancelled" });
      await insertEntry({ number: 1, status: "waiting", serviceDay: YESTERDAY });
      const before = await allEntries();

      expect(await callNextEntry(pool, { staffId: STAFF_ID, now: NOW, serviceDay: TODAY })).toEqual(
        { ok: false, error: { code: "queue_empty" } },
      );
      expect(await allEntries()).toEqual(before);
    });
  });
  it.todo(
    '**Call next race:** Two "Call next" presses at the same moment call two different entries, or, if only one entry is waiting, one succeeds and the other returns `queue_empty`.',
  );
  it.todo(
    "**Seat / skip:** A `called` entry can be marked `seated` or `skipped`, and it leaves the active list.",
  );
  it.todo(
    "**Not called:** Seating or skipping an entry that is not `called` fails with `invalid_transition` and changes nothing.",
  );
});
