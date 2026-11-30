import type { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestPool, truncate } from "../../../test/db";
import {
  activeQueue,
  nextQueueNumber,
  partiesAhead,
  type QueueEntry,
  type QueueStatus,
} from "@/lib/queue/queue";
import { compareAndSetStatus, loadQueue } from "./entries";
import type { ServiceResult } from "./errors";

const pool = createTestPool();

const RESTAURANT = "00000000-0000-4000-8000-000000000001";
const OTHER_RESTAURANT = "00000000-0000-4000-8000-000000000002";
const DAY = "2026-11-20";
const JOINED = new Date("2026-11-20T18:00:00Z");
const T1 = new Date("2026-11-20T18:30:00Z");
const T2 = new Date("2026-11-20T18:31:00Z");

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

interface NewEntry {
  restaurantId?: string;
  guestId: string;
  partySize?: number;
  serviceDay?: string;
  number: number;
  status: QueueStatus;
  joinedAt?: Date;
}

/** Inserts an entry and returns it as the domain object the queue-service should produce. */
async function insertEntry(row: NewEntry): Promise<QueueEntry> {
  const entry = {
    restaurantId: row.restaurantId ?? RESTAURANT,
    guestId: row.guestId,
    partySize: row.partySize ?? 2,
    serviceDay: row.serviceDay ?? DAY,
    number: row.number,
    status: row.status,
    joinedAt: row.joinedAt ?? JOINED,
    statusChangedAt: row.joinedAt ?? JOINED,
  };
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO queue_entries
       (restaurant_id, guest_id, party_size, service_day, number, status, joined_at, status_changed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      entry.restaurantId,
      entry.guestId,
      entry.partySize,
      entry.serviceDay,
      entry.number,
      entry.status,
      entry.joinedAt,
      entry.statusChangedAt,
    ],
  );
  return { id: rows[0].id, ...entry };
}

async function storedState(id: string): Promise<{ status: string; statusChangedAt: Date }> {
  const { rows } = await pool.query(
    'SELECT status, status_changed_at AS "statusChangedAt" FROM queue_entries WHERE id = $1',
    [id],
  );
  return rows[0];
}

/** Polls until the backend `pid` waits on a lock; throws after the timeout instead of hanging. */
async function waitUntilBlocked(db: Pool, pid: number, { timeoutMs }: { timeoutMs: number }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { rows } = await db.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1", [
      pid,
    ]);
    if (rows[0]?.wait_event_type === "Lock") return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`backend ${pid} was not blocked on a lock within ${timeoutMs} ms`);
}

beforeEach(() => truncate(pool, ["queue_entries", "queue_counters", "users"]));
afterAll(() => pool.end());

