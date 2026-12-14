import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceDayFor } from "./service-day";
import { restaurantTimeZone } from "./time-zone";

const VAR = "RESTAURANT_TIME_ZONE";

afterEach(() => {
  vi.unstubAllEnvs();
});

// Acceptance criteria from issue #14 (PRD §4.1, AD-6).
describe("restaurantTimeZone", () => {
  describe("**Today:** The service day is the date in the time zone named by `RESTAURANT_TIME_ZONE`; reading the setting fails with an error that names the variable when it is missing, empty, or not a valid time zone.", () => {
    it.each(["America/Los_Angeles", "Asia/Kolkata", "UTC"])("returns %s unchanged", (zone) => {
      vi.stubEnv(VAR, zone);
      expect(restaurantTimeZone()).toBe(zone);
    });

    it("gives the service day in the configured zone, not the machine's", () => {
      // 16:00 UTC is 08:00 on the 20th in Los Angeles and 01:00 on the 21st in Tokyo, so no
      // single machine time zone can satisfy both assertions.
      const now = new Date("2026-11-20T16:00:00Z");
      vi.stubEnv(VAR, "America/Los_Angeles");
      expect(serviceDayFor(now, restaurantTimeZone())).toBe("2026-11-20");
      vi.stubEnv(VAR, "Asia/Tokyo");
      expect(serviceDayFor(now, restaurantTimeZone())).toBe("2026-11-21");
    });

    it.each([
      ["missing", undefined],
      ["empty", ""],
      ["not a valid time zone", "Mars/Olympus"],
    ])("throws an error naming the variable when it is %s", (_case, value) => {
      vi.stubEnv(VAR, value);
      expect(() => restaurantTimeZone()).toThrow(VAR);
    });

    // Partner review of #23: configuration does not belong in logs or error pages.
    it("never repeats the invalid value in the error, not even through its cause", () => {
      const value = "Mars/Olympus";
      vi.stubEnv(VAR, value);

      let error: unknown;
      try {
        restaurantTimeZone();
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toContain(VAR);
      expect((error as Error).message).not.toContain(value);
      expect((error as Error).cause).toBeUndefined();
    });
  });
});
