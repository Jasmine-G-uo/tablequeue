// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { STATUS_POLL_MS, StatusPoller } = await import("./status-poller");

beforeEach(() => {
  refresh.mockReset();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Acceptance criteria from issue #14 (US-03).
describe("StatusPoller", () => {
  describe("**Called:** When staff call the guest, the page shows it without any action from the guest (it re-fetches at least every 10 seconds) and announces the change to screen readers.", () => {
    it("polls at least every 10 seconds", () => {
      expect(STATUS_POLL_MS).toBeLessThanOrEqual(10_000);
    });

    it("re-fetches the page within 10 seconds and again after that, with no action from the guest", () => {
      render(<StatusPoller />);

      vi.advanceTimersByTime(10_000);
      expect(refresh).toHaveBeenCalled();
      const calls = refresh.mock.calls.length;

      vi.advanceTimersByTime(10_000);
      expect(refresh.mock.calls.length).toBeGreaterThan(calls);
    });

    it("stops re-fetching once the page is gone", () => {
      const { unmount } = render(<StatusPoller />);
      unmount();

      vi.advanceTimersByTime(30_000);

      expect(refresh).not.toHaveBeenCalled();
    });
  });
});
