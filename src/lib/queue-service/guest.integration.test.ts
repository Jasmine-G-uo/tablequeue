import type { QueryResultRow } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "@/lib/db/pool";
import {
  backendPids,
  createTestPool,
  insertEntry,
  insertGuest,
  truncate,
  waitForLockWaiters,
} from "../../../test/db";
import { compareAndSetStatus, loadQueue } from "./entries";
import { cancelEntry, guestStatus, joinQueue } from "./guest";
import { RESTAURANT_ID } from "./restaurant";

const pool = createTestPool();
// A separate one-connection pool for a race test's blocker, so it never starves the joins.
const blockerPool = createTestPool(1);

const DAY = "2026-11-20";
const YESTERDAY = "2026-11-19";
const T1 = new Date("2026-11-20T18:00:00Z");
const T2 = new Date("2026-11-20T18:05:00Z");

async function counterFor(serviceDay: string): Promise<number | undefined> {
  const { rows } = await pool.query<{ last_number: number }>(
    "SELECT last_number FROM queue_counters WHERE restaurant_id = $1 AND service_day = $2",
    [RESTAURANT_ID, serviceDay],
  );
  return rows[0]?.last_number;
}

beforeEach(() => truncate(pool, ["queue_entries", "queue_counters", "users"]));
afterAll(() => Promise.all([pool.end(), blockerPool.end()]));

