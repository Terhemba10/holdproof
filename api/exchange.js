import { endpoint, UserError } from '../lib/http.js';
import { sign } from '../lib/tokens.js';
import { spendCredits, CREDITS_PER_NETWORK } from '../lib/credits.js';
import { requireString } from '../lib/validate.js';
import { supportedExchanges, exchangeBalances, coinsByIds, currencyRates } from '../lib/coinstats.js';
import { cleanHoldings, joinCoinData } from '../lib/holdings.js';

let cache = { at: 0, list: null };

export async function exchangeList() {
  if (cache.list && Date.now() - cache.at < 36e5) return cache.list;
  // A wallet's private key can move money, so an exchange that asks for one is left out.
  const all = await supportedExchanges();
  cache = { at: Date.now(), list: all.filter((e) => !(e.connectionFields || []).some((f) => /privatekey|password/i.test(f.key))) };
  return cache.list;
}

// The list and the connection share one address: Vercel's free plan allows only 12 functions.
const list = endpoint({
  method: 'GET',
  name: 'exchanges',
  limit: { max: 30, windowMs: 600000 },
  async handler() {
    const all = await exchangeList();
    return {
      exchanges: all
        .map((e) => ({ id: e.connectionId, name: e.name, fields: (e.connectionFields || []).map((f) => ({ key: f.key, name: f.name })) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    };
  },
});

const connect = endpoint({
  name: 'exchange',
  limit: { max: 6, windowMs: 600000, globalMax: 30 },
  async handler(body) {
    if (body.consent !== true) throw new UserError('Tick the consent box before connecting an exchange.');
    const connectionId = requireString(body.connectionId, 'Exchange', 60);
    const exchange = (await exchangeList()).find((e) => e.connectionId === connectionId);
    if (!exchange) throw new UserError('Choose an exchange from the list.');
    const fields = {};
    for (const { key, name } of exchange.connectionFields || []) {
      fields[key] = requireString(body.fields?.[key], name, 2000);
    }
    // Counted against the same daily allowance as a wallet network.
    await spendCredits(CREDITS_PER_NETWORK);
    const balances = await exchangeBalances(connectionId, fields);
    const ids = [...new Set(balances.map((b) => b.coinId))];
    const [coins, rates] = await Promise.all([ids.length ? coinsByIds(ids) : [], currencyRates()]);
    const source = {
      type: 'exchange',
      kind: connectionId,
      label: String(exchange.name).slice(0, 40),
      id: `exchange:${connectionId}`,
      checkedAt: new Date().toISOString(),
      ...cleanHoldings(joinCoinData(balances, coins)),
    };
    return { source, rates, token: sign('balance', source, 3600) };
  },
});

export default (req, res) => (req.method === 'GET' ? list : connect)(req, res);
