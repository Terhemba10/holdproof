// How long a stored answer may be used. The server and the browser's saved copy share this.
const HOUR = 3600e3;
export const STORED_MS = 24 * HOUR;
export const RECHECK_MS = 6 * HOUR;
export const RECHECK_RETRY_MS = HOUR;

/** 24 hours after the search, and never past 31 December (UTC) into the new year. */
export function expiryOf(rule) {
  const checked = Date.parse(rule.checkedAt);
  if (Number.isNaN(checked)) return 0;
  return Math.min(checked + STORED_MS, Date.UTC(new Date(checked).getUTCFullYear() + 1, 0, 1));
}

export const isExpired = (rule, now = Date.now()) => now >= expiryOf(rule);

/** Older than 6 hours since its quotes were last seen, and no failed attempt in the past hour. */
export const needsRecheck = (rule, now = Date.now()) =>
  now - Date.parse(rule.verifiedAt || rule.checkedAt) > RECHECK_MS && !(now - Date.parse(rule.recheckFailedAt || 0) < RECHECK_RETRY_MS);
