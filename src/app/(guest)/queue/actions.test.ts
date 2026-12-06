import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const refresh = vi.fn();
const joinQueue = vi.fn();
const cancelEntry = vi.fn();
const pool = { name: "test pool" };
vi.mock("@/auth", () => ({ auth }));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("@/lib/queue-service/guest", () => ({ joinQueue, cancelEntry }));
vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));

const { cancelAction, joinAction } = await import("./actions");

const GUEST_ID = "11111111-1111-4111-8111-111111111111";
const ENTRY_ID = "22222222-2222-4222-8222-222222222222";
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

  describe("**Invalid party size:** An invalid party size is rejected with `invalid_party_size` and no entry is created.", () => {
    beforeEach(() => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
    });

    it("passes a plain-digit party size to the service as a number", async () => {
      joinQueue.mockResolvedValue({ ok: true, value: { id: "entry-1" } });

      await joinAction(undefined, form({ partySize: "4" }));

      expect(joinQueue).toHaveBeenCalledWith(pool, expect.objectContaining({ partySize: 4 }));
    });

    it("passes other text unchanged and returns 400 with the field code and the typed value", async () => {
      joinQueue.mockResolvedValue({ ok: false, error: { code: "invalid_party_size" } });

      const state = await joinAction(undefined, form({ partySize: "abc" }));

      expect(joinQueue).toHaveBeenCalledWith(pool, expect.objectContaining({ partySize: "abc" }));
      expect(state).toEqual({
        status: 400,
        body: { code: "invalid_party_size", fields: { partySize: "invalid_party_size" } },
        values: { partySize: "abc" },
      });
    });

    it("gives an empty typed value back when the form has no party-size field", async () => {
      joinQueue.mockResolvedValue({ ok: false, error: { code: "invalid_party_size" } });

      const state = await joinAction(undefined, form({}));

      expect(joinQueue).toHaveBeenCalledWith(pool, expect.objectContaining({ partySize: null }));
      expect(state).toMatchObject({ status: 400, values: { partySize: "" } });
    });
  });

  describe("**Already in queue:** A guest who already has an active entry cannot join (`already_in_queue`) and is shown their existing entry.", () => {
    it("returns 409 with the guest's own entry and refreshes the page to show it", async () => {
      const entry = { id: "entry-1", guestId: GUEST_ID, number: 3, status: "waiting" };
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      joinQueue.mockResolvedValue({ ok: false, error: { code: "already_in_queue", entry } });

      const state = await joinAction(undefined, form({ partySize: "2" }));

      expect(state).toEqual({ status: 409, body: { code: "already_in_queue", entry } });
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  describe("**Cancel:** A guest can cancel their own active entry while it is `waiting` or `called`; it becomes `cancelled`, and if it was `waiting` every waiting entry behind it has one fewer party ahead.", () => {
    it("cancels the entry named in the form as the session's guest on today's service day and refreshes the page", async () => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      cancelEntry.mockResolvedValue({ ok: true, value: { id: ENTRY_ID, status: "cancelled" } });

      const state = await cancelAction(
        undefined,
        form({ entryId: ENTRY_ID, expectedStatus: "waiting" }),
      );

      expect(state).toBeUndefined();
      expect(cancelEntry).toHaveBeenCalledWith(pool, {
        guestId: GUEST_ID,
        entryId: ENTRY_ID,
        expectedStatus: "waiting",
        now: NOW,
        serviceDay: "2026-11-21",
      });
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  describe("**Cancel race:** If staff seat or skip the entry at the same moment the guest cancels it, exactly one succeeds and the other fails with `conflict`.", () => {
    it("returns 409 conflict for a lost race and refreshes the page to show the entry as it is now", async () => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      cancelEntry.mockResolvedValue({ ok: false, error: { code: "conflict" } });

      const state = await cancelAction(
        undefined,
        form({ entryId: ENTRY_ID, expectedStatus: "called" }),
      );

      expect(state).toEqual({ status: 409, body: { code: "conflict" } });
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and staff get 403 on guest pages and actions.", () => {
    const actions = [
      ["joinAction", () => joinAction(undefined, form({ partySize: "2" }))],
      [
        "cancelAction",
        () => cancelAction(undefined, form({ entryId: ENTRY_ID, expectedStatus: "waiting" })),
      ],
    ] as const;

    it.each(actions)(
      "%s answers a visitor who is not signed in with 401 and does nothing",
      async (_name, run) => {
        auth.mockResolvedValue(null);

        expect(await run()).toEqual({ status: 401, body: { code: "unauthenticated" } });
        expect(joinQueue).not.toHaveBeenCalled();
        expect(cancelEntry).not.toHaveBeenCalled();
        expect(refresh).not.toHaveBeenCalled();
      },
    );

    it.each(actions)("%s answers staff with 403 and does nothing", async (_name, run) => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "staff" } });

      expect(await run()).toEqual({ status: 403, body: { code: "forbidden" } });
      expect(joinQueue).not.toHaveBeenCalled();
      expect(cancelEntry).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });

    // Partner review of #23: the denial (PRD §6.2) must not depend on the deployment's settings.
    it.each(actions)(
      "%s still answers a visitor with 401 and staff with 403 when RESTAURANT_TIME_ZONE is not set",
      async (_name, run) => {
        vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);

        auth.mockResolvedValue(null);
        expect(await run()).toEqual({ status: 401, body: { code: "unauthenticated" } });
        auth.mockResolvedValue({ user: { id: GUEST_ID, role: "staff" } });
        expect(await run()).toEqual({ status: 403, body: { code: "forbidden" } });

        expect(joinQueue).not.toHaveBeenCalled();
        expect(cancelEntry).not.toHaveBeenCalled();
        expect(refresh).not.toHaveBeenCalled();
      },
    );

    // The guard comes first, but the setting is still read before any query.
    it.each(actions)(
      "%s stops a signed-in guest with an error naming RESTAURANT_TIME_ZONE when it is not set, before any query",
      async (_name, run) => {
        vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);
        auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });

        await expect(run()).rejects.toThrow("RESTAURANT_TIME_ZONE");

        expect(joinQueue).not.toHaveBeenCalled();
        expect(cancelEntry).not.toHaveBeenCalled();
      },
    );
  });
});
