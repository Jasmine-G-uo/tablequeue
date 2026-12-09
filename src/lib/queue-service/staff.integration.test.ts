import { describe, it } from "vitest";

// Acceptance criteria from issue #15 (US-05, US-06, plan §2.3).
describe("staff queue service (PostgreSQL)", () => {
  it.todo(
    "**Queue list:** The staff page lists today's `waiting` and `called` entries in queue-number order, with number, party size, status, and time joined; entries from earlier days are not shown.",
  );
  it.todo(
    '**Call next:** "Call next" changes the lowest-numbered `waiting` entry to `called`; with no `waiting` entries it changes nothing and returns `queue_empty`.',
  );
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
