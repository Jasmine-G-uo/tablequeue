import { describe, it } from "vitest";

// Acceptance criteria from issue #14 (US-02, US-04; plan §2.3, AD-4).
describe("guest queue service (PostgreSQL)", () => {
  it.todo(
    "**Join:** A signed-in guest with no active entry joins with a valid party size; the entry is `waiting` and gets the next number for today, and the first entry of the day gets 1.",
  );
  it.todo(
    "**Invalid party size:** An invalid party size is rejected with `invalid_party_size` and no entry is created.",
  );
  it.todo(
    "**Already in queue:** A guest who already has an active entry cannot join (`already_in_queue`) and is shown their existing entry.",
  );
  it.todo(
    "**Double join:** Two join requests sent at the same moment by the same guest create exactly one entry; the other gets `already_in_queue`, never a server error.",
  );
  it.todo(
    "**Different numbers:** Join requests sent at the same moment by different guests always get different queue numbers.",
  );
  it.todo(
    "**Join again:** A guest whose last entry was `skipped` can join again and gets a new queue number (the test inserts the skipped entry directly).",
  );
  it.todo(
    "**Cancel:** A guest can cancel their own active entry while it is `waiting` or `called`; it becomes `cancelled`, and if it was `waiting` every waiting entry behind it has one fewer party ahead.",
  );
  it.todo(
    "**Cancel a final entry:** Cancelling an entry that is already final fails with `invalid_transition`.",
  );
  it.todo(
    "**Ownership:** The entry to cancel comes from the session; a request naming another guest's entry fails with `not_found` and changes nothing.",
  );
  it.todo(
    "**Cancel race:** If staff seat or skip the entry at the same moment the guest cancels it, exactly one succeeds and the other fails with `conflict`.",
  );
});
