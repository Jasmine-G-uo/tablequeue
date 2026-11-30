import { describe, it } from "vitest";

// Acceptance criteria from issue #14 (PRD §4.1, AD-6).
describe("restaurantTimeZone", () => {
  it.todo(
    "**Today:** The service day is the date in the time zone named by `RESTAURANT_TIME_ZONE`; reading the setting fails with an error that names the variable when it is missing, empty, or not a valid time zone.",
  );
});
