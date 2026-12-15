// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueEntry } from "@/lib/queue/queue";
import { StaffQueueView } from "./staff-queue-view";

const callNext = vi.fn();
const seat = vi.fn();
const skip = vi.fn();
const signOut = vi.fn();

function entry(overrides: Partial<QueueEntry>): QueueEntry {
  const joinedAt = new Date("2026-11-20T16:00:00Z");
  return {
    id: "22222222-2222-4222-8222-222222222222",
    restaurantId: "00000000-0000-4000-8000-000000000001",
    guestId: "11111111-1111-4111-8111-111111111111",
    partySize: 4,
    serviceDay: "2026-11-21",
    number: 12,
    status: "waiting",
    joinedAt,
    statusChangedAt: joinedAt,
    ...overrides,
  };
}

/** The view in the restaurant's zone (Tokyo), with mock actions. */
function renderView(entries: QueueEntry[]) {
  return render(
    <StaffQueueView
      entries={entries}
      timeZone="Asia/Tokyo"
      callNext={callNext}
      seat={seat}
      skip={skip}
      signOut={signOut}
    />,
  );
}

/** The text of each body row's cells, with every kind of space shown as " " (Intl uses U+202F). */
function bodyRows(): string[][] {
  return [...document.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("th, td")].map((cell) =>
      (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
    ),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(cleanup);

// Acceptance criteria from issue #15 (US-05, US-06, PRD §6.4).
describe("StaffQueueView", () => {
  describe("**Queue list:** The staff page lists today's `waiting` and `called` entries in queue-number order, with number, party size, status, and time joined; entries from earlier days are not shown.", () => {
    it("shows each entry's number, party size, status, and the time it joined in the restaurant's time zone", () => {
      renderView([
        entry({ number: 12, partySize: 4, status: "waiting" }),
        entry({
          id: "33333333-3333-4333-8333-333333333333",
          number: 13,
          partySize: 2,
          status: "called",
          // 16:45 UTC is 01:45 the next morning in Tokyo, and 08:45 in Los Angeles.
          joinedAt: new Date("2026-11-20T16:45:00Z"),
        }),
      ]);

      for (const name of ["Number", "Party size", "Status", "Joined"]) {
        expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
      }
      expect(bodyRows().map((cells) => cells.slice(0, 4))).toEqual([
        ["12", "4", "Waiting", "1:00 AM"],
        ["13", "2", "Called", "1:45 AM"],
      ]);
    });

    it("shows a called row on the called surface, so it stands out from the waiting rows (plan §2.5)", () => {
      renderView([
        entry({ number: 12, status: "waiting" }),
        entry({ id: "33333333-3333-4333-8333-333333333333", number: 13, status: "called" }),
      ]);
      const [waitingRow, calledRow] = [...document.querySelectorAll("tbody tr")];

      // The attribute swaps the tokens; the classes paint the row with them (jsdom has no CSS).
      expect(calledRow).toHaveAttribute("data-surface", "called");
      expect(calledRow).toHaveClass("bg-surface", "text-ink");
      expect(waitingRow).not.toHaveAttribute("data-surface");
    });
  });

  describe("**Empty queue:** With no `waiting` or `called` entries, the page shows an empty-queue state.", () => {
    it("says no parties are waiting and shows no table rows", () => {
      renderView([]);

      expect(screen.getByText("No parties waiting.")).toBeInTheDocument();
      expect(screen.queryAllByRole("row")).toEqual([]);
    });
  });

  describe('**Call next:** "Call next" changes the lowest-numbered `waiting` entry to `called`; with no `waiting` entries it changes nothing and returns `queue_empty`.', () => {
    it.each([
      ["a queue with a waiting party", [entry({ status: "waiting" })]],
      // The server answers queue_empty; the button does not guess from the list it shows.
      ["an empty queue", []],
    ])(
      "has a Call next submit button that runs the call-next action, with %s",
      async (_case, entries) => {
        callNext.mockResolvedValue(undefined);
        renderView(entries);

        const button = screen.getByRole("button", { name: "Call next" });
        expect(button).toHaveAttribute("type", "submit");
        await userEvent.click(button);

        await waitFor(() => expect(callNext).toHaveBeenCalledOnce());
      },
    );
  });

  describe("**Seat / skip:** A `called` entry can be marked `seated` or `skipped`, and it leaves the active list.", () => {
    const WAITING_ID = "55555555-5555-4555-8555-555555555555";
    const CALLED_ID = "66666666-6666-4666-8666-666666666666";

    it("gives called rows Seat and Skip submit buttons that send the entry's id, and waiting rows none", async () => {
      seat.mockResolvedValue(undefined);
      skip.mockResolvedValue(undefined);
      renderView([
        entry({ id: WAITING_ID, number: 12, status: "waiting" }),
        entry({ id: CALLED_ID, number: 13, status: "called" }),
      ]);
      const [waitingRow, calledRow] = [...document.querySelectorAll("tbody tr")] as HTMLElement[];

      expect(within(waitingRow).queryAllByRole("button")).toEqual([]);

      const seatButton = within(calledRow).getByRole("button", { name: /^Seat/ });
      const skipButton = within(calledRow).getByRole("button", { name: /^Skip/ });
      expect(seatButton).toHaveAttribute("type", "submit");
      expect(skipButton).toHaveAttribute("type", "submit");

      await userEvent.click(seatButton);
      await waitFor(() => expect(seat).toHaveBeenCalledOnce());
      expect((seat.mock.calls[0][1] as FormData).get("entryId")).toBe(CALLED_ID);

      await userEvent.click(skipButton);
      await waitFor(() => expect(skip).toHaveBeenCalledOnce());
      expect((skip.mock.calls[0][1] as FormData).get("entryId")).toBe(CALLED_ID);
    });
  });

  describe("**Labels:** Every control on the staff page has a label and can be used with the keyboard, and status changes are announced to screen readers.", () => {
    const CALLED_ID = "66666666-6666-4666-8666-666666666666";
    const OTHER_CALLED_ID = "77777777-7777-4777-8777-777777777777";

    /** Presses Tab until `element` has focus (at most 10 times) and checks that it got there. */
    async function tabTo(user: ReturnType<typeof userEvent.setup>, element: HTMLElement) {
      for (let i = 0; i < 10 && document.activeElement !== element; i += 1) await user.tab();
      expect(document.activeElement).toBe(element);
    }

    it("Call next, Seat and Skip are reached with Tab and used with Enter or Space; no tabindex above 0", async () => {
      callNext.mockResolvedValue(undefined);
      seat.mockResolvedValue(undefined);
      skip.mockResolvedValue(undefined);
      const user = userEvent.setup();
      const { container } = renderView([entry({ id: CALLED_ID, number: 13, status: "called" })]);

      await tabTo(user, screen.getByRole("button", { name: "Call next" }));
      await user.keyboard("{Enter}");
      await waitFor(() => expect(callNext).toHaveBeenCalledOnce());

      await tabTo(user, screen.getByRole("button", { name: /^Seat/ }));
      await user.keyboard(" ");
      await waitFor(() => expect(seat).toHaveBeenCalledOnce());

      await tabTo(user, screen.getByRole("button", { name: /^Skip/ }));
      await user.keyboard("{Enter}");
      await waitFor(() => expect(skip).toHaveBeenCalledOnce());

      for (const element of container.querySelectorAll("[tabindex]")) {
        expect(Number(element.getAttribute("tabindex"))).toBeLessThanOrEqual(0);
      }
    });

    it("names every control uniquely: Call next, Sign out, and Seat / Skip with the row's number", () => {
      renderView([
        entry({ id: CALLED_ID, number: 12, status: "called" }),
        entry({ id: OTHER_CALLED_ID, number: 13, status: "called" }),
      ]);
      const names = [
        "Call next",
        "Sign out",
        "Seat number 12",
        "Skip number 12",
        "Seat number 13",
        "Skip number 13",
      ];

      // getByRole throws on no match and on several, so each name is there exactly once.
      for (const name of names) expect(screen.getByRole("button", { name })).toBeInTheDocument();
      expect(screen.getAllByRole("button")).toHaveLength(names.length);
    });

    it("labels the queue table with a caption and column headers", () => {
      renderView([entry({ status: "waiting" })]);

      const table = screen.getByRole("table", { name: "Today's queue" });
      for (const name of ["Number", "Party size", "Status", "Joined", "Actions"]) {
        expect(within(table).getByRole("columnheader", { name })).toBeInTheDocument();
      }
    });

    it("Sign out is reached with Tab and runs the sign-out action with Enter", async () => {
      signOut.mockResolvedValue(undefined);
      const user = userEvent.setup();
      renderView([]);

      await tabTo(user, screen.getByRole("button", { name: "Sign out" }));
      await user.keyboard("{Enter}");

      await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    });

    it.each([
      ["a queue with entries", [entry({ status: "waiting" })]],
      ["an empty queue", []],
    ])(
      "has one polite, atomic status region outside the list, empty before any action, with %s",
      (_case, entries) => {
        renderView(entries);

        // getByRole also fails if there is more than one region.
        const region = screen.getByRole("status");
        expect(region).toHaveAttribute("aria-live", "polite");
        expect(region).toHaveAttribute("aria-atomic", "true");
        expect(region).toBeEmptyDOMElement();
        expect(screen.queryByRole("table")?.contains(region) ?? false).toBe(false);
      },
    );

    it("announces each action's result in the same region: called, seated, skipped, then queue_empty", async () => {
      const user = userEvent.setup();
      renderView([entry({ id: CALLED_ID, number: 12, status: "called" })]);
      const region = screen.getByRole("status");

      callNext.mockResolvedValue({ entry: entry({ number: 14, status: "called" }) });
      await user.click(screen.getByRole("button", { name: "Call next" }));
      await waitFor(() => expect(region).toHaveTextContent(/^Number 14 called\.$/));

      seat.mockResolvedValue({ entry: entry({ id: CALLED_ID, number: 12, status: "seated" }) });
      await user.click(screen.getByRole("button", { name: "Seat number 12" }));
      await waitFor(() => expect(region).toHaveTextContent(/^Number 12 seated\.$/));

      skip.mockResolvedValue({ entry: entry({ id: CALLED_ID, number: 12, status: "skipped" }) });
      await user.click(screen.getByRole("button", { name: "Skip number 12" }));
      await waitFor(() => expect(region).toHaveTextContent(/^Number 12 skipped\.$/));

      callNext.mockResolvedValue({ status: 409, body: { code: "queue_empty" } });
      await user.click(screen.getByRole("button", { name: "Call next" }));
      await waitFor(() => expect(region).toHaveTextContent(/^No parties are waiting\.$/));

      expect(screen.getByRole("status")).toBe(region);
    });

    // Every code a staff action can return (actions.ts, http.ts): the region says what happened.
    it.each([
      ["Call next", 409, "queue_empty", "No parties are waiting."],
      ["Call next", 401, "unauthenticated", "Your session has ended. Sign in again."],
      ["Call next", 403, "forbidden", "Only staff can run the queue."],
      [
        "Seat number 12",
        409,
        "conflict",
        "Someone else changed that party first. The list is up to date.",
      ],
      [
        "Seat number 12",
        409,
        "invalid_transition",
        "That party can no longer be seated or skipped. The list is up to date.",
      ],
      ["Skip number 12", 404, "not_found", "That party is not in today's queue."],
    ])("%s refused with %i %s announces: %s", async (button, status, code, message) => {
      for (const action of [callNext, seat, skip]) {
        action.mockResolvedValue({ status, body: { code } });
      }
      const user = userEvent.setup();
      renderView([entry({ id: CALLED_ID, number: 12, status: "called" })]);
      const region = screen.getByRole("status");

      await user.click(screen.getByRole("button", { name: button }));

      await waitFor(() => expect(region.textContent).toBe(message));
    });
  });
});
