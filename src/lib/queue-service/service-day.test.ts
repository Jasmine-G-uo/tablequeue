import { describe, it } from "vitest";

// Acceptance criteria from issue #9 (PRD §4.1, AD-6).
describe("serviceDayFor", () => {
  it.todo(
    "**Service day:** `serviceDayFor(now, timeZone)` returns the restaurant's local date: 23:59 and 00:00 in `America/Los_Angeles` fall on different service days.",
  );
  it.todo(
    "**UTC vs local date:** An instant that is already the next day in UTC but still the same day in `America/Los_Angeles` gets the local date.",
  );
  it.todo(
    "**DST change:** On a daylight-saving change day (spring forward and fall back), times just before and after the change map to the correct local date.",
  );
});