// Acceptance criteria from issue #14 (US-02, US-04; plan §2.3, AD-4).
describe("guest queue service (PostgreSQL)", () => {
  describe("**Join:** A signed-in guest with no active entry joins with a valid party size; the entry is `waiting` and gets the next number for today, and the first entry of the day gets 1.", () => {
    it("gives the first entry of the day number 1, waiting, stamped with the join time", async () => {
      const guestId = await insertGuest(pool);

      const result = await joinQueue(pool, { guestId, partySize: 4, now: T1, serviceDay: DAY });

      expect(result).toEqual({
        ok: true,
        value: {
          id: expect.any(String),
          restaurantId: RESTAURANT_ID,
          guestId,
          partySize: 4,
          serviceDay: DAY,
          number: 1,
          status: "waiting",
          joinedAt: T1,
          statusChangedAt: T1,
        },
      });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([result.ok && result.value]);
    });

    it("gives the next guest of the day the next number from the day's counter", async () => {
      const first = await insertGuest(pool);
      const second = await insertGuest(pool);

      await joinQueue(pool, { guestId: first, partySize: 2, now: T1, serviceDay: DAY });
      const result = await joinQueue(pool, {
        guestId: second,
        partySize: 3,
        now: T2,
        serviceDay: DAY,
      });

      expect(result).toMatchObject({ ok: true, value: { guestId: second, number: 2 } });
      expect(await counterFor(DAY)).toBe(2);
    });
  });

  describe("**Invalid party size:** An invalid party size is rejected with `invalid_party_size` and no entry is created.", () => {
    // PRD §4.1: a JSON integer from 1 to 20; strings, decimals, null, and missing are rejected.
    it.each([
      ["the string '3'", "3"],
      ["a decimal", 3.5],
      ["null", null],
      ["a missing value", undefined],
      ["0", 0],
      ["21", 21],
    ])("rejects %s without creating an entry or a counter row", async (_case, partySize) => {
      const guestId = await insertGuest(pool);

      const result = await joinQueue(pool, { guestId, partySize, now: T1, serviceDay: DAY });

      expect(result).toEqual({ ok: false, error: { code: "invalid_party_size" } });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([]);
      expect(await counterFor(DAY)).toBeUndefined();
    });
  });

  describe("**Already in queue:** A guest who already has an active entry cannot join (`already_in_queue`) and is shown their existing entry.", () => {
    it.each(["waiting", "called"] as const)(
      "refuses a guest whose entry is %s today and returns that entry",
      async (status) => {
        const guestId = await insertGuest(pool);
        const existing = await insertEntry(pool, { guestId, serviceDay: DAY, number: 1, status });

        const result = await joinQueue(pool, { guestId, partySize: 2, now: T1, serviceDay: DAY });

        expect(result).toEqual({ ok: false, error: { code: "already_in_queue", entry: existing } });
        expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([existing]);
      },
    );

    it("lets a guest join when their only waiting entry is left over from yesterday", async () => {
      const guestId = await insertGuest(pool);
      await insertEntry(pool, { guestId, serviceDay: YESTERDAY, number: 3, status: "waiting" });

      const result = await joinQueue(pool, { guestId, partySize: 2, now: T1, serviceDay: DAY });

      expect(result).toMatchObject({ ok: true, value: { serviceDay: DAY, number: 1 } });
    });
  });

  describe("**Double join:** Two join requests sent at the same moment by the same guest create exactly one entry; the other gets `already_in_queue`, never a server error.", () => {
    /** One ok and one already_in_queue carrying the winner's entry; exactly one row. */
    async function expectOneWinner(results: PromiseSettledResult<unknown>[]) {
      const values = results.map((r) => (r.status === "fulfilled" ? r.value : r.reason));
      const winner = values.find((v) => (v as { ok?: boolean }).ok === true) as
        { ok: true; value: unknown } | undefined;
      expect(winner, `results: ${JSON.stringify(values)}`).toBeDefined();
      expect(values).toEqual(
        expect.arrayContaining([
          winner,
          { ok: false, error: { code: "already_in_queue", entry: winner?.value } },
        ]),
      );
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([winner?.value]);
      // The refused join rolled back, so its counter increment is gone too.
      expect(await counterFor(DAY)).toBe(1);
    }

    it("creates one entry when both requests are sent together", async () => {
      const guestId = await insertGuest(pool);
      const join = () => joinQueue(pool, { guestId, partySize: 2, now: T1, serviceDay: DAY });

      await expectOneWinner(await Promise.allSettled([join(), join()]));
    });

    it("creates one entry when both requests pass the active-entry check before either inserts", async () => {
      // A blocker holds the day's counter row, so both joins read "no active entry" and then wait
      // at the counter; releasing it lets them insert one after the other.
      const guestId = await insertGuest(pool);
      await pool.query(
        "INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES ($1, $2, 0)",
        [RESTAURANT_ID, DAY],
      );
      const pids = await backendPids(pool);
      const blocker = await blockerPool.connect();
      let joins: Promise<PromiseSettledResult<unknown>[]> | undefined;
      try {
        await blocker.query("BEGIN");
        await blocker.query(
          "SELECT 1 FROM queue_counters WHERE restaurant_id = $1 AND service_day = $2 FOR UPDATE",
          [RESTAURANT_ID, DAY],
        );
        const join = () => joinQueue(pool, { guestId, partySize: 2, now: T1, serviceDay: DAY });
        joins = Promise.allSettled([join(), join()]);
        await waitForLockWaiters(pool, { pids, count: 2, timeoutMs: 5000 });
        await blocker.query("COMMIT");
      } finally {
        await blocker.query("ROLLBACK"); // no-op after COMMIT; frees the joins if the wait failed
        blocker.release();
      }
      await expectOneWinner(await joins);
    });

    it("returns conflict, not a server error, when the winner's entry is gone before the loser reloads it", async () => {
      // Same forced overlap as above, so the loser always hits the partial unique index. After its
      // transaction rolls back, joinQueue reloads the guest's entries with db.query, the only call
      // it makes on db itself (the transaction uses db.connect()). This wrapper cancels the
      // winner's entry just before that reload, which is the window plan §2.3 (N5) describes.
      const guestId = await insertGuest(pool);
      const db: Database = {
        connect: () => pool.connect(),
        async query<R extends QueryResultRow>(text: string, values?: unknown[]) {
          await pool.query(
            `UPDATE queue_entries SET status = 'cancelled', status_changed_at = $2
              WHERE guest_id = $1 AND status IN ('waiting', 'called')`,
            [guestId, T2],
          );
          return pool.query<R>(text, values);
        },
      };
      await pool.query(
        "INSERT INTO queue_counters (restaurant_id, service_day, last_number) VALUES ($1, $2, 0)",
        [RESTAURANT_ID, DAY],
      );
      const pids = await backendPids(pool);
      const blocker = await blockerPool.connect();
      let joins: Promise<PromiseSettledResult<unknown>[]> | undefined;
      try {
        await blocker.query("BEGIN");
        await blocker.query(
          "SELECT 1 FROM queue_counters WHERE restaurant_id = $1 AND service_day = $2 FOR UPDATE",
          [RESTAURANT_ID, DAY],
        );
        const join = () => joinQueue(db, { guestId, partySize: 2, now: T1, serviceDay: DAY });
        joins = Promise.allSettled([join(), join()]);
        await waitForLockWaiters(pool, { pids, count: 2, timeoutMs: 5000 });
        await blocker.query("COMMIT");
      } finally {
        await blocker.query("ROLLBACK"); // no-op after COMMIT; frees the joins if the wait failed
        blocker.release();
      }

      const values = (await joins).map((r) => (r.status === "fulfilled" ? r.value : r.reason));
      expect(values).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ ok: true }),
          { ok: false, error: { code: "conflict" } },
        ]),
      );
      const rows = await loadQueue(pool, RESTAURANT_ID, DAY);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ guestId, number: 1, status: "cancelled" });
      expect(await counterFor(DAY)).toBe(1);
    });
  });

  describe("**Different numbers:** Join requests sent at the same moment by different guests always get different queue numbers.", () => {
    it("gives eight guests joining at once on a fresh day the numbers 1 to 8", async () => {
      // No counter row yet, so even the first join of the day races (plan §2.3).
      const guests = await Promise.all(Array.from({ length: 8 }, () => insertGuest(pool)));

      const results = await Promise.all(
        guests.map((guestId) =>
          joinQueue(pool, { guestId, partySize: 2, now: T1, serviceDay: DAY }),
        ),
      );

      const numbers = results.map((r) => (r.ok ? r.value.number : r.error.code));
      expect([...numbers].sort((a, b) => Number(a) - Number(b))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(await counterFor(DAY)).toBe(8);
    });
  });

  describe("**Join again:** A guest whose last entry was `skipped` can join again and gets a new queue number (the test inserts the skipped entry directly).", () => {
    it("gives a guest whose entry number 4 was skipped today a new waiting entry, number 5", async () => {
      const guestId = await insertGuest(pool);
      // insertEntry also raises the day's counter to 4, as a real join would have.
      const skipped = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 4,
        status: "skipped",
      });

      const result = await joinQueue(pool, { guestId, partySize: 3, now: T2, serviceDay: DAY });

      expect(result).toMatchObject({
        ok: true,
        value: { guestId, status: "waiting", number: 5, partySize: 3, joinedAt: T2 },
      });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([
        skipped,
        result.ok && result.value,
      ]);
    });
  });

  describe("**Status page:** With no active entry, the page shows the join form; with one, it shows the queue number, party size, status, and (while `waiting`) parties ahead.", () => {
    it("returns only the guest's own waiting entry and the waiting parties ahead of it", async () => {
      const guestId = await insertGuest(pool);
      // One guest per active entry: a guest may hold only one waiting/called entry a day.
      const [a, b, c] = await Promise.all([
        insertGuest(pool),
        insertGuest(pool),
        insertGuest(pool),
      ]);
      // Yesterday's leftover entry of the same guest is expired and ignored (PRD §4.1).
      await insertEntry(pool, { guestId, serviceDay: YESTERDAY, number: 1, status: "waiting" });
      await insertEntry(pool, { guestId: a, serviceDay: DAY, number: 1, status: "waiting" });
      await insertEntry(pool, { guestId: b, serviceDay: DAY, number: 2, status: "called" });
      await insertEntry(pool, { guestId: a, serviceDay: DAY, number: 3, status: "seated" });
      await insertEntry(pool, { guestId: b, serviceDay: DAY, number: 4, status: "cancelled" });
      const own = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 5,
        status: "waiting",
      });
      await insertEntry(pool, { guestId: c, serviceDay: DAY, number: 6, status: "waiting" });

      // Only number 1 counts: called and final entries are not ahead (PRD §4.3).
      expect(await guestStatus(pool, { guestId, serviceDay: DAY })).toEqual({
        entry: own,
        partiesAhead: 1,
      });
    });

    it("returns a called entry with no parties-ahead count", async () => {
      const guestId = await insertGuest(pool);
      const own = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 2,
        status: "called",
      });

      expect(await guestStatus(pool, { guestId, serviceDay: DAY })).toEqual({
        entry: own,
        partiesAhead: null,
      });
    });

    it("returns no entry for a guest whose only entry is yesterday's or another guest's", async () => {
      const guestId = await insertGuest(pool);
      const other = await insertGuest(pool);
      await insertEntry(pool, { guestId, serviceDay: YESTERDAY, number: 3, status: "waiting" });
      await insertEntry(pool, { guestId: other, serviceDay: DAY, number: 1, status: "waiting" });

      expect(await guestStatus(pool, { guestId, serviceDay: DAY })).toEqual({
        entry: null,
        partiesAhead: null,
      });
    });
  });

  describe("**Outcome:** After the entry reaches a final state, the page shows the outcome and the join form.", () => {
    it.each(["seated", "skipped", "cancelled"] as const)(
      "returns the guest's %s entry of today with no parties-ahead count",
      async (status) => {
        const guestId = await insertGuest(pool);
        const own = await insertEntry(pool, { guestId, serviceDay: DAY, number: 3, status });

        expect(await guestStatus(pool, { guestId, serviceDay: DAY })).toEqual({
          entry: own,
          partiesAhead: null,
        });
      },
    );

    it("returns the guest's latest final entry when they have several today", async () => {
      const guestId = await insertGuest(pool);
      await insertEntry(pool, { guestId, serviceDay: DAY, number: 2, status: "skipped" });
      const latest = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 5,
        status: "cancelled",
      });

      expect(await guestStatus(pool, { guestId, serviceDay: DAY })).toEqual({
        entry: latest,
        partiesAhead: null,
      });
    });

    it("ignores a final entry from yesterday", async () => {
      const guestId = await insertGuest(pool);
      await insertEntry(pool, { guestId, serviceDay: YESTERDAY, number: 4, status: "seated" });

      expect(await guestStatus(pool, { guestId, serviceDay: DAY })).toEqual({
        entry: null,
        partiesAhead: null,
      });
    });
  });

  describe("**Cancel:** A guest can cancel their own active entry while it is `waiting` or `called`; it becomes `cancelled`, and if it was `waiting` every waiting entry behind it has one fewer party ahead.", () => {
    const ahead = async (guestId: string) =>
      (await guestStatus(pool, { guestId, serviceDay: DAY })).partiesAhead;

    it("cancels the guest's own waiting entry, and every waiting guest behind has one fewer party ahead", async () => {
      const [guestId, first, behind, last] = await Promise.all(
        Array.from({ length: 4 }, () => insertGuest(pool)),
      );
      await insertEntry(pool, { guestId: first, serviceDay: DAY, number: 1, status: "waiting" });
      const own = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 2,
        status: "waiting",
      });
      await insertEntry(pool, { guestId: behind, serviceDay: DAY, number: 3, status: "waiting" });
      await insertEntry(pool, { guestId: last, serviceDay: DAY, number: 4, status: "waiting" });
      expect([await ahead(behind), await ahead(last)]).toEqual([2, 3]);

      const result = await cancelEntry(pool, {
        guestId,
        entryId: own.id,
        now: T2,
        serviceDay: DAY,
      });

      expect(result).toEqual({
        ok: true,
        value: { ...own, status: "cancelled", statusChangedAt: T2 },
      });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toContainEqual({
        ...own,
        status: "cancelled",
        statusChangedAt: T2,
      });
      expect([await ahead(first), await ahead(behind), await ahead(last)]).toEqual([0, 1, 2]);
    });

    it("cancels the guest's own called entry without changing anyone's parties-ahead count", async () => {
      const [guestId, first, behind] = await Promise.all(
        Array.from({ length: 3 }, () => insertGuest(pool)),
      );
      await insertEntry(pool, { guestId: first, serviceDay: DAY, number: 1, status: "waiting" });
      const own = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 2,
        status: "called",
      });
      await insertEntry(pool, { guestId: behind, serviceDay: DAY, number: 3, status: "waiting" });
      expect(await ahead(behind)).toBe(1);

      const result = await cancelEntry(pool, {
        guestId,
        entryId: own.id,
        now: T2,
        serviceDay: DAY,
      });

      expect(result).toEqual({
        ok: true,
        value: { ...own, status: "cancelled", statusChangedAt: T2 },
      });
      expect([await ahead(first), await ahead(behind)]).toEqual([0, 1]);
    });
  });

  describe("**Cancel a final entry:** Cancelling an entry that is already final fails with `invalid_transition`.", () => {
    // No expectedStatus token here: the token rules are criterion 14's.
    it.each([
      ["seated", DAY],
      ["skipped", DAY],
      ["cancelled", DAY],
      ["waiting", YESTERDAY], // a leftover entry is expired, so it is final too (PRD §4.1)
    ] as const)(
      "refuses to cancel the guest's own %s entry of %s and leaves it unchanged",
      async (status, serviceDay) => {
        const guestId = await insertGuest(pool);
        const own = await insertEntry(pool, { guestId, serviceDay, number: 3, status });

        const result = await cancelEntry(pool, {
          guestId,
          entryId: own.id,
          now: T2,
          serviceDay: DAY,
        });

        expect(result).toEqual({
          ok: false,
          error: { code: "invalid_transition", from: status, to: "cancelled" },
        });
        expect(await loadQueue(pool, RESTAURANT_ID, serviceDay)).toEqual([own]);
      },
    );
  });
  describe("**Ownership:** The entry to cancel comes from the session; a request naming another guest's entry fails with `not_found` and changes nothing.", () => {
    it.each(["waiting", "called"] as const)(
      "refuses a guest who names another guest's %s entry with not_found and leaves it unchanged",
      async (status) => {
        const [owner, intruder] = await Promise.all([insertGuest(pool), insertGuest(pool)]);
        const theirs = await insertEntry(pool, {
          guestId: owner,
          serviceDay: DAY,
          number: 1,
          status,
        });
        const mine = await insertEntry(pool, {
          guestId: intruder,
          serviceDay: DAY,
          number: 2,
          status: "waiting",
        });

        const result = await cancelEntry(pool, {
          guestId: intruder,
          entryId: theirs.id,
          expectedStatus: status,
          now: T2,
          serviceDay: DAY,
        });

        expect(result).toEqual({ ok: false, error: { code: "not_found" } });
        expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([theirs, mine]);
      },
    );

    it.each([
      ["a malformed id", "not-a-uuid"],
      ["an empty id", ""],
      ["a missing id", null],
    ])("answers %s with not_found, never a database error", async (_case, entryId) => {
      const guestId = await insertGuest(pool);
      const own = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 1,
        status: "waiting",
      });

      const result = await cancelEntry(pool, { guestId, entryId, now: T2, serviceDay: DAY });

      expect(result).toEqual({ ok: false, error: { code: "not_found" } });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([own]);
    });

    // security-reviewer on #23: every guest query is scoped to this deployment's restaurant
    // (AD-2), as the join and status reads already are.
    it("answers the guest's own entry at another restaurant with not_found and leaves it unchanged", async () => {
      const OTHER_RESTAURANT = "99999999-9999-4999-8999-999999999999";
      const guestId = await insertGuest(pool);
      const own = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 1,
        status: "waiting",
      });
      await pool.query("UPDATE queue_entries SET restaurant_id = $1 WHERE id = $2", [
        OTHER_RESTAURANT,
        own.id,
      ]);

      const result = await cancelEntry(pool, {
        guestId,
        entryId: own.id,
        expectedStatus: "waiting",
        now: T2,
        serviceDay: DAY,
      });

      expect(result).toEqual({ ok: false, error: { code: "not_found" } });
      expect(await loadQueue(pool, OTHER_RESTAURANT, DAY)).toEqual([
        { ...own, restaurantId: OTHER_RESTAURANT },
      ]);
    });
  });
  describe("**Cancel race:** If staff seat or skip the entry at the same moment the guest cancels it, exactly one succeeds and the other fails with `conflict`.", () => {
    // The staff side is the #9 compare-and-set helper, so this does not wait for #15 (Delivery).
    async function calledEntry() {
      const guestId = await insertGuest(pool);
      const entry = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 1,
        status: "called",
      });
      return { guestId, entry };
    }
    const cancelAsShown = (guestId: string, entryId: string) =>
      cancelEntry(pool, { guestId, entryId, expectedStatus: "called", now: T2, serviceDay: DAY });

    it.each(["seated", "skipped"] as const)(
      "lets exactly one of the guest's cancel and staff's %s win when both are sent together",
      async (to) => {
        const { guestId, entry } = await calledEntry();
        const staff = () =>
          compareAndSetStatus(pool, { id: entry.id, from: "called", to, now: T2 });

        const [guest, staffResult] = await Promise.all([cancelAsShown(guestId, entry.id), staff()]);

        const conflict = { ok: false, error: { code: "conflict" } };
        const winner = guest.ok ? "cancelled" : to;
        expect(guest.ok ? staffResult : guest).toEqual(conflict);
        expect(guest.ok || staffResult.ok).toBe(true);
        expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([
          { ...entry, status: winner, statusChangedAt: T2 },
        ]);
      },
    );

    it("gives the guest conflict when their cancel waits on staff's uncommitted seat", async () => {
      const { guestId, entry } = await calledEntry();
      const pids = await backendPids(pool);
      const staff = await blockerPool.connect();
      let cancel: ReturnType<typeof cancelAsShown> | undefined;
      try {
        await staff.query("BEGIN");
        await compareAndSetStatus(staff, { id: entry.id, from: "called", to: "seated", now: T1 });
        cancel = cancelAsShown(guestId, entry.id);
        await waitForLockWaiters(pool, { pids, count: 1, timeoutMs: 5000 });
        await staff.query("COMMIT");
      } finally {
        await staff.query("ROLLBACK"); // no-op after COMMIT; frees the cancel if the wait failed
        staff.release();
      }

      expect(await cancel).toEqual({ ok: false, error: { code: "conflict" } });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([
        { ...entry, status: "seated", statusChangedAt: T1 },
      ]);
    });

    it("gives the guest conflict, not invalid_transition, when staff seated the entry before the guest's cancel arrived", async () => {
      const { guestId, entry } = await calledEntry();
      await compareAndSetStatus(pool, { id: entry.id, from: "called", to: "seated", now: T1 });

      expect(await cancelAsShown(guestId, entry.id)).toEqual({
        ok: false,
        error: { code: "conflict" },
      });
      expect(await loadQueue(pool, RESTAURANT_ID, DAY)).toEqual([
        { ...entry, status: "seated", statusChangedAt: T1 },
      ]);
    });

    it("gives staff conflict when the guest's cancel landed first", async () => {
      const { guestId, entry } = await calledEntry();
      await cancelAsShown(guestId, entry.id);

      expect(
        await compareAndSetStatus(pool, { id: entry.id, from: "called", to: "skipped", now: T2 }),
      ).toEqual({ ok: false, error: { code: "conflict" } });
    });

    it("keeps invalid_transition when the shown status is the entry's final status", async () => {
      const guestId = await insertGuest(pool);
      const entry = await insertEntry(pool, {
        guestId,
        serviceDay: DAY,
        number: 1,
        status: "seated",
      });

      const result = await cancelEntry(pool, {
        guestId,
        entryId: entry.id,
        expectedStatus: "seated",
        now: T2,
        serviceDay: DAY,
      });

      expect(result).toEqual({
        ok: false,
        error: { code: "invalid_transition", from: "seated", to: "cancelled" },
      });
    });

    it.each([
      ["an unknown status", "bogus"],
      ["null", null],
      ["a number", 42],
    ])("treats %s as no shown status, never a server error", async (_case, expectedStatus) => {
      const { guestId, entry } = await calledEntry();

      const result = await cancelEntry(pool, {
        guestId,
        entryId: entry.id,
        expectedStatus,
        now: T2,
        serviceDay: DAY,
      });

      expect(result).toEqual({
        ok: true,
        value: { ...entry, status: "cancelled", statusChangedAt: T2 },
      });
    });
  });
});
