const VAR = "RESTAURANT_TIME_ZONE";

/**
 * The restaurant's IANA time zone, from `RESTAURANT_TIME_ZONE` (PRD §4.1, AD-6). Read on every
 * call, so a missing or bad setting stops the request instead of silently using the server's zone.
 */
export function restaurantTimeZone(): string {
  const value = process.env[VAR];
  if (!value) throw new Error(`${VAR} is not set`);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
  } catch {
    throw new Error(`${VAR} is not a valid time zone: ${value}`);
  }
  return value;
}
