// Daily limits on rule searches that use the AI, to stay inside its free allowance.
import { getStore, PREFIX } from './store.js';
import { fingerprint, network, salt, cookieId } from './visitor.js';
import { UserError, clientIp } from './http.js';

const DEFAULT_VISITOR_LIMIT = 5;
// Higher, because a Wi-Fi, hotspot or mobile carrier puts many people behind one address.
const DEFAULT_NETWORK_LIMIT = 10;
const DEFAULT_CAP = 12;
export const WARM_BUDGET = 6;
const KEEP_SECONDS = 26 * 3600;

export const UNAVAILABLE = 'The check is temporarily unavailable, please try again later.';

function setting(value, fallback) {
  const number = Number(value);
  return value && Number.isInteger(number) && number >= 0 ? number : fallback;
}

export const dailyCap = () => setting(process.env.DAILY_AI_CAP, DEFAULT_CAP);
export const visitorLimit = () => setting(process.env.VISITOR_DAILY_LIMIT, DEFAULT_VISITOR_LIMIT);
export const networkLimit = () => setting(process.env.NETWORK_DAILY_LIMIT, DEFAULT_NETWORK_LIMIT);

export const nextReset = (now) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

const visitorMessage = () => `You have used ${visitorLimit()} of ${visitorLimit()} free checks today. They reset at 00:00 UTC.`;
const networkMessage = () =>
  `Your network has used all ${networkLimit()} of its free checks today. People on the same Wi-Fi, hotspot or mobile carrier share them. They reset at 00:00 UTC.`;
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
  if (cookie > visitorLimit()) throw limited(visitorMessage(), now);
  if (ip > networkLimit()) throw limited(networkMessage(), now);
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

/** A check that ended with no amount: the visitor gets it back, the site total does not. */
export async function refundVisitor(keys) {
  try {
    await getStore()?.addMany([keys.ip, keys.cookie], -1, KEEP_SECONDS);
  } catch {
    console.error('[quota] refund failed');
  }
}

const warmKeys = (now) => {
  const day = now.toISOString().slice(0, 10);
  return [`${PREFIX}limit:warm:${day}`, `${PREFIX}limit:site:${day}`];
};

/** The warm-up has its own budget and shares the site cap. Visitors' counts are not touched. */
export function reserveWarm(now = new Date()) {
  return withStore(async (store) => {
    const [warm, site] = await store.addMany(warmKeys(now), 1, KEEP_SECONDS);
    if (warm <= WARM_BUDGET && site <= dailyCap()) return;
    await store.addMany(warmKeys(now), -1, KEEP_SECONDS);
    throw new UserError(warm > WARM_BUDGET ? 'The warm-up budget for today is used up.' : SITE_MESSAGE, 429);
  });
}

export async function refundWarm(now = new Date()) {
  try {
    await getStore()?.addMany(warmKeys(now), -1, KEEP_SECONDS);
  } catch {
    console.error('[quota] refund failed');
  }
}

const siteKey = (now) => `${PREFIX}limit:site:${now.toISOString().slice(0, 10)}`;

/** A search started because a stored quote vanished. The visitor did not ask for it. */
export function reserveSite(now = new Date()) {
  return withStore(async (store) => {
    const [site] = await store.addMany([siteKey(now)], 1, KEEP_SECONDS);
    if (site <= dailyCap()) return;
    await store.addMany([siteKey(now)], -1, KEEP_SECONDS);
    throw new UserError(SITE_MESSAGE, 429);
  });
}

export async function refundSite(now = new Date()) {
  try {
    await getStore()?.addMany([siteKey(now)], -1, KEEP_SECONDS);
  } catch {
    console.error('[quota] refund failed');
  }
}

// Looking at a pasted address costs balance-service credits, so it has its own daily limits.
const PREVIEW_VISITOR = 5;
const PREVIEW_NETWORK = 10;
const PREVIEW_CAP = 30;
const previewKeys = (keys) => list(keys).map((key) => key.replace(`${PREFIX}limit:`, `${PREFIX}preview:`));

export async function reservePreview(req, res, now = new Date()) {
  const keys = previewKeys(visitorKeys(req, res, now));
  return withStore(async (store) => {
    const [ip, cookie, site] = await store.addMany(keys, 1, KEEP_SECONDS);
    const cap = setting(process.env.PREVIEW_DAILY_CAP, PREVIEW_CAP);
    if (ip <= PREVIEW_NETWORK && cookie <= PREVIEW_VISITOR && site <= cap) return keys;
    await store.addMany(keys, -1, KEEP_SECONDS);
    const who = cookie > PREVIEW_VISITOR ? 'You have' : ip > PREVIEW_NETWORK ? 'Your network has' : 'This site has';
    throw limited(`${who} used all of today's address previews. They reset at 00:00 UTC. You can still connect a wallet.`, now);
  });
}

export async function refundPreview(keys) {
  try {
    await getStore()?.addMany(keys, -1, KEEP_SECONDS);
  } catch {
    console.error('[quota] refund failed');
  }
}


// A new cost estimate spends search credits and one AI call, so it has its own daily limits.
const ESTIMATE_VISITOR = 6;
const ESTIMATE_NETWORK = 12;
const ESTIMATE_CAP = 8;

export async function reserveEstimate(req, res, now = new Date()) {
  const keys = list(visitorKeys(req, res, now)).map((key) => key.replace(`${PREFIX}limit:`, `${PREFIX}estimate:limit:`));
  return withStore(async (store) => {
    const [ip, cookie, site] = await store.addMany(keys, 1, KEEP_SECONDS);
    const cap = setting(process.env.ESTIMATE_DAILY_CAP, ESTIMATE_CAP);
    // The other two are raised only by the local server, for testing.
    const visitor = setting(process.env.ESTIMATE_VISITOR_LIMIT, ESTIMATE_VISITOR);
    const network = setting(process.env.ESTIMATE_NETWORK_LIMIT, ESTIMATE_NETWORK);
    if (ip <= network && cookie <= visitor && site <= cap) return keys;
    await store.addMany(keys, -1, KEEP_SECONDS);
    const who = cookie > visitor ? 'You have' : ip > network ? 'Your network has' : 'This site has';
    throw limited(`${who} used all of today's new estimates. They reset at 00:00 UTC.`, now);
  });
}

export async function refundEstimate(keys) {
  try {
    await getStore()?.addMany(keys, -1, KEEP_SECONDS);
  } catch {
    console.error('[quota] refund failed');
  }
}
