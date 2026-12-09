// Creates the staff account, or updates its password when it already exists (PRD §6.3).
// Usage: npm run db:seed-staff   (STAFF_EMAIL, STAFF_PASSWORD and DATABASE_URL; .env.local is
//                                 loaded if present)
// Staff accounts exist only through this script: self-registration always creates a guest.
import pg from "pg";
// Node 24 strips the types of these dependency-free .ts modules, so the seed hashes and validates
// exactly like guest registration (one rule set, one hash function).
import { hashPassword } from "../src/lib/auth/password.ts";
import { validateRegistration } from "../src/lib/auth/validation.ts";
import { withExplicitSslMode } from "../src/lib/db/ssl-mode.mjs";

/**
 * The staff account from the environment: the guest rules for email and password (normalized
 * email, 8 characters to 72 bytes). Throws an error that names the variable, never its value.
 * @param {Record<string, string | undefined>} env
 * @returns {{ email: string, password: string }}
 */
export function staffSeedInput(env) {
  if (!env.STAFF_EMAIL) throw new Error("STAFF_EMAIL is not set (see .env.example)");
  if (!env.STAFF_PASSWORD) throw new Error("STAFF_PASSWORD is not set (see .env.example)");
  const result = validateRegistration({ email: env.STAFF_EMAIL, password: env.STAFF_PASSWORD });
  if (result.ok) return result.value;
  throw new Error(
    result.error.code === "invalid_email"
      ? "STAFF_EMAIL is not a valid email address"
      : "STAFF_PASSWORD must be at least 8 characters and at most 72 bytes",
  );
}

/**
 * Inserts the staff account, or updates the password of the staff account with that email, so a
 * re-run never creates a duplicate. A guest's email is refused and the guest row is left alone:
 * the seed never turns a self-registered guest into staff.
 * @param {{ query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> }} db
 * @param {{ email: string, password: string }} account
 * @returns {Promise<{ id: string, created: boolean }>}
 */
export async function seedStaff(db, { email, password }) {
  const passwordHash = await hashPassword(password);
  // xmax = 0 only on a freshly inserted row, so it tells a create from an update.
  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'staff')
     ON CONFLICT ((lower(email))) DO UPDATE SET password_hash = EXCLUDED.password_hash
       WHERE users.role = 'staff'
     RETURNING id, (xmax = 0) AS created`,
    [email, passwordHash],
  );
  if (rows.length === 0) throw new Error("STAFF_EMAIL belongs to a guest account");
  return { id: rows[0].id, created: rows[0].created };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const account = staffSeedInput(process.env);
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (see .env.example)");
    const client = new pg.Client({
      connectionString: withExplicitSslMode(process.env.DATABASE_URL),
    });
    await client.connect();
    try {
      const { created } = await seedStaff(client, account);
      // No email or password in the output.
      console.log(created ? "staff account created" : "staff account updated");
    } finally {
      await client.end();
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
