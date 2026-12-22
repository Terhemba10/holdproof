// Calls the real CoinStats, Tavily and Gemini services with public data, using .env.
// Prints what came back so response shapes can be checked. Never prints keys.
//   npm run check:live
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from '../lib/env.js';
import { request, currencyRates, walletBalances, supportedExchanges, coinsByIds, EVM_CHAINS, SOLANA_CHAIN } from '../lib/coinstats.js';
import { cleanHoldings } from '../lib/holdings.js';
import { findRule } from '../lib/rules.js';
import { verify, sign } from '../lib/tokens.js';

loadDotEnv(fileURLToPath(new URL('../.env', import.meta.url)));

// Well-known public addresses, used only to read balances.
const PUBLIC_EVM = '0xd8da6bf26964af9d7eed9e03e53415d37aa96045';
const PUBLIC_SOL = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
let failed = 0;

async function step(name, work) {
  try {
    console.log(`PASS ${name}: ${await work()}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

await step('REPORT_SECRET signs and verifies', () => {
  if (!verify('t', sign('t', { a: 1 }, 60)).ok) throw new Error('signature did not verify');
  return 'ok';
});
// CoinStats credits are limited, so wallet reads only run with --wallets (about 240 credits).
const credits = async () => (await request('GET', '/usage/credits')).remainingCredits;
if (!process.argv.includes('--rules-only')) {
  await step('CoinStats currency rates', async () => {
    const rates = await currencyRates();
    for (const code of ['USD', 'GBP', 'EUR', 'CAD', 'QAR', 'NGN', 'EGP']) if (!(rates[code] > 0)) throw new Error(`no rate for ${code}`);
    return `GBP per USD ${rates.GBP}`;
  });
  await step('CoinStats chain ids', async () => {
    const ids = (await request('GET', '/wallet/blockchains')).map((c) => c.connectionId);
    const missing = [...EVM_CHAINS, SOLANA_CHAIN].filter((id) => !ids.includes(id));
    if (missing.length) throw new Error(`missing ${missing}`);
    return `${ids.length} chains`;
  });
  await step('CoinStats exchange list and coin data', async () => {
    const list = await supportedExchanges();
    if (!list.some((e) => e.connectionId === 'binance' && e.connectionFields?.length)) throw new Error('binance not found in the expected shape');
    const coins = await coinsByIds(['bitcoin', 'ethereum']);
    if (coins.length !== 2 || !(coins[0].rank > 0 && coins[0].volume > 0)) throw new Error('unexpected coin data');
    return `${list.length} exchanges`;
  });
}
if (process.argv.includes('--wallets')) {
  for (const [kind, address] of [['evm', PUBLIC_EVM], ['solana', PUBLIC_SOL]]) {
    await step(`CoinStats ${kind} balances`, async () => {
      const { rows } = await walletBalances(address, kind);
      const clean = cleanHoldings(rows);
      if (!clean.assets.length) throw new Error(`${rows.length} rows, none kept`);
      return `${rows.length} rows, ${clean.assets.length} kept, ${clean.ignored} ignored, top ${clean.assets[0].symbol}`;
    });
  }
}
await step('CoinStats credits left', async () => String(await credits()));
for (const destination of ['GB', 'CA', 'DE']) {
  await step(`Tavily + Gemini student rule for ${destination}`, async () => {
    const rule = await findRule({ nationality: 'NG', residence: 'QA', destination, purpose: 'study', applicationDate: new Date(Date.now() + 240 * 864e5).toISOString().slice(0, 10) });
    const what = rule.found ? `${rule.currency} ${rule.amount}, held ${rule.holding.days} days, crypto ${rule.crypto.stance}` : `no supported amount (${rule.problems.join(' ') || 'none stated'})`;
    return `${what}; pages: ${rule.searched.map((s) => new URL(s.url).hostname).join(', ') || 'none'}`;
  });
}

console.log(failed ? `\n${failed} check(s) failed.` : '\nAll live checks passed.');
process.exitCode = failed ? 1 : 0;
