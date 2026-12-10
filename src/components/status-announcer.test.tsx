// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StatusAnnouncer } from "./status-announcer";

const MESSAGE = "Your table is ready. Come to the host stand and say number 14.";
const OUTCOME = "You've been seated. Enjoy your meal.";

afterEach(cleanup);

// Acceptance criteria from issue #14 (US-03, PRD §6.4).
describe("StatusAnnouncer", () => {
  describe("**Called:** When staff call the guest, the page shows it without any action from the guest (it re-fetches at least every 10 seconds) and announces the change to screen readers.", () => {
    it("is a polite, atomic live region that starts empty, even when the page opens already called", () => {
      render(<StatusAnnouncer status="called" calledMessage={MESSAGE} />);

      const region = screen.getByRole("status");
      expect(region).toHaveAttribute("aria-live", "polite");
      expect(region).toHaveAttribute("aria-atomic", "true");
      expect(region).toBeEmptyDOMElement();
    });

    it("announces the called message when the status changes from waiting to called", () => {
      const { rerender } = render(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);
      const region = screen.getByRole("status");

      rerender(<StatusAnnouncer status="called" calledMessage={MESSAGE} />);

      expect(screen.getByRole("status")).toBe(region);
      expect(region).toHaveTextContent(MESSAGE);
    });

    // Seen in the browser during the partner's review of #23: the region kept "Your table is
    // ready" after the entry was final, so a screen reader still read it.
    it.each(["seated", "skipped", "cancelled"])(
      "stops holding the called message once the status changes from called to %s",
      (final) => {
        const { rerender } = render(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);
        const region = screen.getByRole("status");
        rerender(<StatusAnnouncer status="called" calledMessage={MESSAGE} />);

        rerender(<StatusAnnouncer status={final} calledMessage="" />);

        expect(screen.getByRole("status")).toBe(region);
        expect(region).not.toHaveTextContent(MESSAGE);
      },
    );

    it("is empty again once the guest has no entry after being called", () => {
      const { rerender } = render(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);
      rerender(<StatusAnnouncer status="called" calledMessage={MESSAGE} />);

      rerender(<StatusAnnouncer status={null} calledMessage="" />);

      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("stays silent when a refresh brings the same waiting status again", () => {
      const { rerender } = render(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);

      rerender(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);

      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });
  });

  // PRD §6.4 ("status changes are announced"); the owner's decision in the #14 plan, Review
  // follow-ups 3b: the outcome is spoken in the same words the page shows.
  describe("**Outcome:** After the entry reaches a final state, the page shows the outcome and the join form.", () => {
    it.each(["seated", "skipped", "cancelled"])(
      "announces the outcome message when the status changes from called to %s",
      (final) => {
        const { rerender } = render(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);
        const region = screen.getByRole("status");
        rerender(<StatusAnnouncer status="called" calledMessage={MESSAGE} />);

        rerender(<StatusAnnouncer status={final} calledMessage="" outcomeMessage={OUTCOME} />);

        expect(screen.getByRole("status")).toBe(region);
        expect(region).toHaveTextContent(OUTCOME);
      },
    );

    it("announces the outcome message when the status changes from waiting to cancelled", () => {
      const left = "You left the waitlist.";
      const { rerender } = render(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);

      rerender(<StatusAnnouncer status="cancelled" calledMessage="" outcomeMessage={left} />);

      expect(screen.getByRole("status")).toHaveTextContent(left);
    });

    it("says nothing when the page opens with a final status", () => {
      render(<StatusAnnouncer status="seated" calledMessage="" outcomeMessage={OUTCOME} />);

      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });

    it("is empty again when the guest joins again after the outcome", () => {
      const { rerender } = render(<StatusAnnouncer status="called" calledMessage={MESSAGE} />);
      rerender(<StatusAnnouncer status="seated" calledMessage="" outcomeMessage={OUTCOME} />);

      rerender(<StatusAnnouncer status="waiting" calledMessage={MESSAGE} />);

      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    });
  });
});
