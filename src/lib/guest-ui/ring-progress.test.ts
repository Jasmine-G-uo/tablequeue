import { describe, expect, it } from "vitest";
import { ringProgress } from "./ring-progress";

// Issue #14, criterion 8: the ring's fill on the status page (plan, "The ring (V1)").
describe("**Status page:** With no active entry, the page shows the join form; with one, it shows the queue number, party size, status, and (while `waiting`) parties ahead.", () => {
  it.each([
    [0, 0.9],
    [1, 0.81],
    [3, 0.63],
    [10, 0],
    [15, 0],
  ])("fills a waiting ring with %i parties ahead to %d on a fixed ten-place scale", (ahead, p) => {
    expect(ringProgress("waiting", ahead)).toBeCloseTo(p, 10);
  });

  it("fills the ring completely once the guest is called", () => {
    expect(ringProgress("called", 0)).toBe(1);
  });
});
