// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const guestStatus = vi.fn();
const joinAction = vi.fn();
const cancelAction = vi.fn();
const signOutAction = vi.fn();
const GuestQueueView = vi.fn<(props: object) => null>(() => null);
const StatusPoller = vi.fn<(props: object) => null>(() => null);
const pool = { name: "test pool" };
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
      });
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
});
