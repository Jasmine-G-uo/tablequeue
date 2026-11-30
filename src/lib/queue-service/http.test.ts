import { describe, expect, it } from "vitest";
import { requireGuest } from "@/lib/auth/guards";
import type { QueueEntry } from "@/lib/queue/queue";
import type { ServiceError } from "./errors";
import { toHttpError } from "./http";

const ownEntry: QueueEntry = {
  id: "11111111-1111-4111-8111-111111111111",
  restaurantId: "00000000-0000-4000-8000-000000000001",
  guestId: "22222222-2222-4222-8222-222222222222",
  partySize: 2,
  serviceDay: "2026-11-20",
  number: 3,
  status: "waiting",
  joinedAt: new Date("2026-11-20T18:00:00Z"),
  statusChangedAt: new Date("2026-11-20T18:00:00Z"),
};

// Acceptance criteria from issue #9 (PRD §6.2).
describe("toHttpError", () => {
  describe("**HTTP mapping:** Each code maps to one HTTP status: `unauthenticated` → 401; `forbidden` → 403; `not_found` → 404; `invalid_transition` and `conflict` → 409; `invalid_party_size` and other validation errors → 400 with field codes (PRD §6.2). `already_in_queue` and `queue_empty`, which PRD §6.2 does not list, map to 409, and plan §2.3 records that choice. (`conflict` and `unauthenticated` come from the service layer, not the domain `QueueError`.)", () => {
    const cases: [ServiceError, number, object][] = [
      [{ code: "unauthenticated" }, 401, { code: "unauthenticated" }],
      [{ code: "forbidden" }, 403, { code: "forbidden" }],
      [{ code: "not_found" }, 404, { code: "not_found" }],
      [
        { code: "invalid_transition", from: "seated", to: "called" },
        409,
        { code: "invalid_transition" },
      ],
      [{ code: "conflict" }, 409, { code: "conflict" }],
      [
        { code: "already_in_queue", entry: ownEntry },
        409,
        { code: "already_in_queue", entry: ownEntry },
      ],
      [{ code: "queue_empty" }, 409, { code: "queue_empty" }],
      [
        { code: "invalid_party_size" },
        400,
        { code: "invalid_party_size", fields: { partySize: "invalid_party_size" } },
      ],
    ];

    it.each(cases)("%o → %i", (error, status, body) => {
      expect(toHttpError(error)).toEqual({ status, body });
    });

    it("agrees with requireGuest's 401 and 403", async () => {
      const signedOut = await requireGuest(async () => null);
      const staff = await requireGuest(async () => ({ user: { id: "s-1", role: "staff" } }));

      for (const result of [signedOut, staff]) {
        if (result.ok) throw new Error("guard unexpectedly allowed the request");
        expect(toHttpError({ code: result.code }).status).toBe(result.status);
      }
    });
  });
});
