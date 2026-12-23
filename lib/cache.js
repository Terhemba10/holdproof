// Researched rules are kept by destination, purpose and application month, so the next
// person with the same need gets the answer without a new search.
import { getStore, PREFIX } from './store.js';
import { expiryOf, isExpired } from '../public/js/expiry.js';

export const REFRESH_AFTER_MS = 3600 * 1000;

/** "shared" is for everyone; "person" adds the nationality and residence it was made for. */
export function ruleKeys(c) {
  // Raise the version when the way a rule is chosen changes, so older answers are no
  // longer served. They expire by themselves.
  const shared = `${PREFIX}rule:v5:${c.destination}:${c.purpose}:${c.applicationDate.slice(0, 7)}`;
  return { shared, person: `${shared}:${c.nationality}:${c.residence}` };
}

/** Seconds this answer may still be stored: what is left of 24 hours, and never past New Year. */
export const lifetime = (rule, now = new Date()) => Math.floor((expiryOf(rule) - now.getTime()) / 1000);

/** The cached rule for this case, and the key it came from. Never throws. */
export async function readRule(keys) {
  const names = [keys.person, keys.shared];
  try {
    const values = (await getStore()?.getMany(names)) || [];
    for (const [i, value] of values.entries()) {
      const rule = value ? JSON.parse(value) : null;
      if (rule && !isExpired(rule)) return { rule, key: names[i] };
    }
  } catch {
    // An unreadable cache is the same as an empty one.
  }
  return { rule: null, key: null };
}

/** Store a found rule under the key its scope allows. */
export async function writeRule(keys, rule, previousKey = null) {
  const key = rule.scope === 'shared' ? keys.shared : keys.person;
  const seconds = lifetime(rule);
  if (seconds <= 0) return;
  try {
    await getStore()?.set(key, JSON.stringify(rule), seconds);
    // A rule that changed scope must not leave the old answer behind.
    if (previousKey && previousKey !== key) await getStore()?.set(previousKey, 'null', seconds);
  } catch {
    console.error('[cache] write failed');
  }
}

/** Remove an answer that turned out to be out of date. */
export async function dropRule(key) {
  try {
    await getStore()?.set(key, 'null', 60);
  } catch {
    console.error('[cache] write failed');
  }
}
