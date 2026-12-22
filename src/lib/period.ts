// Quota periods are calendar months in UTC, written as "YYYY-MM".
// A provider's counter is tied to the period it was last reset in, so a new month
// (or a successful subscription renewal) starts from zero without deleting history.
export function currentPeriod(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
