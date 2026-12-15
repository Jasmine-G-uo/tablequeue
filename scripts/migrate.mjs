// Applies db/migrations/*.sql in filename order, once each, recording them in schema_migrations.
// Usage: npm run db:migrate            (uses DATABASE_URL_UNPOOLED, else DATABASE_URL; .env.local
//                                       is loaded if present; see migrationTarget below)
//        migrate(url) from test setup  (integration tests pass TEST_DATABASE_URL)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { withExplicitSslMode } from "../src/lib/db/ssl-mode.mjs";

const migrationsDir = fileURLToPath(new URL("../db/migrations/", import.meta.url));

// Session-level advisory lock that serializes migration runs on one database (for example a
// manual db:migrate during a Vercel build). Session locks need a direct connection, which is why
// Vercel builds migrate through DATABASE_URL_UNPOOLED and never through PgBouncer.
export const MIGRATION_LOCK_ID = 6983016;

// How long a run waits for that lock before giving up, so a stuck run (for example a manual
// db:migrate that never finished) fails the next deploy quickly instead of holding it until
// Vercel's build limit. lock_timeout takes 1..2147483647 ms; 0 would mean no limit.
export const MIGRATION_LOCK_TIMEOUT_MS = 60_000;
const MAX_LOCK_TIMEOUT_MS = 2147483647;

/**
 * Lower-cased host without trailing dots or Neon's "-pooler" suffix, so a fully qualified name
 * ("host.") and the pooled and direct hosts all compare equal.
 */
function normalizeHost(host) {
  return host
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "")
    .replace(/-pooler(?=\.|$)/, "");
}

/**
 * Host of a database URL. A URL that does not parse is refused with a fresh Error naming only the
 * variable: Node's "Invalid URL" keeps the raw string (password included) in error.input.
 */
function hostOf(url, name, prefix) {
  try {
    return new URL(url).hostname;
  } catch {
    throw new Error(`${prefix}${name} is not a valid URL`);
  }
}

// A bare host name: letters, digits, dots and hyphens. Rejects URLs, ports, paths and credentials.
const BARE_HOST = /^[a-z0-9.-]+$/i;

/**
 * Picks the database the migrate CLI runs against and describes it for the build log.
 * Throws instead of guessing: on Vercel the direct URL is required, and every Vercel build except
 * production must prove that neither the migrate target (DATABASE_URL_UNPOOLED) nor the runtime
 * pool (DATABASE_URL) is the production host (static Preview URLs point at production until Neon
 * injects the preview branch's URL). A missing DATABASE_URL or a missing or malformed
 * PRODUCTION_DATABASE_HOST fails closed, and no value is ever echoed.
 * @param {Record<string, string | undefined>} env
 * @returns {{ url: string, description: string }}
 */
export function migrationTarget(env) {
  const onVercel = Boolean(env.VERCEL || env.VERCEL_ENV);
  const url = env.DATABASE_URL_UNPOOLED || (onVercel ? undefined : env.DATABASE_URL);
  if (!url) {
    throw new Error(
      onVercel
        ? "DATABASE_URL_UNPOOLED is not set: is the Neon integration connected for this environment?"
        : "DATABASE_URL is not set (see .env.example)",
    );
  }
  const environment = env.VERCEL_ENV || (onVercel ? "unknown" : "local");
  const guarded = onVercel && environment !== "production";
  const label = environment === "preview" ? "Preview" : `Non-production (${environment})`;
  const prefix = guarded ? `${label} build stopped: ` : "";
  const host = hostOf(
    url,
    env.DATABASE_URL_UNPOOLED ? "DATABASE_URL_UNPOOLED" : "DATABASE_URL",
    prefix,
  );

  if (guarded) {
    const productionHost = env.PRODUCTION_DATABASE_HOST?.trim() ?? "";
    if (productionHost && !BARE_HOST.test(productionHost)) {
      throw new Error(
        `${label} build stopped: PRODUCTION_DATABASE_HOST must be a bare host name ` +
          "(e.g. ep-xxxx.us-east-1.aws.neon.tech), not a URL; never put a password in it.",
      );
    }
    // The runtime pool uses DATABASE_URL, so it must be off production too (fail closed if unset).
    if (!env.DATABASE_URL) {
      throw new Error(
        `${label} build stopped: DATABASE_URL is not set, so the runtime database cannot be ` +
          "checked. Is the Neon integration connected for this environment?",
      );
    }
    const runtimeHost = hostOf(env.DATABASE_URL, "DATABASE_URL", prefix);
    // A value made only of dots normalizes to "" and counts as unset.
    const production = normalizeHost(productionHost);
    if (
      !production ||
      production === normalizeHost(host) ||
      production === normalizeHost(runtimeHost)
    ) {
      throw new Error(
        `${label} build stopped: the database is production or unverified. Redeploy this ` +
          "deployment; if it fails again, check PRODUCTION_DATABASE_HOST.",
      );
    }
  }

  return { url: withExplicitSslMode(url), description: `migrating ${host} (${environment})` };
}