// Acceptance criteria from issue #9 (plan §2.3, AD-4).
describe("queue entries (PostgreSQL)", () => {
  describe("**Compare-and-set:** A status update applies only if the entry still has the expected status; when two updates race, exactly one succeeds and the other gets `conflict` and changes nothing.", () => {
    it("applies the update when the entry still has the expected status", async () => {
      const entry = await insertEntry({
        guestId: await createGuest(),
        number: 1,
        status: "called",
      });

      const result = await compareAndSetStatus(pool, {
        id: entry.id,
        from: "called",
        to: "seated",
        now: T1,
      });

      expect(result).toEqual({
        ok: true,
        value: { ...entry, status: "seated", statusChangedAt: T1 },
      });
      expect(await storedState(entry.id)).toEqual({ status: "seated", statusChangedAt: T1 });
    });

    it("returns conflict and changes nothing when the status is no longer the expected one", async () => {
      const entry = await insertEntry({
        guestId: await createGuest(),
        number: 1,
        status: "waiting",
      });

      const result = await compareAndSetStatus(pool, {
        id: entry.id,
        from: "called",
        to: "seated",
        now: T1,
      });

      expect(result).toEqual({ ok: false, error: { code: "conflict" } });
      expect(await storedState(entry.id)).toEqual({ status: "waiting", statusChangedAt: JOINED });
    });

    it("lets exactly one of two racing updates win (Promise.all on two connections)", async () => {
      const entry = await insertEntry({
        guestId: await createGuest(),
        number: 1,
        status: "called",
      });
      const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
      try {
        const results = await Promise.all([
          compareAndSetStatus(a, { id: entry.id, from: "called", to: "seated", now: T1 }),
          compareAndSetStatus(b, { id: entry.id, from: "called", to: "cancelled", now: T2 }),
        ]);

        const winners = results.filter((r) => r.ok);
        const losers = results.filter((r) => !r.ok);
        expect(winners).toHaveLength(1);
        expect(losers).toEqual([{ ok: false, error: { code: "conflict" } }]);

        const winner = winners[0];
        if (!winner.ok) return;
        expect(await storedState(entry.id)).toEqual({
          status: winner.value.status,
          statusChangedAt: winner.value.statusChangedAt,
        });
      } finally {
        a.release();
        b.release();
      }
    });

    it("makes the second update wait on the first one's row lock, then fail with conflict", async () => {
      const entry = await insertEntry({
        guestId: await createGuest(),
        number: 1,
        status: "called",
      });
      const [a, b] = await Promise.all([pool.connect(), pool.connect()]);
      let aInTransaction = false;
      let pending: Promise<ServiceResult<QueueEntry>> | undefined;
      try {
        const bPid: number = (await b.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
        await a.query("BEGIN");
        aInTransaction = true;
        const first = await compareAndSetStatus(a, {
          id: entry.id,
          from: "called",
          to: "seated",
          now: T1,
        });
        expect(first.ok).toBe(true);

        pending = compareAndSetStatus(b, {
          id: entry.id,
          from: "called",
          to: "cancelled",
          now: T2,
        });
        await waitUntilBlocked(pool, bPid, { timeoutMs: 5000 });
        await a.query("COMMIT");
        aInTransaction = false;

        expect(await pending).toEqual({ ok: false, error: { code: "conflict" } });
        expect(await storedState(entry.id)).toEqual({ status: "seated", statusChangedAt: T1 });
      } finally {
        if (aInTransaction) await a.query("ROLLBACK");
        await pending?.catch(() => {}); // let b's update settle before b goes back to the pool
        a.release();
        b.release();
      }
    });
  });
  it("**Today's entries:** Loading the queue for a restaurant and service day returns only that day's entries, as domain `QueueEntry` objects, so the domain functions from #3 work on them unchanged.", async () => {
    // joinedAt runs opposite to number, so ordering by joinedAt or insertion would show.
    const today = async (number: number, status: QueueStatus) =>
      insertEntry({
        guestId: await createGuest(),
        number,
        status,
        joinedAt: new Date(JOINED.getTime() - number * 60_000),
      });
    const n3 = await today(3, "waiting");
    const n1 = await today(1, "seated");
    const n5 = await today(5, "cancelled");
    const n2 = await today(2, "called");
    const n4 = await today(4, "waiting");

    // Not today, or not this restaurant.
    await insertEntry({
      guestId: await createGuest(),
      number: 7,
      status: "waiting",
      serviceDay: "2026-11-19",
    });
    await insertEntry({
      guestId: await createGuest(),
      number: 1,
      status: "waiting",
      serviceDay: "2026-11-21",
    });
    await insertEntry({
      guestId: await createGuest(),
      number: 1,
      status: "waiting",
      restaurantId: OTHER_RESTAURANT,
    });

    const entries = await loadQueue(pool, RESTAURANT, DAY);

    expect(entries).toEqual([n1, n2, n3, n4, n5]);
    expect(typeof entries[0].serviceDay).toBe("string");
    expect(entries[0].joinedAt).toBeInstanceOf(Date);

    // The domain functions from #3 work on the result unchanged.
    expect(activeQueue(entries, DAY).map((e) => e.number)).toEqual([2, 3, 4]);
    expect(partiesAhead(entries, n4.id, DAY)).toBe(1);
    expect(nextQueueNumber(entries, DAY, RESTAURANT)).toBe(6);
  });
});
