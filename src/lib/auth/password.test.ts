import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

/**
 * bcryptjs is pure JavaScript and cost 12 is deliberate (about 220 ms per hash on a fast
 * machine). These tests run up to three hashes or compares each, so on a slower machine with the
 * whole unit suite in parallel workers they can pass Vitest's 5 s default. A longer limit on this
 * describe only keeps the real cost under test; a global limit would also hide a slow test
 * elsewhere.
 */
const BCRYPT_TEST_TIMEOUT_MS = 30_000;

// Acceptance criteria from issue #2 (US-01).
describe("password storage", () => {
  describe(
    "Passwords are stored only as salted hashes.",
    { timeout: BCRYPT_TEST_TIMEOUT_MS },
    () => {
      it("never returns the plain password and produces a bcrypt hash", async () => {
        const hash = await hashPassword("correct-horse");
        expect(hash).not.toContain("correct-horse");
        expect(hash).toMatch(/^\$2[aby]\$12\$/);
      });

      it("salts each hash, so the same password hashes differently", async () => {
        const [a, b] = await Promise.all([
          hashPassword("correct-horse"),
          hashPassword("correct-horse"),
        ]);
        expect(a).not.toBe(b);
      });

      it("verifies the right password and rejects a wrong one", async () => {
        const hash = await hashPassword("correct-horse");
        expect(await verifyPassword("correct-horse", hash)).toBe(true);
        expect(await verifyPassword("correct-horsf", hash)).toBe(false);
      });
    },
  );
});
