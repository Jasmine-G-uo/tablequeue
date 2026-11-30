import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const refresh = vi.fn();
const joinQueue = vi.fn();
const pool = { name: "test pool" };
vi.mock("@/auth", () => ({ auth }));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("@/lib/queue-service/guest", () => ({ joinQueue }));
vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));

const { joinAction } = await import("./actions");

const GUEST_ID = "11111111-1111-4111-8111-111111111111";
// 16:00 UTC on the 20th is already the 21st in Tokyo, so the server's own zone cannot pass.
const NOW = new Date("2026-11-20T16:00:00Z");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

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

// Acceptance criteria from issue #14 (PRD §6.2, AD-7).
describe("guest queue actions", () => {
  describe("**Join:** A signed-in guest with no active entry joins with a valid party size; the entry is `waiting` and gets the next number for today, and the first entry of the day gets 1.", () => {
    it("joins as the session's guest on today's service day and refreshes the page", async () => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      joinQueue.mockResolvedValue({ ok: true, value: { id: "entry-1" } });

      expect(await joinAction(undefined, form({ partySize: "4" }))).toBeUndefined();

      expect(joinQueue).toHaveBeenCalledWith(
        pool,
        expect.objectContaining({ guestId: GUEST_ID, now: NOW, serviceDay: "2026-11-21" }),
      );
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it.todo(
    "**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and staff get 403 on guest pages and actions.",
  );
});
