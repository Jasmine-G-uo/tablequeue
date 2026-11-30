/**
 * The service day for an instant: the calendar date (YYYY-MM-DD) in the restaurant's time zone
 * (PRD §4.1). Callers compute it once per request and pass it into the domain (AD-6).
 */
export function serviceDayFor(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
