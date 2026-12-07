import { describe, it } from "vitest";

// Property criteria from issue #34 (Numbering to Party size), word for word. Each becomes a
// property-based test; see docs/plans/34-property-tests.md.
describe("queue domain properties", () => {
  it.todo(
    "Numbering: for any list of entries (any statuses, service days, and restaurants), `nextQueueNumber(entries, day, restaurantId)` is 1 when that restaurant has no entries that day and otherwise that restaurant's highest number that day + 1, so it is greater than every number already used; entries from other days, or from other restaurants when `restaurantId` is given, do not change it.",
  );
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
