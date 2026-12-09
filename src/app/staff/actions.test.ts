import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const refresh = vi.fn();
const callNextEntry = vi.fn();
const pool = { name: "test pool" };
vi.mock("@/auth", () => ({ auth }));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("@/lib/queue-service/staff", () => ({ callNextEntry }));
vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));

const { callNextAction } = await import("./actions");

const STAFF_ID = "44444444-4444-4444-8444-444444444444";
const ENTRY_ID = "22222222-2222-4222-8222-222222222222";
// 16:00 UTC on the 20th is already the 21st in Tokyo, so the server's own zone cannot pass.
const NOW = new Date("2026-11-20T16:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("RESTAURANT_TIME_ZONE", "Asia/Tokyo");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// Acceptance criteria from issue #15 (PRD §6.2, AD-7).
describe("staff queue actions", () => {
  describe('**Call next:** "Call next" changes the lowest-numbered `waiting` entry to `called`; with no `waiting` entries it changes nothing and returns `queue_empty`.', () => {
    it("calls the next party as the session's staff member on today's service day and returns the called entry", async () => {
      const entry = { id: ENTRY_ID, number: 12, status: "called" };
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      callNextEntry.mockResolvedValue({ ok: true, value: entry });

      expect(await callNextAction(undefined, new FormData())).toEqual({ entry });

      expect(callNextEntry).toHaveBeenCalledWith(pool, {
        staffId: STAFF_ID,
        now: NOW,
        serviceDay: "2026-11-21",
      });
      expect(refresh).toHaveBeenCalledOnce();
    });

    it("returns 409 queue_empty when nobody is waiting, and still refreshes the list", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      callNextEntry.mockResolvedValue({ ok: false, error: { code: "queue_empty" } });

      expect(await callNextAction(undefined, new FormData())).toEqual({
        status: 409,
        body: { code: "queue_empty" },
      });
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it.todo(
    "**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and guests get 403 on the staff page and staff actions.",
  );
});
