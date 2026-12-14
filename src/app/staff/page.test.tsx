// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const connection = vi.fn();
const staffQueue = vi.fn();
const callNextAction = vi.fn();
const seatAction = vi.fn();
const skipAction = vi.fn();
const signOutAction = vi.fn();
const StaffQueueView = vi.fn<(props: object) => null>(() => null);
const pool = { name: "test pool" };
// Like Next's redirect(), it never returns: it throws the redirect signal.
const redirect = vi.fn<(url: string) => never>();
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/server", () => ({ connection }));
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));
vi.mock("@/lib/queue-service/staff", () => ({ staffQueue }));
vi.mock("./actions", () => ({ callNextAction, seatAction, skipAction }));
vi.mock("@/app/(auth)/actions", () => ({ signOutAction }));
vi.mock("./staff-queue-view", () => ({ StaffQueueView }));

const { default: StaffPage } = await import("./page");

const STAFF_ID = "44444444-4444-4444-8444-444444444444";
// 16:00 UTC on the 20th is already the 21st in Tokyo, so the server's own zone cannot pass.
const NOW = new Date("2026-11-20T16:00:00Z");

/**
 * The page is a static shell with the session-dependent part behind Suspense (Next 16 Cache
 * Components). Rendering that async server component directly gives what the request shows.
 */
async function renderStaffQueue() {
  const shell = StaffPage() as ReactElement<{ children: ReactElement<object> }>;
  const inner = shell.props.children;
  const StaffQueue = inner.type as (props: object) => Promise<ReactElement>;
  return render(await StaffQueue(inner.props));
}

beforeEach(() => {
  vi.resetAllMocks();
  redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("RESTAURANT_TIME_ZONE", "Asia/Tokyo");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// Acceptance criteria from issue #15 (US-05, US-06, PRD §6.2).
describe("staff queue page", () => {
  describe("**Queue list:** The staff page lists today's `waiting` and `called` entries in queue-number order, with number, party size, status, and time joined; entries from earlier days are not shown.", () => {
    it("renders the view with today's staff queue and the restaurant's time zone", async () => {
      const entries = [{ id: "entry-1", number: 3, status: "waiting" }];
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      staffQueue.mockResolvedValue(entries);

      await renderStaffQueue();

      expect(staffQueue).toHaveBeenCalledWith(pool, { serviceDay: "2026-11-21" });
      expect(StaffQueueView).toHaveBeenCalledOnce();
      expect(StaffQueueView.mock.calls[0][0]).toMatchObject({ entries, timeZone: "Asia/Tokyo" });
    });

    // security-reviewer on PR #41: the view shows five fields, so a guest's account id and the
    // restaurant id never reach the staff tablet's page payload.
    it("hands the view each entry's id, number, party size, status, and time joined, and nothing else", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      staffQueue.mockResolvedValue([
        {
          id: "entry-1",
          restaurantId: "00000000-0000-4000-8000-000000000001",
          guestId: "11111111-1111-4111-8111-111111111111",
          partySize: 2,
          serviceDay: "2026-11-21",
          number: 3,
          status: "waiting",
          joinedAt: NOW,
          statusChangedAt: NOW,
        },
      ]);

      await renderStaffQueue();

      const { entries } = StaffQueueView.mock.calls[0][0] as { entries: unknown[] };
      expect(entries).toEqual([
        { id: "entry-1", number: 3, partySize: 2, status: "waiting", joinedAt: NOW },
      ]);
    });
  });

  describe('**Call next:** "Call next" changes the lowest-numbered `waiting` entry to `called`; with no `waiting` entries it changes nothing and returns `queue_empty`.', () => {
    it("gives the view the call-next server action", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      staffQueue.mockResolvedValue([]);

      await renderStaffQueue();

      expect(StaffQueueView.mock.calls[0][0]).toMatchObject({ callNext: callNextAction });
    });
  });

  describe("**Seat / skip:** A `called` entry can be marked `seated` or `skipped`, and it leaves the active list.", () => {
    it("gives the view the seat and skip server actions", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      staffQueue.mockResolvedValue([]);

      await renderStaffQueue();

      expect(StaffQueueView.mock.calls[0][0]).toMatchObject({
        seat: seatAction,
        skip: skipAction,
      });
    });
  });

  describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and guests get 403 on the staff page and staff actions.", () => {
    it.each([
      ["a visitor who is not signed in", null, "/sign-in"],
      ["a guest", { user: { id: STAFF_ID, role: "guest" } }, "/forbidden"],
    ])("sends %s away without reading any queue data", async (_who, session, url) => {
      auth.mockResolvedValue(session);

      await expect(renderStaffQueue()).rejects.toThrow(`NEXT_REDIRECT ${url}`);

      expect(redirect).toHaveBeenCalledWith(url);
      expect(staffQueue).not.toHaveBeenCalled();
      expect(StaffQueueView).not.toHaveBeenCalled();
    });

    // As #23's partner review asked for the guest side: the denial must not depend on settings.
    it.each([
      ["a visitor who is not signed in", null, "/sign-in"],
      ["a guest", { user: { id: STAFF_ID, role: "guest" } }, "/forbidden"],
    ])("still sends %s away when RESTAURANT_TIME_ZONE is not set", async (_who, session, url) => {
      vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);
      auth.mockResolvedValue(session);

      await expect(renderStaffQueue()).rejects.toThrow(`NEXT_REDIRECT ${url}`);

      expect(staffQueue).not.toHaveBeenCalled();
    });

    // #23's run in `next dev`: Auth.js mints a CSRF token with crypto.getRandomValues() while the
    // session is read, which Next 16 rejects inside a prerender. connection() keeps it out.
    it("reads the session only at request time: connection() before auth()", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      staffQueue.mockResolvedValue([]);

      await renderStaffQueue();

      expect(connection).toHaveBeenCalledOnce();
      expect(auth).toHaveBeenCalledOnce();
      expect(connection.mock.invocationCallOrder[0]).toBeLessThan(auth.mock.invocationCallOrder[0]);
    });

    // The setting is read before any query, so a missing one never falls back to the server's zone.
    it("stops signed-in staff with an error naming RESTAURANT_TIME_ZONE when it is not set, before any query", async () => {
      vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });

      await expect(renderStaffQueue()).rejects.toThrow("RESTAURANT_TIME_ZONE");

      expect(staffQueue).not.toHaveBeenCalled();
    });
  });

  describe("**Labels:** Every control on the staff page has a label and can be used with the keyboard, and status changes are announced to screen readers.", () => {
    it("gives the view the sign-out server action for its Sign out button", async () => {
      auth.mockResolvedValue({ user: { id: STAFF_ID, role: "staff" } });
      staffQueue.mockResolvedValue([]);

      await renderStaffQueue();

      expect(StaffQueueView.mock.calls[0][0]).toMatchObject({ signOut: signOutAction });
    });
  });
});
