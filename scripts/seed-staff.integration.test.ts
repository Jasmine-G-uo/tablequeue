import bcrypt from "bcryptjs";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { authenticate } from "@/lib/auth/authenticate";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { registerGuest } from "@/lib/auth/users";
import { createTestPool, truncate } from "../test/db";
import { seedStaff } from "./seed-staff.mjs";

const pool = createTestPool();
const STAFF = { email: "host-stand@example.com", password: "first-pass-11" };
// bcrypt cost 12 runs several times per test; under a loaded machine 5 s is not enough.
const BCRYPT_TIMEOUT_MS = 30_000;

interface UserRow {
  id: string;
  email: string;
  role: string;
  password_hash: string;
}

async function users(): Promise<UserRow[]> {
  const { rows } = await pool.query<UserRow>(
    "SELECT id, email, role, password_hash FROM users ORDER BY email",
  );
  return rows;
}

beforeEach(() => truncate(pool, ["users", "login_attempts"]));
afterAll(() => pool.end());

// Acceptance criteria from issue #15 (PRD §6.3).
describe("staff seed script (PostgreSQL)", () => {
  describe("**Staff seed:** The seed script reads the staff email and password from environment variables, refuses to run if either is missing or the password is shorter than 8 characters, hashes the password like a guest password, and re-running it updates the existing staff account instead of creating a duplicate; `.env.example` lists the variables with placeholders.", () => {
    it(
      "creates one staff account, hashed like a guest password",
      async () => {
        const result = await seedStaff(pool, STAFF);

        expect(result).toEqual({ id: expect.any(String), created: true });
        const rows = await users();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: result.id, email: STAFF.email, role: "staff" });
        expect(rows[0].password_hash).not.toContain(STAFF.password);
        expect(await verifyPassword(STAFF.password, rows[0].password_hash)).toBe(true);
        expect(bcrypt.getRounds(rows[0].password_hash)).toBe(
          bcrypt.getRounds(await hashPassword("any-password")),
        );
      },
      BCRYPT_TIMEOUT_MS,
    );

    it(
      "lets the seeded staff member sign in, with the staff role",
      async () => {
        await seedStaff(pool, STAFF);

        expect(
          await authenticate(pool, { email: " Host-Stand@Example.com", password: STAFF.password }),
        ).toMatchObject({ ok: true, value: { email: STAFF.email, role: "staff" } });
      },
      BCRYPT_TIMEOUT_MS,
    );

    it(
      "re-running it updates the existing staff account's password instead of creating a duplicate",
      async () => {
        const first = await seedStaff(pool, STAFF);

        const second = await seedStaff(pool, { email: STAFF.email, password: "second-pass-22" });

        expect(second).toEqual({ id: first.id, created: false });
        const rows = await users();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ id: first.id, role: "staff" });
        expect(
          await authenticate(pool, { email: STAFF.email, password: "second-pass-22" }),
        ).toMatchObject({ ok: true, value: { id: first.id, role: "staff" } });
        expect(await authenticate(pool, { email: STAFF.email, password: STAFF.password })).toEqual({
          ok: false,
          error: { code: "invalid_credentials" },
        });
      },
      BCRYPT_TIMEOUT_MS,
    );

    // Owner's decision (plan, "Seed: a guest already uses the email"): never promote a guest.
    it(
      "refuses an email that already belongs to a guest and leaves the guest unchanged",
      async () => {
        await registerGuest(pool, { email: STAFF.email, password: "guest-pass-33" });
        const before = await users();

        await expect(seedStaff(pool, STAFF)).rejects.toThrow(
          "STAFF_EMAIL belongs to a guest account",
        );

        expect(await users()).toEqual(before);
        expect(before[0].role).toBe("guest");
      },
      BCRYPT_TIMEOUT_MS,
    );
  });
});
