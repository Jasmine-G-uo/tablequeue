import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as queue from "./queue";
import type { Actor, QueueEntry, QueueStatus } from "./queue";

const STATUSES = ["waiting", "called", "seated", "skipped", "cancelled"] as const;
const DAYS = ["2026-11-19", "2026-11-20", "2026-11-21"] as const;
const RESTAURANT = "00000000-0000-4000-8000-000000000001";
const OTHER_RESTAURANT = "00000000-0000-4000-8000-000000000002";
const GUESTS = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
] as const;

const dateArb = fc.date({
  min: new Date("2026-01-01T00:00:00Z"),
  max: new Date("2027-12-31T23:59:59Z"),
  noInvalidDate: true,
});

/** A well-formed entry: UUID ids, an ISO service day, a party size of 1-20, any status. */
function entryArb(
  fields: {
    restaurantId?: fc.Arbitrary<string>;
    serviceDay?: fc.Arbitrary<string>;
    status?: fc.Arbitrary<QueueStatus>;
  } = {},
): fc.Arbitrary<QueueEntry> {
  return fc.record({
    id: fc.uuid(),
    restaurantId: fields.restaurantId ?? fc.constant(RESTAURANT),
    guestId: fc.constantFrom(...GUESTS),
    partySize: fc.integer({ min: 1, max: 20 }),
    serviceDay: fields.serviceDay ?? fc.constantFrom(...DAYS),
    number: fc.integer({ min: 1, max: 30 }),
    status: fields.status ?? fc.constantFrom(...STATUSES),
    joinedAt: dateArb,
    statusChangedAt: dateArb,
  });
}

/** One restaurant's entries (AD-2) with unique ids and queue numbers unique per day. */
function oneRestaurantQueue(entry: fc.Arbitrary<QueueEntry> = entryArb()) {
  return fc.uniqueArray(entry, {
    comparator: (a, b) => a.id === b.id || (a.serviceDay === b.serviceDay && a.number === b.number),
  });
}

const isActiveOn = (e: QueueEntry, day: string) =>
  e.serviceDay === day && (e.status === "waiting" || e.status === "called");
const ids = (list: QueueEntry[]) => list.map((e) => e.id);

const actorArb: fc.Arbitrary<Actor> = fc.record({
  role: fc.constantFrom("guest", "staff"),
  userId: fc.constantFrom(...GUESTS),
});

// Call next draws from two days and favors waiting entries (3 : 1 against each other status), so
// about 30% of queues hold two or more waiting entries on the queried day (about 30 per 100-run
// property) and about 40% hold none (queue_empty).
const CALL_NEXT_DAYS = [DAYS[0], DAYS[1]] as const;
const callNextQueue = oneRestaurantQueue(
  entryArb({
    serviceDay: fc.constantFrom(...CALL_NEXT_DAYS),
    status: fc.oneof(
      { arbitrary: fc.constant("waiting" as const), weight: 3 },
      { arbitrary: fc.constantFrom("called", "seated", "skipped", "cancelled"), weight: 4 },
    ),
  }),
);

// PRD §4.2, copied here so the transition oracle does not read the code under test.
const ALLOWED = new Set([
  "waiting->called",
  "waiting->cancelled",
  "called->seated",
  "called->skipped",
  "called->cancelled",
]);
const ROLE_FOR_TARGET: Record<QueueStatus, Actor["role"] | undefined> = {
  waiting: undefined,
  called: "staff",
  seated: "staff",
  skipped: "staff",
  cancelled: "guest",
};
const FINAL: readonly QueueStatus[] = ["seated", "skipped", "cancelled"];

