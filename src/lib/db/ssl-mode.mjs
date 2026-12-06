// Plain JavaScript so both scripts/migrate.mjs (run by node) and the app pool can import it.
// No secrets here and no I/O, so it does not import "server-only".

// pg-connection-string 2.x treats these as aliases for verify-full and warns about it; pg 9 will
// give them libpq's weaker meaning (require: encrypt, but do not verify the certificate).
// Keys and values are matched case-sensitively, as pg does: "SSLMODE=require" is ignored by pg
// (no TLS), so it must not become verify-full.
const ALIASED_SSL_MODE = /([?&])sslmode=(?:prefer|require|verify-ca)(?=&|$)/;

/**
 * Asks pg explicitly for the TLS checks it already applies: an aliased `sslmode` (Neon's URLs
 * say `sslmode=require`) becomes `sslmode=verify-full`, which verifies the certificate and the
 * host name. Neon recommends verify-full for node-postgres; it uses a public CA, so no extra SSL
 * options are needed. Only the query string is rewritten, so a password that happens to contain
 * "&sslmode=require&" is never touched; every other part of the URL is kept byte for byte. A URL
 * that opts into libpq semantics (`uselibpqcompat=…`) is left alone.
 * @param {string} url
 * @returns {string}
 */
export function withExplicitSslMode(url) {
  const start = url.indexOf("?");
  if (start === -1) return url;
  const query = url.slice(start);
  if (/[?&]uselibpqcompat=/.test(query)) return url;
  return url.slice(0, start) + query.replace(ALIASED_SSL_MODE, "$1sslmode=verify-full");
}
