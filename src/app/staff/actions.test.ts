import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const refresh = vi.fn();
const callNextEntry = vi.fn();
const markEntry = vi.fn();
const pool = { name: "test pool" };
vi.mock("@/auth", () => ({ auth }));
vi.mock("next/cache", () => ({ refresh }));
vi.mock("@/lib/queue-service/staff", () => ({ callNextEntry, markEntry }));
vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));

const { callNextAction, seatAction, skipAction } = await import("./actions");

const STAFF_ID = "44444444-4444-4444-8444-444444444444";
const ENTRY_ID = "22222222-2222-4222-8222-222222222222";
// 16:00 UTC on the 20th is already the 21st in Tokyo, so the server's own zone cannot pass.
const NOW = new Date("2026-11-20T16:00:00Z");
// security-reviewer on PR #41: the staff screen shows five fields of an entry, so a guest's account
// id and the restaurant id stay on the server. The service returns whole rows like this one.
const FULL_ENTRY = {
  id: ENTRY_ID,
  restaurantId: "00000000-0000-4000-8000-000000000001",
  guestId: "11111111-1111-4111-8111-111111111111",
  partySize: 4,
  serviceDay: "2026-11-21",
  number: 12,
  status: "called",
  joinedAt: NOW,
  statusChangedAt: NOW,
};
const SHOWN = { id: ENTRY_ID, number: 12, partySize: 4, status: "called", joinedAt: NOW };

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

    it("returns only what the staff screen shows of the called entry, never a guest's or restaurant's id", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      callNextEntry.mockResolvedValue({ ok: true, value: FULL_ENTRY });

      expect(await callNextAction(undefined, new FormData())).toEqual({ entry: SHOWN });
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

  describe("**Seat / skip:** A `called` entry can be marked `seated` or `skipped`, and it leaves the active list.", () => {
    const actions = [
      ["seatAction", seatAction, "seated"],
      ["skipAction", skipAction, "skipped"],
    ] as const;

    it.each(actions)(
      "%s marks the form's entry as the session's staff member on today's service day and returns it",
      async (_name, action, to) => {
        const entry = { id: ENTRY_ID, number: 12, status: to };
        auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
        markEntry.mockResolvedValue({ ok: true, value: entry });

        // A "to" field in the form is ignored: each action fixes its own target status.
        expect(await action(undefined, form({ entryId: ENTRY_ID, to: "cancelled" }))).toEqual({
          entry,
        });

        expect(markEntry).toHaveBeenCalledWith(pool, {
          staffId: STAFF_ID,
          entryId: ENTRY_ID,
          to,
          now: NOW,
          serviceDay: "2026-11-21",
        });
        expect(refresh).toHaveBeenCalledOnce();
      },
    );

    it.each(actions)(
      "%s returns only what the staff screen shows of the entry, never a guest's or restaurant's id",
      async (_name, action, to) => {
        auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
        markEntry.mockResolvedValue({ ok: true, value: { ...FULL_ENTRY, status: to } });

        expect(await action(undefined, form({ entryId: ENTRY_ID }))).toEqual({
          entry: { ...SHOWN, status: to },
        });
      },
    );

    it.each(actions)(
      "%s passes a missing entryId on as null and returns the service's refusal, after a refresh",
      async (_name, action) => {
        auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
        markEntry.mockResolvedValue({ ok: false, error: { code: "not_found" } });

        expect(await action(undefined, form({}))).toEqual({
          status: 404,
          body: { code: "not_found" },
        });

        expect(markEntry).toHaveBeenCalledWith(pool, expect.objectContaining({ entryId: null }));
        expect(refresh).toHaveBeenCalledOnce();
      },
    );
  });

  describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and guests get 403 on the staff page and staff actions.", () => {
    const actions = [
      ["callNextAction", () => callNextAction(undefined, new FormData())],
      ["seatAction", () => seatAction(undefined, form({ entryId: ENTRY_ID }))],
      ["skipAction", () => skipAction(undefined, form({ entryId: ENTRY_ID }))],
    ] as const;

    beforeEach(() => {
      // A service that would succeed, so an action that skips the guard returns ok and fails.
      const called = { ok: true, value: { id: ENTRY_ID, number: 12, status: "called" } };
      callNextEntry.mockResolvedValue(called);
      markEntry.mockResolvedValue(called);
    });

    function expectNothingRan() {
      expect(callNextEntry).not.toHaveBeenCalled();
      expect(markEntry).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    }

    it.each(actions)(
      "%s answers a visitor who is not signed in with 401 and does nothing",
      async (_name, run) => {
        auth.mockResolvedValue(null);

        expect(await run()).toEqual({ status: 401, body: { code: "unauthenticated" } });
        expectNothingRan();
      },
    );

    it.each(actions)("%s answers a guest with 403 and does nothing", async (_name, run) => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "guest" } });

      expect(await run()).toEqual({ status: 403, body: { code: "forbidden" } });
      expectNothingRan();
    });

    // As #23's partner review asked for the guest side: a denial (PRD §6.2) must not depend on the
    // deployment's settings.
    it.each(actions)(
      "%s still answers a visitor with 401 and a guest with 403 when RESTAURANT_TIME_ZONE is not set",
      async (_name, run) => {
        vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);

        auth.mockResolvedValue(null);
        expect(await run()).toEqual({ status: 401, body: { code: "unauthenticated" } });
        auth.mockResolvedValue({ user: { id: STAFF_ID, role: "guest" } });
        expect(await run()).toEqual({ status: 403, body: { code: "forbidden" } });

        expectNothingRan();
      },
    );

    // The setting is read before any query, so a missing one never falls back to the server's zone.
    it.each(actions)(
      "%s stops signed-in staff with an error naming RESTAURANT_TIME_ZONE when it is not set, before any query",
      async (_name, run) => {
        vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);
        auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });

        await expect(run()).rejects.toThrow("RESTAURANT_TIME_ZONE");

        expect(callNextEntry).not.toHaveBeenCalled();
        expect(markEntry).not.toHaveBeenCalled();
      },
    );
  });
});
