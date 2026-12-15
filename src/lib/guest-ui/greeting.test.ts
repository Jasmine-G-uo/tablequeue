import { describe, expect, it } from "vitest";
import { greetingName } from "./greeting";

// Issue #14, the guest greeting (plan, "Guest greeting"): the owner's rule. No acceptance
// criterion names it, so it is not under a criterion's describe.
describe("greetingName", () => {
  it.each([
    ["sam.lee2@example.com", "Sam"], // cut at the first "."
    ["ann@example.com", "Ann"], // capitalise the first letter
    ["ANN_B@example.com", "Ann"], // cut at "_", lower-case the rest
    ["max7@example.com", "Max"], // cut at the first digit
  ])("greets %s as %j", (email, name) => {
    expect(greetingName(email)).toBe(name);
  });

  it.each([
    ["an address whose name part starts with a digit", "123@example.com"],
    ["an address whose name part starts with a dot", ".x@example.com"],
    ["an empty string", ""],
    ["a missing email", undefined],
    ["a null email", null],
  ])("gives no greeting for %s", (_case, email) => {
    expect(greetingName(email)).toBeNull();
  });
});
