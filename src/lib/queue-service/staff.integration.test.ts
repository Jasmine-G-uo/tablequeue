import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { QueueEntry, QueueStatus } from "@/lib/queue/queue";
import { createTestPool, truncate } from "../../../test/db";
import { testDatabaseUrl } from "../../../test/env";
import { QUEUE_ENTRY_COLUMNS } from "./entries";
import type { ServiceResult } from "./errors";
import { RESTAURANT_ID } from "./restaurant";
import { callNextEntry, markEntry, staffQueue } from "./staff";

const pool = createTestPool();
// A separate one-connection pool for a race test's blocker, so it never starves the calls.
const blockerPool = new Pool({ connectionString: testDatabaseUrl(), max: 1 });
// 16:00 UTC on the 20th is 01:00 on the 21st in Tokyo, the zone the unit tests use.
const TODAY = "2026-11-21";
const YESTERDAY = "2026-11-20";
const NOW = new Date("2026-11-20T16:30:00Z");
// Staff act on any entry, so the staff id only feeds the domain actor; no users row is needed.
const STAFF_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_RESTAURANT_ID = "00000000-0000-4000-8000-000000000002";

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
  restaurantId?: string;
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
    [
      row.restaurantId ?? RESTAURANT_ID,
      guests[0].id,
      row.partySize ?? 2,
      serviceDay,
      row.number,
      row.status,
      joinedAt,
    ],
  );
  return rows[0];
}

