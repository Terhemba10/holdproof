// Daily limits on rule searches that use the AI, to stay inside its free allowance.
import { getStore, PREFIX } from './store.js';
import { fingerprint, network, salt, cookieId } from './visitor.js';
import { UserError, clientIp } from './http.js';

export const VISITOR_LIMIT = 3;
const DEFAULT_CAP = 12;
const KEEP_SECONDS = 26 * 3600;

export const UNAVAILABLE = 'The check is temporarily unavailable, please try again later.';

export function dailyCap() {
  const value = process.env.DAILY_AI_CAP;
  const cap = Number(value);
  return value && Number.isInteger(cap) && cap >= 0 ? cap : DEFAULT_CAP;
}

export const nextReset = (now) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

const visitorMessage = (used) => `You have used ${used} of ${VISITOR_LIMIT} free checks today. They reset at 00:00 UTC.`;
export const SITE_MESSAGE = 'The free AI allowance for today is used up. It resets at 00:00 UTC.';

const limited = (message, now) => Object.assign(new UserError(message, 429), { extra: { resetsAt: nextReset(now) } });

/** The three counters that apply to this request today. */
export function visitorKeys(req, res, now = new Date()) {
  if (!salt()) throw new UserError(UNAVAILABLE, 503);
  const day = now.toISOString().slice(0, 10);
  return {
    now,
    ip: `${PREFIX}limit:ip:${fingerprint(`ip:${network(clientIp(req))}`)}:${day}`,
    cookie: `${PREFIX}limit:cookie:${cookieId(req, res)}:${day}`,
    site: `${PREFIX}limit:site:${day}`,
  };
}

function judge(ip, cookie, site, now) {
  const used = Math.max(ip, cookie);
  if (used > VISITOR_LIMIT) throw limited(visitorMessage(VISITOR_LIMIT), now);
  if (site > dailyCap()) throw limited(SITE_MESSAGE, now);
}

async function withStore(work) {
  const store = getStore();
  if (!store) throw new UserError(UNAVAILABLE, 503);
  try {
    return await work(store);
  } catch (error) {
    if (error instanceof UserError) throw error;
    // Without the counters we cannot protect the allowance, so do not call the AI.
    console.error('[quota] storage unavailable');
    throw new UserError(UNAVAILABLE, 503);
  }
}

const list = (keys) => [keys.ip, keys.cookie, keys.site];

/** Look before searching, so a blocked visitor costs no search credits either. */
export function ensureAllowed(keys) {
  return withStore(async (store) => {
    const [ip, cookie, site] = (await store.getMany(list(keys))).map((v) => Number(v || 0));
    judge(ip + 1, cookie + 1, site + 1, keys.now);
  });
}

/** Count one search, just before the AI is called. Nothing is counted if it is refused. */
export function reserve(keys) {
  return withStore(async (store) => {
    const [ip, cookie, site] = await store.addMany(list(keys), 1, KEEP_SECONDS);
    try {
      judge(ip, cookie, site, keys.now);
    } catch (error) {
      await store.addMany(list(keys), -1, KEEP_SECONDS);
      throw error;
    }
  });
}

/** Give the count back when the AI call failed. */
export async function refund(keys) {
  try {
    await getStore()?.addMany(list(keys), -1, KEEP_SECONDS);
  } catch {
    console.error('[quota] refund failed');
  }
}
