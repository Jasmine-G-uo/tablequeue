import { describe, it } from "vitest";

// Acceptance criteria from issue #9 (plan §2.3, AD-4).
describe("queue entries (PostgreSQL)", () => {
  it.todo(
    "**Compare-and-set:** A status update applies only if the entry still has the expected status; when two updates race, exactly one succeeds and the other gets `conflict` and changes nothing.",
  );
  it.todo(
    "**Today's entries:** Loading the queue for a restaurant and service day returns only that day's entries, as domain `QueueEntry` objects, so the domain functions from #3 work on them unchanged.",
  );
});
