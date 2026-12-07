import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as queue from "./queue";
import type { QueueEntry, QueueStatus } from "./queue";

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
  it.todo(
    "Ordering: for any list of one restaurant's entries (AD-2) with queue numbers unique per day, `activeQueue` returns exactly the `waiting` and `called` entries of the given day, in strictly increasing queue-number order, and the result does not change when the input list is shuffled or the `joinedAt` times are changed.",
  );
  it.todo(
    "Parties ahead: for any list of one restaurant's entries with queue numbers unique per day, `partiesAhead` of a `waiting` entry of the day equals the number of `waiting` entries listed before it in `activeQueue`, and is `null` for every other entry.",
  );
  it.todo(
    "Call next: for any list of one restaurant's entries with queue numbers unique per day, `callNext` by staff returns the lowest-numbered `waiting` entry of the day as `called`, returns `queue_empty` when there is none, and returns `forbidden` for a guest.",
  );
  it.todo(
    "Transition table: for any entry, target status, actor, and service day, `transition` succeeds exactly when the move is in the PRD §4.2 table, the actor has the right role, a guest owns the entry, and the entry is active, and a failure has the code of the first check that fails, in the order `forbidden`, `not_found`, `invalid_transition` (plan §2.2). On success only `status` and `statusChangedAt` change, and on failure the input entry is unchanged. `seated`, `skipped`, and `cancelled` never transition.",
  );
  it.todo(
    "Party size: `validatePartySize` accepts exactly the integers 1 to 20 and rejects every other generated value (other numbers, strings, `null`, `undefined`, objects).",
  );
});
