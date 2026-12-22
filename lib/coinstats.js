import { createHash } from 'node:crypto';
import { requireEnv } from './env.js';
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

export const EVM_CHAINS = ['ethereum', 'binancesmartchain', 'base-wallet', 'polygon-wallet', 'arbitrum-wallet'];
export const SOLANA_CHAIN = 'solana';

// Each chain read costs 40 credits, so a repeat read within a few minutes is reused.
const walletCache = new Map();
const WALLET_CACHE_MS = 5 * 60 * 1000;

export async function walletBalances(address, kind) {
  const cached = walletCache.get(address);
  if (cached && Date.now() - cached.at < WALLET_CACHE_MS) return cached;
  let rows;
  if (kind === 'evm') {
    // /wallet/balance rejects a comma-separated chain list; /many takes chain:address pairs.
    const wallets = EVM_CHAINS.map((chain) => `${chain}:${address}`).join(',');
    const groups = await request('GET', '/wallet/balance/many', { query: { wallets } });
    // Counts and chain names only: never the address.
    for (const g of groups) {
      const held = g.balances.filter((b) => Number(b.amount) > 0);
      const same = g.address === undefined ? 'absent' : String(g.address).toLowerCase() === address.toLowerCase();
      console.log(`[wallet] ${g.blockchain || g.connectionId}: same=${same} rows=${g.balances.length} held=${held.length} priced=${held.filter((b) => Number(b.price) > 0).length} worth1=${held.filter((b) => b.amount * b.price >= 1).length} ranked=${held.filter((b) => Number(b.rank) > 0).length}`);
    }
    // TEMPORARY, to explain rows on an empty address. Removed in the next commit.
    for (const g of groups) {
      if (g.balances.some((b) => b.amount * b.price >= 1)) continue;
      const list = g.balances.map((b) => [b.coinId, b.amount].join(':')).sort().join();
      const fingerprint = createHash('sha256').update(list).digest('hex').slice(0, 10);
      const sample = g.balances.slice(0, 8).map((b) => JSON.stringify([b.symbol, b.amount, b.price, b.rank, Math.round(b.volume || 0), Boolean(b.contractAddress)]));
      console.log('[wallet] probe', g.blockchain, 'rows', g.balances.length, 'list', fingerprint, 'amounts', new Set(g.balances.map((b) => b.amount)).size, 'sample', sample.join(' '));
    }
    rows = groups.flatMap((group) => group.balances.map((b) => ({ ...b, chain: group.connectionId })));
  } else {
    rows = await request('GET', '/wallet/balance', { query: { address, connectionId: SOLANA_CHAIN } });
  }
  if (walletCache.size > 200) walletCache.clear();
  const result = { at: Date.now(), rows };
  walletCache.set(address, result);
  return result;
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
