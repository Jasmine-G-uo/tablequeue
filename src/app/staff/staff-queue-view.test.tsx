// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { QueueEntry } from "@/lib/queue/queue";
import { StaffQueueView } from "./staff-queue-view";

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

/** The text of each body row's cells, with every kind of space shown as " " (Intl uses U+202F). */
function bodyRows(): string[][] {
  return [...document.querySelectorAll("tbody tr")].map((row) =>
    [...row.querySelectorAll("th, td")].map((cell) =>
      (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
    ),
  );
}

afterEach(cleanup);

// Acceptance criteria from issue #15 (US-05, US-06, PRD §6.4).
describe("StaffQueueView", () => {
  describe("**Queue list:** The staff page lists today's `waiting` and `called` entries in queue-number order, with number, party size, status, and time joined; entries from earlier days are not shown.", () => {
    it("shows each entry's number, party size, status, and the time it joined in the restaurant's time zone", () => {
      render(
        <StaffQueueView
          entries={[
            entry({ number: 12, partySize: 4, status: "waiting" }),
            entry({
              id: "33333333-3333-4333-8333-333333333333",
              number: 13,
              partySize: 2,
              status: "called",
              // 16:45 UTC is 01:45 the next morning in Tokyo, and 08:45 in Los Angeles.
              joinedAt: new Date("2026-11-20T16:45:00Z"),
            }),
          ]}
          timeZone="Asia/Tokyo"
        />,
      );

      for (const name of ["Number", "Party size", "Status", "Joined"]) {
        expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
      }
      expect(bodyRows().map((cells) => cells.slice(0, 4))).toEqual([
        ["12", "4", "Waiting", "1:00 AM"],
        ["13", "2", "Called", "1:45 AM"],
      ]);
    });
  });

  describe("**Empty queue:** With no `waiting` or `called` entries, the page shows an empty-queue state.", () => {
    it("says no parties are waiting and shows no table rows", () => {
      render(<StaffQueueView entries={[]} timeZone="Asia/Tokyo" />);

      expect(screen.getByText("No parties waiting.")).toBeInTheDocument();
      expect(screen.queryAllByRole("row")).toEqual([]);
    });
  });
  it.todo(
    "**Labels:** Every control on the staff page has a label and can be used with the keyboard, and status changes are announced to screen readers.",
  );
});
