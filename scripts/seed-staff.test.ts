import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
import { staffSeedInput } from "./seed-staff.mjs";

const EMAIL = "host-stand@example.com";
const PASSWORD = "open-sesame-12";

/** The error `staffSeedInput` throws for `env`, or undefined if it returns. */
function refusal(env: Record<string, string | undefined>): Error | undefined {
  try {
    staffSeedInput(env);
  } catch (error) {
    return error as Error;
  }
  return undefined;
}

// Acceptance criteria from issue #15 (PRD §6.3).
describe("staff seed script", () => {
  describe("**Staff seed:** The seed script reads the staff email and password from environment variables, refuses to run if either is missing or the password is shorter than 8 characters, hashes the password like a guest password, and re-running it updates the existing staff account instead of creating a duplicate; `.env.example` lists the variables with placeholders.", () => {
    it("reads the staff account from STAFF_EMAIL and STAFF_PASSWORD, with the email normalized like a guest's", () => {
      expect(
        staffSeedInput({ STAFF_EMAIL: " Host-Stand@Example.com ", STAFF_PASSWORD: PASSWORD }),
      ).toEqual({
        email: EMAIL,
        password: PASSWORD,
      });
    });

    it("accepts a password of exactly 8 characters", () => {
      expect(staffSeedInput({ STAFF_EMAIL: EMAIL, STAFF_PASSWORD: "12345678" })).toEqual({
        email: EMAIL,
        password: "12345678",
      });
    });

    it.each([
      ["STAFF_EMAIL is missing", { STAFF_PASSWORD: PASSWORD }, "STAFF_EMAIL"],
      ["STAFF_EMAIL is empty", { STAFF_EMAIL: "", STAFF_PASSWORD: PASSWORD }, "STAFF_EMAIL"],
      [
        "STAFF_EMAIL is not an email address",
        { STAFF_EMAIL: "host-stand", STAFF_PASSWORD: PASSWORD },
        "STAFF_EMAIL",
      ],
      ["STAFF_PASSWORD is missing", { STAFF_EMAIL: EMAIL }, "STAFF_PASSWORD"],
      ["STAFF_PASSWORD is empty", { STAFF_EMAIL: EMAIL, STAFF_PASSWORD: "" }, "STAFF_PASSWORD"],
      [
        "the password is 7 characters",
        { STAFF_EMAIL: EMAIL, STAFF_PASSWORD: "1234567" },
        "STAFF_PASSWORD",
      ],
      // bcrypt ignores everything after 72 bytes, so guests are refused there too.
      [
        "the password is 73 bytes",
        { STAFF_EMAIL: EMAIL, STAFF_PASSWORD: "p".repeat(73) },
        "STAFF_PASSWORD",
      ],
    ])("refuses to run when %s, naming the variable and never a value", (_case, env, name) => {
      const error = refusal(env);

      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toContain(name);
      for (const value of Object.values(env)) {
        if (value) expect(error?.message).not.toContain(value);
      }
      expect(error?.cause).toBeUndefined();
    });

    it("`.env.example` lists STAFF_EMAIL and STAFF_PASSWORD, and its password placeholder is refused", () => {
      const text = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
      const example = parseEnv(text);

      expect(text).toMatch(/^STAFF_EMAIL=/m);
      expect(text).toMatch(/^STAFF_PASSWORD=/m);
      expect(example.STAFF_EMAIL).toBe("staff@example.com");
      // An empty placeholder can never become a real password by accident.
      expect(refusal(example)?.message).toContain("STAFF_PASSWORD");
    });
  });
});
