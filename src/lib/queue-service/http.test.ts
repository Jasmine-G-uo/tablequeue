import { describe, it } from "vitest";

// Acceptance criteria from issue #9 (PRD §6.2).
describe("toHttpError", () => {
  it.todo(
    "**HTTP mapping:** Each code maps to one HTTP status: `unauthenticated` → 401; `forbidden` → 403; `not_found` → 404; `invalid_transition` and `conflict` → 409; `invalid_party_size` and other validation errors → 400 with field codes (PRD §6.2). `already_in_queue` and `queue_empty`, which PRD §6.2 does not list, map to 409, and plan §2.3 records that choice. (`conflict` and `unauthenticated` come from the service layer, not the domain `QueueError`.)",
  );
});
