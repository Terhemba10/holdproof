// Turns raw CoinStats balances into what is counted and what is not. Nothing is dropped:
// every token with a balance is in one list or the other.

/** A holding worth more than this share of a day's trading is not counted: it could not be sold. */
export const MAX_SHARE_OF_VOLUME = 0.1;
/** Below this 24-hour volume a counted token is labelled as thinly traded. */
export const THIN_VOLUME_USD = 100000;
/** A guard on the size of a signed reading. Anything past it is still reported as a number. */
export const MAX_NOT_COUNTED = 1000;

// Counted whenever they have a price. Matched on CoinStats' own id, which a copycat cannot take.
export const WELL_KNOWN = new Set([
  'bitcoin', 'ethereum', 'solana', 'binance-coin', 'tron', 'avalanche-2', 'matic-network', 'polygon-ecosystem-token', 'arbitrum', 'optimism', 'wrapped-bitcoin', 'weth', 'wrapped-solana',
  'tether', 'usd-coin', 'dai', 'first-digital-usd', 'paypal-usd', 'ethena-usde', 'bridged-usdc',
  'binance-bridged-usdt-bnb-smart-chain', 'binance-bridged-usdc-bnb-smart-chain',
]);

const SCAM_TEXT = /https?:|www\.|\.(com|io|org|net|xyz)\b|claim/i;

export const REASONS = { scam: 'Looks like a scam', price: 'No market price', volume: 'Too little trading' };

export function cleanHoldings(rows) {
  // One line per token and chain.
  const lines = new Map();
  for (const row of rows) {
    const amount = Number(row.amount);
    if (!(amount > 0)) continue;
    const coin = String(row.coinId || `${row.symbol}|${row.name}`);
    const chain = String(row.chain || row.connectionId || '').slice(0, 40);
    const price = Number(row.price) > 0 ? Number(row.price) : 0;
    const line = lines.get(`${coin}|${chain}`);
    if (line) {
      line.amount += amount;
      line.value += amount * price;
    } else {
      lines.set(`${coin}|${chain}`, {
        coin,
        chain,
        symbol: String(row.symbol || '?').slice(0, 16),
        name: String(row.name || row.symbol || 'Unknown').slice(0, 60),
        amount,
        value: amount * price,
        volume: Number(row.volume) > 0 ? Number(row.volume) : 0,
      });
    }
  }
  // The same token on several chains shares one market, so its value is judged together.
  const held = new Map();
  for (const { coin, value } of lines.values()) held.set(coin, (held.get(coin) || 0) + value);

  const reasonFor = (line) => {
    const known = WELL_KNOWN.has(line.coin);
    if (!known && SCAM_TEXT.test(`${line.name} ${line.symbol}`)) return REASONS.scam;
    if (!(line.value > 0)) return REASONS.price;
    if (!known && !(held.get(line.coin) <= line.volume * MAX_SHARE_OF_VOLUME)) return REASONS.volume;
    return null;
  };

  const assets = [];
  const notCounted = [];
  let total = 0;
  for (const line of lines.values()) {
    const { symbol, name, chain, amount, value, volume } = line;
    const reason = reasonFor(line);
    if (reason) {
      // No value is given: a figure we do not believe should not be read off a report.
      notCounted.push({ symbol, name, chain, amount, reason });
      continue;
    }
    total += value;
    const thin = volume > 0 && volume < THIN_VOLUME_USD;
    assets.push({ symbol, name, chain, amount, usd: Number(value.toPrecision(12)), ...(thin ? { thin: true } : {}) });
  }
  assets.sort((a, b) => b.usd - a.usd);
  // Tokens that have a price first: those are the ones a person looks for.
  const order = [REASONS.volume, REASONS.price, REASONS.scam];
  notCounted.sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason) || a.symbol.localeCompare(b.symbol));
  return {
    assets,
    notCounted: notCounted.slice(0, MAX_NOT_COUNTED),
    unlisted: Math.max(0, notCounted.length - MAX_NOT_COUNTED),
    totalUsd: Math.round(total * 100) / 100,
  };
}

/** Exchange balances lack volume, so join them with CoinStats coin data. */
export function joinCoinData(balances, coins) {
  const byId = new Map(coins.map((c) => [c.id, c]));
  return balances.map((b) => {
    const coin = byId.get(b.coinId) || {};
    return { coinId: b.coinId, amount: b.amount, price: b.price, name: coin.name || b.coinId, symbol: coin.symbol || b.coinId, rank: coin.rank, volume: coin.volume, chain: '' };
  });
}