/**
 * @param {string} connectionString
 * @param {{ log?: (line: string) => void, lockTimeoutMs?: number }} [options]
 */
export async function migrate(
  connectionString,
  { log = console.log, lockTimeoutMs = MIGRATION_LOCK_TIMEOUT_MS } = {},
) {
  if (!connectionString) throw new Error("migrate: no database URL given");
  if (
    !Number.isInteger(lockTimeoutMs) ||
    lockTimeoutMs < 1 ||
    lockTimeoutMs > MAX_LOCK_TIMEOUT_MS
  ) {
    throw new Error(
      `migrate: lockTimeoutMs must be a whole number of milliseconds from 1 to ${MAX_LOCK_TIMEOUT_MS}`,
    );
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // A second run waits here, then finds every file already applied. lock_timeout bounds the
    // wait (it covers advisory locks too: 55P03, checked on postgres:17).
    await client.query("SELECT set_config('lock_timeout', $1, false)", [String(lockTimeoutMs)]);
    try {
      await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    } catch (error) {
      if (error.code !== "55P03") throw error;
      throw new Error(
        `migrate: gave up after ${lockTimeoutMs / 1000} s waiting for the migration lock: ` +
          "another db:migrate is still running on this database. Let it finish (or end it), " +
          "then redeploy.",
        { cause: error },
      );
    }
    // The bound is for the migration lock only: a migration may wait for the app's open
    // transactions as long as it needs.
    await client.query("RESET lock_timeout");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((r) => r.name));
    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        log(`applied ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`migration ${file} failed: ${error.message}`, { cause: error });
      }
    }
  } finally {
    // Closing the session releases the lock too; unlocking first just frees it sooner.
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]).catch(() => {});
    await client.end();
  }
}

/**
 * Removes credentials from a message before it reaches the build log:
 * - the userinfo of any `scheme://user:password@` (up to the last "@" before whitespace, so an
 *   unencoded "/" or ":" in the password is covered too). The host stays, so the log is still
 *   useful; a user given in the query string instead (`?user=…` / `&user=…`) is redacted too.
 *   The match starts at "://" itself (the scheme before it stays in the text), so a long run of
 *   letters is never rescanned (linear time) and any scheme is covered;
 * - the value of any `password=…` pair (also `PGPASSWORD=`). A single- or double-quoted value
 *   ends at its closing quote; inside single quotes a backslash escape or a libpq doubled quote
 *   (`'ab''cd'`) does not close it, and a closing quote is never followed by another quote. A
 *   quote that never closes (a message cut off mid-value) takes the rest of the message. In a
 *   query string (`?password=` / `&password=`) an unquoted value ends at "&", which would already
 *   have split the parameter; anywhere else (libpq `key=value` text) it ends only at whitespace.
 * Not covered: a password with unquoted spaces, or colon/JSON forms (`password: …`,
 * `"password": "…"`); a message cut off inside a URL's userinfo (no "@" yet); an unencoded "&"
 * inside a query-string password; text glued to a closing quote. The full list, with reasons, is
 * F2's "Not covered" in docs/plans/16-deploy.md.
 * Kept on purpose: a role name in a server message (`password authentication failed for user
 * "neondb_owner"`). It is not a secret, and it names the role that failed.
 * @param {string} text
 */
export function redact(text) {
  return text
    .replace(/(:\/\/)\S*@/g, "$1[redacted]@")
    .replace(/([?&]user\s*=\s*)[^\s&]*/gi, "$1[redacted]")
    .replace(
      /([?&]?)(password\s*=\s*)('(?:[^'\\]|\\.|'')*'(?!')|"(?:[^"\\]|\\.)*"|['"][\s\S]*|\S*)/gi,
      (_, separator, key, value) => {
        const queryRest =
          separator && !/^['"]/.test(value) && value.includes("&")
            ? value.slice(value.indexOf("&"))
            : "";
        return `${separator}${key}[redacted]${queryRest}`;
      },
    );
}

/**
 * The migrate CLI: picks the target, logs it, runs the migrations, and prints a failure's message.
 * Returns the process exit code. `run`, `log` and `error` are injectable for tests.
 * @param {Record<string, string | undefined>} env
 * @param {{
 *   run?: (url: string, options: { log: (line: string) => void }) => Promise<void>,
 *   log?: (line: string) => void,
 *   error?: (line: string) => void,
 * }} [deps]
 * @returns {Promise<number>}
 */
export async function main(env, { run = migrate, log = console.log, error = console.error } = {}) {
  try {
    const { url, description } = migrationTarget(env);
    log(description);
    await run(url, { log });
    return 0;
  } catch (failure) {
    error(redact(failure.message));
    return 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(await main(process.env));
}
