import { describe, it } from "vitest";

// Acceptance criteria from issue #9 (plan §2.2–2.3, AD-4).
describe("queue schema (PostgreSQL)", () => {
  it.todo(
    "**Tables:** Migration `003_queue.sql` creates `queue_entries` with every column in plan §2.2 (party size limited to 1–20, status limited to the five states) and `queue_counters` with a primary key on `(restaurant_id, service_day)`.",
  );
  it.todo(
    "**Unique number:** A second entry with the same restaurant, service day, and number is rejected by the database.",
  );
  it.todo(
    "**One active entry:** A second `waiting` or `called` entry for the same guest, restaurant, and service day is rejected by the database, while a new entry after a final one is allowed.",
  );
});
