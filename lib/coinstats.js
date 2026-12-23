import { randomBytes } from 'node:crypto';
import { requireEnv } from './env.js';
import { getStore, PREFIX } from './store.js';
import { spendCredits, CREDITS_PER_NETWORK } from './credits.js';
import { WELL_KNOWN } from './holdings.js';
import { POPULAR, SINGLE, network } from '../public/js/chains.js';
import { UserError } from './http.js';

// https://coinstats.app/api-docs
const base = () => process.env.COINSTATS_BASE_URL || 'https://api.coinstats.app/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function request(method, path, { query, body } = {}) {
  const key = requireEnv('COINSTATS_API_KEY');
  const url = new URL(base() + path);
  for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: { 'X-API-KEY': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new UserError('CoinStats did not answer in time. Please try again.', 502);
    }
    // The free plan allows two requests a second.
    if (response.status === 429 && attempt < 2) {
      await sleep(700 * (attempt + 1));
      continue;
    }
    if (response.ok) return response.json();
    // Only the status is logged: error text could echo what was sent.
    console.error(`[coinstats] ${method} ${path} HTTP ${response.status}`);
    const error = new UserError(
      response.status === 429
        ? 'The balance service has reached its usage limit. Please try again later.'
        : 'CoinStats could not return that data. Check the details and try again.',
      502,
    );
    error.upstream = response.status;
    throw error;
  }
}

async function waitFor(check, tries = 8, delay = 2000) {
  for (let i = 0; i < tries; i++) {
    const { status } = await check();
    if (status === 'synced') return;
    if (status === 'error') throw new UserError('CoinStats could not sync this account. Check the details and try again.', 502);
    await sleep(delay);
  }
  throw new UserError('The account is still syncing. Please try again in a minute.', 503);
}

// Each network read costs 40 credits, so a repeat within a quarter of an hour is reused.
const walletCache = new Map();
const WALLET_CACHE_MS = 15 * 60 * 1000;
const key = (net, address) => `${net}:${address}`;
const fresh = (net, address) => {
  const hit = walletCache.get(key(net, address));
  return hit && Date.now() - hit.at < WALLET_CACHE_MS ? hit : null;
};
export const resetWalletCache = () => walletCache.clear();

async function readNetwork(net, address, isEvm) {
  if (!isEvm) return request('GET', '/wallet/balance', { query: { address, connectionId: net } });
  // /many says whose balances each group holds. Anyone else's are not this wallet's.
  const groups = await request('GET', '/wallet/balance/many', { query: { wallets: `${net}:${address}` } });
  return groups
    .filter((g) => (g.address === undefined || String(g.address).toLowerCase() === address.toLowerCase()) && (g.connectionId === undefined || g.connectionId === net))
    .flatMap((g) => g.balances);
}

// Some tokens report a balance for every address. They are found by reading an address nobody
// owns, on the networks where that was seen, and are removed from real readings.
const PHANTOM_NETWORKS = ['binancesmartchain', 'base-wallet'];
const PHANTOM_SECONDS = 24 * 3600;

async function phantomCoins(net) {
  const store = getStore();
  const storeKey = `${PREFIX}phantom:${net}`;
  try {
    const [saved] = (await store?.getMany([storeKey])) || [];
    if (saved) return new Set(JSON.parse(saved));
    await spendCredits(CREDITS_PER_NETWORK);
    const rows = await readNetwork(net, `0x${randomBytes(20).toString('hex')}`, true);
    const ids = [...new Set(rows.map((r) => r.coinId))];
    await store?.set(storeKey, JSON.stringify(ids), PHANTOM_SECONDS);
    return new Set(ids);
  } catch {
    // The token filter still applies without this list.
    console.error('[coinstats] empty-address check not available');
    return new Set();
  }
}

/**
 * What an address holds on the given networks. `checked` and `failed` hold network names: a
 * network that could not be read is reported, never treated as empty.
 */
export async function walletBalances(address, kind, ids) {
  const isEvm = kind === 'evm';
  const nets = (ids || (isEvm ? POPULAR.map((n) => n.id) : [SINGLE[kind].id])).map(network);
  await spendCredits(nets.filter((n) => !fresh(n.id, address)).length * CREDITS_PER_NETWORK);
  const rows = [];
  const checked = [];
  const failed = [];
  let removed = 0;
  let at = Date.now();
  let problem;
  // Two at a time: the free plan allows about two requests a second.
  for (let i = 0; i < nets.length; i += 2) {
    await Promise.all(nets.slice(i, i + 2).map(async (n) => {
      try {
        let hit = fresh(n.id, address);
        if (!hit) {
          hit = { at: Date.now(), rows: await readNetwork(n.id, address, isEvm) };
          if (walletCache.size > 500) walletCache.clear();
          walletCache.set(key(n.id, address), hit);
        }
        const phantom = PHANTOM_NETWORKS.includes(n.id) && hit.rows.length ? await phantomCoins(n.id) : null;
        for (const row of hit.rows) {
          if (phantom?.has(row.coinId) && !WELL_KNOWN.has(row.coinId)) removed++;
          else rows.push({ ...row, chain: n.name });
        }
        at = Math.min(at, hit.at);
        checked.push(n.name);
      } catch (error) {
        problem = error;
        failed.push(n.name);
      }
    }));
  }
  if (!checked.length) throw problem;
  const order = nets.map((n) => n.name);
  const inOrder = (list) => list.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { rows, at, checked: inOrder(checked), failed: inOrder(failed), removed };
}

export async function supportedExchanges() {
  return request('GET', '/exchange/support');
}

/** Keys are passed straight to CoinStats and never stored or logged. */
export async function exchangeBalances(connectionId, connectionFields) {
  const read = () => request('POST', '/exchange/balance', { body: { connectionId, connectionFields } });
  let data = await read();
  const portfolio = data.portfolio;
  if (portfolio?.id && portfolio.status !== 'synced') {
    const query = { portfolioId: portfolio.id };
    await request('PATCH', '/exchange/sync', { query });
    await waitFor(() => request('GET', '/exchange/status', { query }));
    data = await read();
  }
  return data.balances || [];
}

export async function coinsByIds(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const data = await request('GET', '/coins', { query: { coinIds: ids.slice(i, i + 100).join(','), limit: 100 } });
    out.push(...(data.result || data.coins || []));
  }
  return out;
}

let rateCache = { at: 0, rates: null };

// Currencies CoinStats does not list that are officially pegged to the US dollar.
export const PEGGED = { QAR: 3.64, OMR: 0.3845, JOD: 0.709 };

/** CoinStats names the Egyptian pound EPG and the CFA franc CFA. */
export function withMissingRates(rates) {
  return { ...PEGGED, ...rates, EGP: rates.EGP ?? rates.EPG, XOF: rates.XOF ?? rates.CFA, XAF: rates.XAF ?? rates.CFA };
}

/** Units of each currency per 1 USD. */
export async function currencyRates() {
  if (rateCache.rates && Date.now() - rateCache.at < 36e5) return rateCache.rates;
  const data = await request('GET', '/currencies');
  rateCache = { at: Date.now(), rates: withMissingRates(data.result) };
  return rateCache.rates;
}