/** The promise's value, or "timed out" if it takes longer than `ms` (the promise keeps running). */
async function within<T>(ms: number, promise: Promise<T>): Promise<T | "timed out"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timed out">((resolve) => {
    timer = setTimeout(() => resolve("timed out"), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs `call` while another transaction holds a row lock on `lockedId`, as a second tablet's call
 * next or a guest's cancel would. The lock is released in `finally`, and a call still pending
 * then is awaited, so no test leaves work running into the next one.
 */
async function whileLocked(
  lockedId: string,
  call: () => Promise<ServiceResult<QueueEntry>>,
): Promise<ServiceResult<QueueEntry> | "timed out"> {
  const blocker = await blockerPool.connect();
  let pending: Promise<ServiceResult<QueueEntry>> | undefined;
  try {
    await blocker.query("BEGIN");
    await blocker.query("SELECT id FROM queue_entries WHERE id = $1 FOR UPDATE", [lockedId]);
    pending = call();
    return await within(2000, pending);
  } finally {
    await blocker.query("ROLLBACK");
    blocker.release();
    await pending?.catch(() => undefined);
  }
}

const callAsStaff = () => callNextEntry(pool, { staffId: STAFF_ID, now: NOW, serviceDay: TODAY });
const markAsStaff = (entryId: unknown, to: "seated" | "skipped") =>
  markEntry(pool, { staffId: STAFF_ID, entryId, to, now: NOW, serviceDay: TODAY });

beforeEach(() => truncate(pool, ["queue_entries", "queue_counters", "users"]));
afterAll(() => Promise.all([pool.end(), blockerPool.end()]));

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
  describe('**Call next race:** Two "Call next" presses at the same moment call two different entries, or, if only one entry is waiting, one succeeds and the other returns `queue_empty`.', () => {
    it("two presses at the same moment with two parties waiting call both, one each", async () => {
      const waiting1 = await insertEntry({ number: 1, status: "waiting" });
      const waiting2 = await insertEntry({ number: 2, status: "waiting" });

      const results = await Promise.all([callAsStaff(), callAsStaff()]);

      const calledIds = results.map((r) => (r.ok ? r.value.id : r.error.code));
      expect(calledIds.sort()).toEqual([waiting1.id, waiting2.id].sort());
      expect((await allEntries()).map((e) => e.status)).toEqual(["called", "called"]);
    });

    it("two presses at the same moment with one party waiting: one calls it, the other gets queue_empty", async () => {
      const waiting1 = await insertEntry({ number: 1, status: "waiting" });

      const results = await Promise.all([callAsStaff(), callAsStaff()]);

      const called = { ...waiting1, status: "called", statusChangedAt: NOW };
      expect(results).toEqual(
        expect.arrayContaining([
          { ok: true, value: called },
          { ok: false, error: { code: "queue_empty" } },
        ]),
      );
      expect(await allEntries()).toEqual([called]);
    });

    // Forced overlap: the other press holds the lowest waiting row, so this one must not wait.
    it("while another press holds the lowest waiting entry, a press calls the next one without waiting", async () => {
      const waiting1 = await insertEntry({ number: 1, status: "waiting" });
      const waiting2 = await insertEntry({ number: 2, status: "waiting" });

      const result = await whileLocked(waiting1.id, callAsStaff);

      const called2 = { ...waiting2, status: "called", statusChangedAt: NOW };
      expect(result).toEqual({ ok: true, value: called2 });
      expect(await allEntries()).toEqual([waiting1, called2]);
    });

    it("while another press holds the only waiting entry, a press gets queue_empty without waiting", async () => {
      const waiting1 = await insertEntry({ number: 1, status: "waiting" });

      const result = await whileLocked(waiting1.id, callAsStaff);

      expect(result).toEqual({ ok: false, error: { code: "queue_empty" } });
      expect(await allEntries()).toEqual([waiting1]);
    });
  });
  describe("**Seat / skip:** A `called` entry can be marked `seated` or `skipped`, and it leaves the active list.", () => {
    it.each(["seated", "skipped"] as const)(
      "marks a called entry %s, and it leaves the active list",
      async (to) => {
        const called1 = await insertEntry({ number: 1, status: "called" });
        const waiting2 = await insertEntry({ number: 2, status: "waiting" });

        const result = await markAsStaff(called1.id, to);

        const marked: QueueEntry = { ...called1, status: to, statusChangedAt: NOW };
        expect(result).toEqual({ ok: true, value: marked });
        expect(await allEntries()).toEqual([marked, waiting2]);
        expect(await staffQueue(pool, { serviceDay: TODAY })).toEqual([waiting2]);
      },
    );

    // The id comes from the form (plan, "Entry id from the form"): anything that is not a UUID
    // must never reach the uuid column, where PostgreSQL would answer 22P02 (a 500).
    it.each([
      ["not a UUID", "not-a-uuid"],
      ["not a string", 42],
      ["missing", null],
      ["a UUID that no entry has", "55555555-5555-4555-8555-555555555555"],
    ])(
      "answers not_found for an entry id that is %s and changes nothing",
      async (_case, entryId) => {
        const called1 = await insertEntry({ number: 1, status: "called" });

        expect(await markAsStaff(entryId, "seated")).toEqual({
          ok: false,
          error: { code: "not_found" },
        });
        expect(await allEntries()).toEqual([called1]);
      },
    );

    // One restaurant per deployment (AD-2), but the lookup still stays inside it, as #14's does.
    it("answers not_found for another restaurant's entry and leaves it unchanged", async () => {
      const other = await insertEntry({
        number: 1,
        status: "called",
        restaurantId: OTHER_RESTAURANT_ID,
      });

      expect(await markAsStaff(other.id, "skipped")).toEqual({
        ok: false,
        error: { code: "not_found" },
      });
      expect(await allEntries()).toEqual([other]);
    });
  });
  describe("**Not called:** Seating or skipping an entry that is not `called` fails with `invalid_transition` and changes nothing.", () => {
    // Every status but called, and a called leftover from yesterday, which is expired (PRD §4.1).
    const notCalled = [
      { status: "waiting", serviceDay: TODAY },
      { status: "seated", serviceDay: TODAY },
      { status: "skipped", serviceDay: TODAY },
      { status: "cancelled", serviceDay: TODAY },
      { status: "called", serviceDay: YESTERDAY },
    ] as const;
    const cases = (["seated", "skipped"] as const).flatMap((to) =>
      notCalled.map((entry) => ({ ...entry, to })),
    );

    it.each(cases)(
      "marking a $status entry from $serviceDay $to fails with invalid_transition and changes nothing",
      async ({ status, serviceDay, to }) => {
        const target = await insertEntry({ number: 1, status, serviceDay });

        expect(await markAsStaff(target.id, to)).toEqual({
          ok: false,
          error: { code: "invalid_transition", from: status, to },
        });
        expect(await allEntries()).toEqual([target]);
      },
    );
  });
});
