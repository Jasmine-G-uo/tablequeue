// Plain JavaScript so both scripts/migrate.mjs (run by node) and the app pool can import it.
// No secrets here and no I/O, so it does not import "server-only".

// pg-connection-string 2.x treats these as aliases for verify-full and warns about it; pg 9 will
// give them libpq's weaker meaning (require: encrypt, but do not verify the certificate).
const ALIASED_SSL_MODE = /([?&])sslmode=(?:prefer|require|verify-ca)(?=&|$)/i;

/**
 * Asks pg explicitly for the TLS checks it already applies: an aliased `sslmode` (Neon's URLs
 * say `sslmode=require`) becomes `sslmode=verify-full`, which verifies the certificate and the
 * host name. Neon recommends verify-full for node-postgres; it uses a public CA, so no extra SSL
 * options are needed. Every other part of the URL is kept byte for byte. A URL that opts into
 * libpq semantics (`uselibpqcompat=true`) is left alone.
 * @param {string} url
 * @returns {string}
 */
export function withExplicitSslMode(url) {
  if (/[?&]uselibpqcompat=/i.test(url)) return url;
  return url.replace(ALIASED_SSL_MODE, "$1sslmode=verify-full");
}
