import { describe, expect, it } from "vitest";
import { partySizeFromForm } from "./party-size";

// Acceptance criteria from issue #14 (US-02, PRD §4.1).
describe("partySizeFromForm", () => {
  describe("**Invalid party size:** An invalid party size is rejected with `invalid_party_size` and no entry is created.", () => {
    // A form field is always text; only plain 1-2 digit numbers become numbers, and the domain's
    // validatePartySize stays the one rule that accepts or rejects them.
    it.each([
      ["3", 3],
      ["20", 20],
    ])("turns the plain digits %j into the number %j", (value, expected) => {
      expect(partySizeFromForm(value)).toBe(expected);
    });

    it.each([" 3", "3.0", "3e1", "100", "", "abc"])(
      "passes %j through unchanged, for the domain to reject",
      (value) => {
        expect(partySizeFromForm(value)).toBe(value);
      },
    );

    it("passes a missing field and a file through unchanged", () => {
      const file = new File(["4"], "party.txt");
      expect(partySizeFromForm(null)).toBeNull();
      expect(partySizeFromForm(file)).toBe(file);
    });
  });
});
