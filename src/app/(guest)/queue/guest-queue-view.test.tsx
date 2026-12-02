// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueEntry } from "@/lib/queue/queue";
import type { GuestStatus } from "@/lib/queue-service/guest";
import { copy } from "./copy";
import { GuestQueueView } from "./guest-queue-view";

const join = vi.fn();
const cancel = vi.fn();
const signOut = vi.fn();

function entry(overrides: Partial<QueueEntry>): QueueEntry {
  const joinedAt = new Date("2026-11-20T18:00:00Z");
  return {
    id: "22222222-2222-4222-8222-222222222222",
    restaurantId: "33333333-3333-4333-8333-333333333333",
    guestId: "11111111-1111-4111-8111-111111111111",
    partySize: 4,
    serviceDay: "2026-11-20",
    number: 14,
    status: "waiting",
    joinedAt,
    statusChangedAt: joinedAt,
    ...overrides,
  };
}

function renderView(status: GuestStatus) {
  return render(<GuestQueueView status={status} join={join} cancel={cancel} signOut={signOut} />);
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(cleanup);

// Acceptance criteria from issue #14 (US-03, PRD §6.4).
describe("GuestQueueView", () => {
  describe("**Status page:** With no active entry, the page shows the join form; with one, it shows the queue number, party size, status, and (while `waiting`) parties ahead.", () => {
    it("shows the join form when the guest has no active entry", () => {
      renderView({ entry: null, partiesAhead: null });

      expect(screen.getByRole("heading", { name: copy.joinHeading })).toBeInTheDocument();
      expect(screen.getByLabelText(copy.partySizeLabel)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: copy.joinButton })).toBeInTheDocument();
    });

    it("shows the status, number, party size, and parties ahead while waiting, without the join form", () => {
      renderView({ entry: entry({ number: 14, partySize: 4 }), partiesAhead: 3 });

      expect(screen.getByRole("heading", { name: "3 parties are ahead of you." })).toBeVisible();
      expect(screen.getByText("Waiting, number 14, party of 4")).toBeVisible();
      expect(screen.queryByLabelText(copy.partySizeLabel)).not.toBeInTheDocument();
    });

    it.each([
      [1, "1 party is ahead of you."],
      [0, "You're next."],
    ])("says %i parties ahead as %j", (ahead, sentence) => {
      renderView({ entry: entry({ number: 7, partySize: 2 }), partiesAhead: ahead });

      expect(screen.getByRole("heading", { name: sentence })).toBeVisible();
      expect(screen.getByText("Waiting, number 7, party of 2")).toBeVisible();
    });

    it("shows a called entry's status, number, and party size, with no parties-ahead line", () => {
      renderView({
        entry: entry({ number: 14, partySize: 4, status: "called" }),
        partiesAhead: null,
      });

      expect(screen.getByRole("heading", { name: "Your table is ready." })).toBeVisible();
      expect(screen.getByText("Come to the host stand and say number 14.")).toBeVisible();
      expect(screen.getByText("Party of 4")).toBeVisible();
      expect(screen.queryByText(/ahead of you/)).not.toBeInTheDocument();
      expect(screen.queryByText("You're next.")).not.toBeInTheDocument();
      expect(screen.queryByLabelText(copy.partySizeLabel)).not.toBeInTheDocument();
    });
  });

  describe("**Called:** When staff call the guest, the page shows it without any action from the guest (it re-fetches at least every 10 seconds) and announces the change to screen readers.", () => {
    it("announces the call in its one live region and turns the screen basil when a refresh brings the called status", () => {
      const waiting = entry({ number: 14, partySize: 4 });
      const { container, rerender } = renderView({ entry: waiting, partiesAhead: 0 });
      const region = screen.getByRole("status");
      expect(region).toBeEmptyDOMElement();

      // What router.refresh() does: the server re-renders and the view gets new props.
      rerender(
        <GuestQueueView
          status={{ entry: { ...waiting, status: "called" }, partiesAhead: null }}
          join={join}
          cancel={cancel}
          signOut={signOut}
        />,
      );

      expect(screen.getByRole("heading", { name: "Your table is ready." })).toBeVisible();
      // The same node, so the region was not remounted (a new one would announce nothing).
      expect(screen.getByRole("status")).toBe(region);
      expect(region).toHaveTextContent(
        "Your table is ready. Come to the host stand and say number 14.",
      );
      expect(container.querySelector("[data-surface]")).toHaveAttribute("data-surface", "called");
    });
  });

  describe("**Outcome:** After the entry reaches a final state, the page shows the outcome and the join form.", () => {
    it.each([
      ["seated", "You've been seated. Enjoy your meal."],
      ["cancelled", "You left the waitlist."],
      ["skipped", "Your number was called and passed."],
    ] as const)("shows a %s entry's outcome above the join form", (status, outcome) => {
      renderView({ entry: entry({ status }), partiesAhead: null });

      expect(screen.getByText(outcome)).toBeVisible();
      expect(screen.getByRole("heading", { name: copy.joinHeading })).toBeVisible();
      expect(screen.getByLabelText(copy.partySizeLabel)).toBeVisible();
      expect(screen.getByRole("button", { name: copy.joinButton })).toBeVisible();
      expect(screen.queryByText(/Waiting, number/)).not.toBeInTheDocument();
    });

    it("shows no outcome line when the guest has no entry today", () => {
      renderView({ entry: null, partiesAhead: null });

      for (const outcome of Object.values(copy.outcome)) {
        expect(screen.queryByText(outcome)).not.toBeInTheDocument();
      }
    });
  });
  describe("**Cancel:** A guest can cancel their own active entry while it is `waiting` or `called`; it becomes `cancelled`, and if it was `waiting` every waiting entry behind it has one fewer party ahead.", () => {
    it.each([
      ["waiting", 2],
      ["called", null],
    ] as const)(
      "offers a %s guest a Leave form naming their entry and the status they see",
      (status, partiesAhead) => {
        renderView({ entry: entry({ status }), partiesAhead });

        const button = screen.getByRole("button", { name: copy.leaveButton });
        expect(button.closest("form")).toHaveFormValues({
          entryId: "22222222-2222-4222-8222-222222222222",
          expectedStatus: status,
        });
      },
    );

    it("sends the Leave form to the cancel action", async () => {
      renderView({ entry: entry({ status: "waiting" }), partiesAhead: 0 });

      await userEvent.click(screen.getByRole("button", { name: copy.leaveButton }));

      await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
      const formData = cancel.mock.calls[0][1] as FormData;
      expect(formData.get("entryId")).toBe("22222222-2222-4222-8222-222222222222");
      expect(formData.get("expectedStatus")).toBe("waiting");
    });

    it("offers no Leave form without an active entry", () => {
      renderView({ entry: entry({ status: "seated" }), partiesAhead: null });

      expect(screen.queryByRole("button", { name: copy.leaveButton })).not.toBeInTheDocument();
    });
  });

  describe("**Cancel race:** If staff seat or skip the entry at the same moment the guest cancels it, exactly one succeeds and the other fails with `conflict`.", () => {
    it.each([
      ["conflict", 409, "Your place just changed. Here's where it stands now."],
      ["not_found", 404, "That place in line isn't yours or no longer exists. Here's your status."],
      ["invalid_transition", 409, "Your visit has already ended, so there's nothing to leave."],
    ] as const)(
      "shows the %s message above the Leave button when the cancel is refused",
      async (code, status, message) => {
        cancel.mockResolvedValue({ status, body: { code } });
        renderView({ entry: entry({ status: "called" }), partiesAhead: null });
        const button = screen.getByRole("button", { name: copy.leaveButton });

        await userEvent.click(button);

        const shown = await screen.findByText(message);
        expect(shown).toBeVisible();
        // Above the button: the message comes first in document order.
        expect(
          shown.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
      },
    );

    it("shows no message before the guest tries to leave", () => {
      renderView({ entry: entry({ status: "waiting" }), partiesAhead: 1 });

      for (const message of Object.values(copy.cancelRefused)) {
        expect(screen.queryByText(message)).not.toBeInTheDocument();
      }
    });
  });

  describe("**Access:** A visitor who is not signed in is sent to sign-in (401 for actions), and staff get 403 on guest pages and actions.", () => {
    const signedOut = { status: 401, body: { code: "unauthenticated" } };

    function expectSignedOutMessage() {
      expect(
        screen.getByText("You've been signed out. Sign in again to see your place."),
      ).toBeVisible();
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    }

    it("tells a guest whose session ended while joining to sign in again", async () => {
      join.mockResolvedValue(signedOut);
      renderView({ entry: null, partiesAhead: null });

      await userEvent.type(screen.getByLabelText(copy.partySizeLabel), "2");
      await userEvent.click(screen.getByRole("button", { name: copy.joinButton }));

      await screen.findByRole("link", { name: "Sign in" });
      expectSignedOutMessage();
    });

    it("tells a guest whose session ended while leaving to sign in again", async () => {
      cancel.mockResolvedValue(signedOut);
      renderView({ entry: entry({ status: "waiting" }), partiesAhead: 1 });

      await userEvent.click(screen.getByRole("button", { name: copy.leaveButton }));

      await screen.findByRole("link", { name: "Sign in" });
      expectSignedOutMessage();
    });
  });

  it.todo(
    "**Labels:** Every form control on the guest pages has a label and can be used with the keyboard.",
  );
});
