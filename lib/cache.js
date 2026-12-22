// Researched rules are kept by destination, purpose and application month, so the next
// person with the same need gets the answer without a new search.
import { getStore, PREFIX } from './store.js';

const HOUR = 3600;
export const REFRESH_AFTER_MS = HOUR * 1000;

/** "shared" is for everyone; "person" adds the nationality and residence it was made for. */
export function ruleKeys(c) {
  const shared = `${PREFIX}rule:${c.destination}:${c.purpose}:${c.applicationDate.slice(0, 7)}`;
  // "earlier" is the key used before rules were shared. Those entries expire by themselves
  // within 24 hours of the release, so this line can be deleted afterwards.
  const earlier = c.nationality && `${PREFIX}cache:v1:${c.nationality}:${c.residence}:${c.destination}:${c.purpose}`;
  return { shared, person: `${shared}:${c.nationality}:${c.residence}`, earlier };
}

/**
 * 24 hours, or 72 when every figure has an "applies from" date more than 60 days old,
 * the official pages agree and nothing says a change is coming. Never longer.
 */
export function lifetime(rule, now = new Date()) {
  const oldEnough = new Date(now.getTime() - 60 * 864e5).toISOString().slice(0, 10);
  const figures = rule.components || [];
  const settled = figures.length > 0 && !rule.pending && figures.every((c) => !c.figures && c.effective && c.effective < oldEnough);
  return (settled ? 72 : 24) * HOUR;
}

/** The cached rule for this case, and the key it came from. Never throws. */
export async function readRule(keys) {
  const names = [keys.person, keys.shared, keys.earlier].filter(Boolean);
  try {
    const values = (await getStore()?.getMany(names)) || [];
    for (const [i, value] of values.entries()) {
      const rule = value ? JSON.parse(value) : null;
      if (rule) return { rule, key: names[i] };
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
  try {
    await getStore()?.set(key, JSON.stringify(rule), seconds);
    // A rule that changed scope must not leave the old answer behind.
    if (previousKey && previousKey !== key) await getStore()?.set(previousKey, 'null', seconds);
  } catch {
    console.error('[cache] write failed');
  }
}