// Property criteria from issue #34 (Numbering to Party size), word for word. Each becomes a
// property-based test; see docs/plans/34-property-tests.md.
describe("queue domain properties", () => {
  describe("Numbering: for any list of entries (any statuses, service days, and restaurants), `nextQueueNumber(entries, day, restaurantId)` is 1 when that restaurant has no entries that day and otherwise that restaurant's highest number that day + 1, so it is greater than every number already used; entries from other days, or from other restaurants when `restaurantId` is given, do not change it.", () => {
    it("is 1 or the restaurant's highest number that day + 1, unchanged by other days and restaurants", () => {
      fc.assert(
        fc.property(
          // Any list: two restaurants, three days, numbers may repeat.
          fc.array(entryArb({ restaurantId: fc.constantFrom(RESTAURANT, OTHER_RESTAURANT) })),
          fc.constantFrom(...DAYS),
          fc.option(fc.constantFrom(RESTAURANT, OTHER_RESTAURANT), { nil: undefined }),
          (entries, day, restaurantId) => {
            const counted = entries.filter(
              (e) =>
                e.serviceDay === day &&
                (restaurantId === undefined || e.restaurantId === restaurantId),
            );
            const used = counted.map((e) => e.number);
            const next = queue.nextQueueNumber(entries, day, restaurantId);

            expect(next).toBe(used.length === 0 ? 1 : Math.max(...used) + 1);
            for (const number of used) expect(next).toBeGreaterThan(number);
            // Dropping every entry of another day (or another restaurant, when given) changes nothing.
            expect(queue.nextQueueNumber(counted, day, restaurantId)).toBe(next);
          },
        ),
      );
    });
  });
  describe("Ordering: for any list of one restaurant's entries (AD-2) with queue numbers unique per day, `activeQueue` returns exactly the `waiting` and `called` entries of the given day, in strictly increasing queue-number order, and the result does not change when the input list is shuffled or the `joinedAt` times are changed.", () => {
    it("returns the day's waiting and called entries by number, whatever the input order or join times", () => {
      fc.assert(
        fc.property(
          oneRestaurantQueue().chain((entries) =>
            fc.tuple(
              fc.constant(entries),
              fc.shuffledSubarray(entries, { minLength: entries.length }),
              fc.array(dateArb, { minLength: entries.length, maxLength: entries.length }),
            ),
          ),
          fc.constantFrom(...DAYS),
          ([entries, shuffled, otherJoinTimes], day) => {
            const result = queue.activeQueue(entries, day);
            const numbers = result.map((e) => e.number);

            expect(new Set(ids(result))).toEqual(
              new Set(ids(entries.filter((e) => isActiveOn(e, day)))),
            );
            expect(result).toHaveLength(entries.filter((e) => isActiveOn(e, day)).length);
            // Strictly increasing: sorted ascending with no repeats.
            expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
            expect(new Set(numbers).size).toBe(numbers.length);

            expect(ids(queue.activeQueue(shuffled, day))).toEqual(ids(result));
            const rejoined = entries.map((e, i) => ({ ...e, joinedAt: otherJoinTimes[i] }));
            expect(ids(queue.activeQueue(rejoined, day))).toEqual(ids(result));
          },
        ),
      );
    });
  });
  describe("Parties ahead: for any list of one restaurant's entries with queue numbers unique per day, `partiesAhead` of a `waiting` entry of the day equals the number of `waiting` entries listed before it in `activeQueue`, and is `null` for every other entry.", () => {
    it("counts the waiting entries before a waiting entry in the active queue, and is null otherwise", () => {
      fc.assert(
        fc.property(oneRestaurantQueue(), fc.constantFrom(...DAYS), (entries, day) => {
          const active = queue.activeQueue(entries, day);
          for (const e of entries) {
            const before = active.slice(
              0,
              active.findIndex((a) => a.id === e.id),
            );
            const expected =
              e.serviceDay === day && e.status === "waiting"
                ? before.filter((a) => a.status === "waiting").length
                : null;
            expect(queue.partiesAhead(entries, e.id, day)).toBe(expected);
          }
        }),
      );
    });
  });
  describe("Call next: for any list of one restaurant's entries with queue numbers unique per day, `callNext` by staff returns the lowest-numbered `waiting` entry of the day as `called`, returns `queue_empty` when there is none, and returns `forbidden` for a guest.", () => {
    it("calls the day's lowest-numbered waiting entry for staff, else queue_empty, and refuses guests", () => {
      fc.assert(
        fc.property(
          callNextQueue,
          fc.constantFrom(...CALL_NEXT_DAYS),
          actorArb,
          dateArb,
          (entries, day, actor, now) => {
            // A copy goes in, so a function that mutates its input cannot touch what fast-check shrinks.
            const input = structuredClone(entries);
            const result = queue.callNext(input, actor, now, day);
            const lowest = entries
              .filter((e) => e.serviceDay === day && e.status === "waiting")
              .sort((a, b) => a.number - b.number)[0];

            if (actor.role === "guest") {
              expect(result).toEqual({ ok: false, error: { code: "forbidden" } });
            } else if (lowest === undefined) {
              expect(result).toEqual({ ok: false, error: { code: "queue_empty" } });
            } else {
              expect(result).toEqual({
                ok: true,
                value: { ...lowest, status: "called", statusChangedAt: now },
              });
            }
            expect(input).toEqual(entries);
          },
        ),
      );
    });
  });
  describe("Transition table: for any entry, target status, actor, and service day, `transition` succeeds exactly when the move is in the PRD §4.2 table, the actor has the right role, a guest owns the entry, and the entry is active, and a failure has the code of the first check that fails, in the order `forbidden`, `not_found`, `invalid_transition` (plan §2.2). On success only `status` and `statusChangedAt` change, and on failure the input entry is unchanged. `seated`, `skipped`, and `cancelled` never transition.", () => {
    it("succeeds exactly when table, role, owner and active day allow it, else fails with the first check", () => {
      fc.assert(
        fc.property(
          entryArb(),
          fc.constantFrom(...DAYS),
          dateArb,
          fc.uuid(),
          (generated, day, now, staffId) => {
            const otherGuest = generated.guestId === GUESTS[0] ? GUESTS[1] : GUESTS[0];
            const actors: Record<string, Actor> = {
              staff: { role: "staff", userId: staffId },
              "owning guest": { role: "guest", userId: generated.guestId },
              "other guest": { role: "guest", userId: otherGuest },
            };
            // Every status x target x actor in every sample, so no cell depends on chance.
            for (const from of STATUSES) {
              for (const to of STATUSES) {
                for (const [who, actor] of Object.entries(actors)) {
                  const entry: QueueEntry = { ...generated, status: from };
                  const input = structuredClone(entry);
                  const result = queue.transition(input, to, actor, now, day);
                  const label = `${who}: ${from} -> ${to}, entry day ${entry.serviceDay}, day ${day}`;
                  const role = ROLE_FOR_TARGET[to];
                  const active =
                    entry.serviceDay === day && (from === "waiting" || from === "called");

                  if (role !== undefined && actor.role !== role) {
                    expect(result, label).toEqual({ ok: false, error: { code: "forbidden" } });
                  } else if (actor.role === "guest" && actor.userId !== entry.guestId) {
                    expect(result, label).toEqual({ ok: false, error: { code: "not_found" } });
                  } else if (!active || !ALLOWED.has(`${from}->${to}`)) {
                    expect(result, label).toEqual({
                      ok: false,
                      error: { code: "invalid_transition", from, to },
                    });
                  } else {
                    expect(result, label).toEqual({
                      ok: true,
                      value: { ...entry, status: to, statusChangedAt: now },
                    });
                  }
                  if (!result.ok) expect(input, label).toEqual(entry);
                  if (FINAL.includes(from)) expect(result.ok, label).toBe(false);
                }
              }
            }
          },
        ),
      );
    });
  });
  describe("Party size: `validatePartySize` accepts exactly the integers 1 to 20 and rejects every other generated value (other numbers, strings, `null`, `undefined`, objects).", () => {
    it("accepts every integer from 1 to 20", () => {
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 20 }), (size) => {
          expect(queue.validatePartySize(size)).toEqual({ ok: true, value: size });
        }),
      );
    });

    it("rejects every other generated value", () => {
      fc.assert(
        fc.property(
          fc.oneof(
            // Weighted: the near misses a lax validator would accept (0 and 21, non-integers inside
            // the range, numeric strings, one-element arrays) come up many times in every run; the
            // wide ranges below rarely hit them.
            { arbitrary: fc.constantFrom(0, 21), weight: 3 },
            { arbitrary: fc.double({ min: 1, max: 20, noInteger: true }), weight: 2 },
            { arbitrary: fc.integer({ min: 1, max: 20 }).map(String), weight: 2 },
            {
              arbitrary: fc.array(fc.integer({ min: 1, max: 20 }), { minLength: 1, maxLength: 1 }),
              weight: 2,
            },
            fc.integer({ max: 0 }),
            fc.integer({ min: 21 }),
            fc.double({ noInteger: true }),
            fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
            fc.bigInt(),
            fc.boolean(),
            fc.string(),
            fc.constant(null),
            fc.constant(undefined),
            fc.object(),
          ),
          (value) => {
            expect(queue.validatePartySize(value)).toEqual({
              ok: false,
              error: { code: "invalid_party_size" },
            });
          },
        ),
      );
    });
  });
});
