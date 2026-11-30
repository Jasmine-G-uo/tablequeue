import { describe, expect, it } from "vitest";
import { serviceDayFor } from "./service-day";

const LA = "America/Los_Angeles";

// Acceptance criteria from issue #9 (PRD §4.1, AD-6).
describe("serviceDayFor", () => {
  it("**Service day:** `serviceDayFor(now, timeZone)` returns the restaurant's local date: 23:59 and 00:00 in `America/Los_Angeles` fall on different service days.", () => {
    expect(serviceDayFor(new Date("2026-11-21T07:59:00Z"), LA)).toBe("2026-11-20"); // 23:59 PST
    expect(serviceDayFor(new Date("2026-11-21T08:00:00Z"), LA)).toBe("2026-11-21"); // 00:00 PST

    // Other zones, so the machine's own time zone cannot satisfy the test.
    const instant = new Date("2026-11-20T16:00:00Z");
    expect(serviceDayFor(instant, "Asia/Tokyo")).toBe("2026-11-21"); // 01:00 JST
    expect(serviceDayFor(instant, "UTC")).toBe("2026-11-20");
    expect(serviceDayFor(instant, LA)).toBe("2026-11-20"); // 08:00 PST
  });
  it("**UTC vs local date:** An instant that is already the next day in UTC but still the same day in `America/Los_Angeles` gets the local date.", () => {
    // 03:00 UTC on the 21st is 19:00 PST on the 20th.
    expect(serviceDayFor(new Date("2026-11-21T03:00:00Z"), LA)).toBe("2026-11-20");
  });
  it("**DST change:** On a daylight-saving change day (spring forward and fall back), times just before and after the change map to the correct local date.", () => {
    // Spring forward, 2026-03-08: 02:00 PST jumps to 03:00 PDT.
    expect(serviceDayFor(new Date("2026-03-08T09:59:00Z"), LA)).toBe("2026-03-08"); // 01:59 PST
    expect(serviceDayFor(new Date("2026-03-08T10:00:00Z"), LA)).toBe("2026-03-08"); // 03:00 PDT
    // The midnight after it is at UTC-7.
    expect(serviceDayFor(new Date("2026-03-09T06:59:00Z"), LA)).toBe("2026-03-08"); // 23:59 PDT
    expect(serviceDayFor(new Date("2026-03-09T07:00:00Z"), LA)).toBe("2026-03-09"); // 00:00 PDT

    // Fall back, 2026-11-01: 02:00 PDT falls back to 01:00 PST.
    expect(serviceDayFor(new Date("2026-11-01T08:59:00Z"), LA)).toBe("2026-11-01"); // 01:59 PDT
    expect(serviceDayFor(new Date("2026-11-01T09:00:00Z"), LA)).toBe("2026-11-01"); // 01:00 PST
    // The midnight after it is at UTC-8.
    expect(serviceDayFor(new Date("2026-11-02T07:59:00Z"), LA)).toBe("2026-11-01"); // 23:59 PST
    expect(serviceDayFor(new Date("2026-11-02T08:00:00Z"), LA)).toBe("2026-11-02"); // 00:00 PST
  });
});
