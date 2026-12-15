// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const connection = vi.fn();
const guestStatus = vi.fn();
const joinAction = vi.fn();
const cancelAction = vi.fn();
const signOutAction = vi.fn();
const GuestQueueView = vi.fn<(props: object) => null>(() => null);
const StatusPoller = vi.fn<(props: object) => null>(() => null);
const pool = { name: "test pool" };
// Like Next's redirect(), it never returns: it throws the redirect signal.
const redirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`);
});
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/server", () => ({ connection }));
vi.mock("@/auth", () => ({ auth }));
vi.mock("@/lib/db/pool", () => ({ getPool: () => pool }));
vi.mock("@/lib/queue-service/guest", () => ({ guestStatus }));
vi.mock("./actions", () => ({ joinAction, cancelAction }));
vi.mock("@/app/(auth)/actions", () => ({ signOutAction }));
vi.mock("./guest-queue-view", () => ({ GuestQueueView }));
vi.mock("./status-poller", () => ({ StatusPoller }));

const { default: QueuePage } = await import("./page");

const GUEST_ID = "11111111-1111-4111-8111-111111111111";
// 16:00 UTC on the 20th is already the 21st in Tokyo, so the server's own zone cannot pass.
const NOW = new Date("2026-11-20T16:00:00Z");

/**
 * The page is a static shell with the session-dependent part behind Suspense (Next 16 Cache
 * Components). Rendering that async server component directly gives what the request shows.
 */
async function renderGuestQueue() {
  const shell = QueuePage() as ReactElement<{ children: ReactElement<object> }>;
  const inner = shell.props.children;
  const GuestQueue = inner.type as (props: object) => Promise<ReactElement>;
  return render(await GuestQueue(inner.props));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubEnv("RESTAURANT_TIME_ZONE", "Asia/Tokyo");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// Acceptance criteria from issue #14 (US-03, PRD §6.2).
describe("guest queue page", () => {
  describe("**Status page:** With no active entry, the page shows the join form; with one, it shows the queue number, party size, status, and (while `waiting`) parties ahead.", () => {
    it("renders the view with the session guest's status for today", async () => {
      const status = { entry: { id: "entry-1", number: 3, status: "waiting" }, partiesAhead: 2 };
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      guestStatus.mockResolvedValue(status);

      await renderGuestQueue();

      expect(guestStatus).toHaveBeenCalledWith(pool, {
        guestId: GUEST_ID,
        serviceDay: "2026-11-21",
      });
      expect(GuestQueueView).toHaveBeenCalledOnce();
      expect(GuestQueueView.mock.calls[0][0]).toEqual({
        status,
        join: joinAction,
        cancel: cancelAction,
        signOut: signOutAction,
        greeting: null,
      });
    });
  });

  // The guest greeting (plan, "Guest greeting"): behaviour no criterion names.
  describe("greeting", () => {
    it("passes the greeting from the session guest's email to the view", async () => {
      auth.mockResolvedValue({
        user: { id: GUEST_ID, role: "guest", email: "sam.lee2@example.com" },
      });
      guestStatus.mockResolvedValue({ entry: null, partiesAhead: null });

      await renderGuestQueue();

      expect(GuestQueueView.mock.calls[0][0]).toMatchObject({ greeting: "Sam" });
    });
  });

  describe("**Called:** When staff call the guest, the page shows it without any action from the guest (it re-fetches at least every 10 seconds) and announces the change to screen readers.", () => {
    it("renders the poller, so the page re-fetches the guest's status on its own", async () => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      guestStatus.mockResolvedValue({ entry: null, partiesAhead: null });

      await renderGuestQueue();

      expect(StatusPoller).toHaveBeenCalledOnce();
    });
  });

  describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and staff get 403 on guest pages and actions.", () => {
    it.each([
      ["a visitor who is not signed in", null, "/sign-in"],
      ["staff", { user: { id: GUEST_ID, role: "staff" } }, "/forbidden"],
    ])("sends %s away without reading any queue data", async (_who, session, url) => {
      auth.mockResolvedValue(session);
      redirect.mockImplementation((to: string) => {
        throw new Error(`NEXT_REDIRECT ${to}`);
      });

      await expect(renderGuestQueue()).rejects.toThrow(`NEXT_REDIRECT ${url}`);

      expect(redirect).toHaveBeenCalledWith(url);
      expect(guestStatus).not.toHaveBeenCalled();
      expect(GuestQueueView).not.toHaveBeenCalled();
    });

    // Partner review of #23: the denial (PRD §6.2) must not depend on the deployment's settings.
    it.each([
      ["a visitor who is not signed in", null, "/sign-in"],
      ["staff", { user: { id: GUEST_ID, role: "staff" } }, "/forbidden"],
    ])("still sends %s away when RESTAURANT_TIME_ZONE is not set", async (_who, session, url) => {
      vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);
      auth.mockResolvedValue(session);
      redirect.mockImplementation((to: string) => {
        throw new Error(`NEXT_REDIRECT ${to}`);
      });

      await expect(renderGuestQueue()).rejects.toThrow(`NEXT_REDIRECT ${url}`);

      expect(guestStatus).not.toHaveBeenCalled();
    });

    // The guard comes first, but the setting is still read before any query.
    it("stops a signed-in guest with an error naming RESTAURANT_TIME_ZONE when it is not set, before any query", async () => {
      vi.stubEnv("RESTAURANT_TIME_ZONE", undefined);
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });

      await expect(renderGuestQueue()).rejects.toThrow("RESTAURANT_TIME_ZONE");

      expect(guestStatus).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  // Partner's run of #23 in `next dev`: Auth.js mints a CSRF token with crypto.getRandomValues()
  // while the session is read, which Next 16 rejects inside a prerender. No criterion names
  // prerendering; the evidence is the dev-server log, and this pins the order that fixes it.
  describe("prerendering", () => {
    it("keeps the guest section out of every prerender: connection() before the session is read", async () => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      guestStatus.mockResolvedValue({ entry: null, partiesAhead: null });

      await renderGuestQueue();

      expect(connection).toHaveBeenCalledOnce();
      expect(connection.mock.invocationCallOrder[0]).toBeLessThan(auth.mock.invocationCallOrder[0]);
    });
  });

  // security-reviewer on #23: on a shared device another tab can sign in as a different guest,
  // and the next poll re-renders this page for them. Nothing the last guest typed or was told
  // may stay in the view's client state, so the view is keyed by the session's user.
  describe("session change", () => {
    it("keys the view by the session guest, so a different guest gets a fresh view", async () => {
      auth.mockResolvedValue({ user: { id: GUEST_ID, role: "guest" } });
      guestStatus.mockResolvedValue({ entry: null, partiesAhead: null });
      const shell = QueuePage() as ReactElement<{ children: ReactElement<object> }>;
      const inner = shell.props.children;
      const GuestQueue = inner.type as (props: object) => Promise<ReactElement>;

      const tree = (await GuestQueue(inner.props)) as ReactElement<{ children: ReactElement[] }>;

      const view = tree.props.children.find((child) => child.type === GuestQueueView);
      expect(view?.key).toBe(GUEST_ID);
    });
  });
});
