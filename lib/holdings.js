// Turns raw CoinStats balances into a clean list, ignoring spam and illiquid tokens.
export const MIN_VOLUME_USD = 100000;
export const MAX_RANK = 1500;
export const MIN_VALUE_USD = 1;

const SPAM_TEXT = /https?:|www\.|\.(com|io|org|net|xyz)\b|claim|airdrop|visit|reward/i;

export function cleanHoldings(rows) {
  const kept = new Map();
  let ignored = 0;
  for (const row of rows) {
    const amount = Number(row.amount);
    const price = Number(row.price);
    const value = amount * price;
    const liquid =
      Number(row.volume) >= MIN_VOLUME_USD && Number(row.rank) > 0 && Number(row.rank) <= MAX_RANK;
    if (!(amount > 0 && price > 0 && value >= MIN_VALUE_USD && liquid) || SPAM_TEXT.test(`${row.name} ${row.symbol}`)) {
      // Only something that claims to be worth counting is reported as ignored. Rows with no
      // price or next to no value include tokens that show a balance for every address.
      if (value >= MIN_VALUE_USD) ignored++;
      continue;
    }
    const chain = String(row.chain || row.connectionId || '').slice(0, 40);
    const key = `${row.coinId}|${chain}`;
    const existing = kept.get(key);
    if (existing) {
      existing.amount += amount;
      existing.usd += value;
    } else {
      kept.set(key, {
        symbol: String(row.symbol || '?').slice(0, 16),
        name: String(row.name || row.symbol || 'Unknown').slice(0, 60),
        chain,
        amount,
        usd: value,
      });
    }
  }
  const all = [...kept.values()].sort((a, b) => b.usd - a.usd);
  // Keep signed tokens small: list the 25 largest and group the rest.
  const assets = all.slice(0, 25).map((a) => ({ ...a, usd: round(a.usd) }));
  const rest = all.slice(25);
  if (rest.length) assets.push({ symbol: 'OTHER', name: `${rest.length} smaller assets`, chain: '', amount: 0, usd: round(rest.reduce((s, a) => s + a.usd, 0)) });
  return { assets, ignored, totalUsd: round(all.reduce((s, a) => s + a.usd, 0)) };
}

/** Exchange balances lack rank and volume, so join them with CoinStats coin data. */
export function joinCoinData(balances, coins) {
  const byId = new Map(coins.map((c) => [c.id, c]));
  return balances.map((b) => {
    const coin = byId.get(b.coinId) || {};
    return { coinId: b.coinId, amount: b.amount, price: b.price, name: coin.name || b.coinId, symbol: coin.symbol || b.coinId, rank: coin.rank, volume: coin.volume, chain: '' };
  });
}

const round = (n) => Math.round(n * 100) / 100;
