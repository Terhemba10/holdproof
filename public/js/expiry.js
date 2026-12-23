// How long a stored answer may be used. The server and the browser's saved copy share this.
const HOUR = 3600e3;
export const STORED_MS = 24 * HOUR;
export const RECHECK_MS = 6 * HOUR;
export const RECHECK_RETRY_MS = HOUR;
// A saved, verified rule: 3 weeks from the last time its quotes were seen.
export const SAVED_MS = 21 * 24 * HOUR;

/** 24 hours after the search, and never past 31 December (UTC) into the new year. */
export function expiryOf(rule) {
  const checked = Date.parse(rule.checkedAt);
  if (Number.isNaN(checked)) return 0;
  if (rule.saved) return checked + SAVED_MS;
  return Math.min(checked + STORED_MS, Date.UTC(new Date(checked).getUTCFullYear() + 1, 0, 1));
}

export const isExpired = (rule, now = Date.now()) => now >= expiryOf(rule);

/** Older than 6 hours since its quotes were last seen, and no failed attempt in the past hour. */
export const needsRecheck = (rule, now = Date.now()) =>
  !rule.saved && now - Date.parse(rule.verifiedAt || rule.checkedAt) > RECHECK_MS && !(now - Date.parse(rule.recheckFailedAt || 0) < RECHECK_RETRY_MS);
