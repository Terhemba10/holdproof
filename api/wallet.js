// Balances are read only for an address whose owner has signed our message. They are read from
// fixed services: nothing the wallet or visitor sends chooses where they come from.
import { endpoint, UserError } from '../lib/http.js';
import { sign, verify } from '../lib/tokens.js';
import { verifySignature } from '../lib/signatures.js';
import { walletBalances, currencyRates } from '../lib/coinstats.js';
import { cleanHoldings } from '../lib/holdings.js';
import { shortAddress } from '../lib/report.js';
import { qorRows, qorFromEvm, QORE_EVM_ID } from '../lib/qorechain.js';
import { POPULAR, EVM, byChainNumber } from '../public/js/chains.js';

function signed(source) {
  return { source, token: sign('balance', source, 3600) };
}

// One entry per address, so the same account is never counted twice however it was proved.
function reading(kind, who, { rows, at, checked, failed = [], removed = 0 }, extra = {}) {
  return signed({ type: 'wallet', kind, label: shortAddress(who), id: `wallet:${who}`, checkedAt: new Date(at).toISOString(), checked, failed, removed, ...extra, ...cleanHoldings(rows) });
}

const qorOnly = async (who) => ({ rows: await qorRows(who), at: Date.now(), checked: ['QoreChain'] });

/** "Check another network": the earlier signed reading is the proof, so nothing is signed again. */
async function another(body) {
  const earlier = verify('balance', body.token);
  if (!earlier.ok || earlier.data.kind !== 'evm') throw new UserError('That reading is out of date. Remove the wallet and connect it again.', 401);
  const net = EVM.find((n) => n.id === body.network);
  if (!net) throw new UserError('Choose a network from the list.');
  const { iat, exp, ...old } = earlier.data;
  if (old.checked.includes(net.name)) throw new UserError(`${net.name} has already been read.`);
  if (old.checked.length >= 20) throw new UserError('That is as many networks as one reading can hold.');
  const address = old.id.slice('wallet:'.length);
  const [read, rates] = await Promise.all([walletBalances(address, 'evm', [net.id]), currencyRates()]);
  const added = cleanHoldings(read.rows);
  const assets = [...old.assets, ...added.assets].sort((a, b) => b.usd - a.usd);
  return {
    rates,
    readings: [signed({
      ...old,
      assets,
      notCounted: [...old.notCounted, ...added.notCounted],
      unlisted: old.unlisted + added.unlisted,
      removed: old.removed + read.removed,
      totalUsd: Math.round(assets.reduce((sum, a) => sum + a.usd, 0) * 100) / 100,
      checked: [...old.checked, net.name],
      failed: old.failed.filter((name) => name !== net.name),
    })],
  };
}

export default endpoint({
  name: 'wallet',
  limit: { max: 10, windowMs: 600000, globalMax: 60 },
  // A reading with every token in it comes back when another network is added.
  maxBody: 2 * 1024 * 1024,
  async handler(body) {
    if (body.network !== undefined) return another(body);
    const challenge = verify('challenge', body.challenge);
    if (!challenge.ok) {
      throw new UserError(challenge.reason === 'expired' ? 'The message expired after 10 minutes. Start again.' : 'Start again: the signing request was not recognised.', 401);
    }
    const { kind, address, message } = challenge.data;
    if (!verifySignature({ kind, address, message, signature: body.signature })) {
      throw new UserError('The signature does not match this wallet address.', 401);
    }
    const rates = await currencyRates();
    if (kind === 'qorechain') return { rates, readings: [reading(kind, address, await qorOnly(address))] };
    if (kind !== 'evm') return { rates, readings: [reading(kind, address, await walletBalances(address, kind))] };

    // The popular networks, and the one the wallet says it is on. The number only picks from our list.
    const current = Number(body.chainId) || null;
    const own = byChainNumber(current);
    const ids = [...POPULAR.map((n) => n.id), ...(own && !POPULAR.includes(own) ? [own.id] : [])];
    const read = await walletBalances(address, kind, ids);
    const unsupported = current && !own && current !== QORE_EVM_ID && Number.isSafeInteger(current) ? current : null;

    // The signature proved the 0x address, so the qor1 address with the same bytes is proved too.
    const qor = qorFromEvm(address);
    let found = null;
    try {
      found = await qorOnly(qor);
      read.checked.push('QoreChain');
    } catch {
      // Said plainly on the page: a failure is never shown as nothing held.
      read.failed.push('QoreChain');
    }
    const readings = [reading(kind, address, read, unsupported ? { unsupported } : {})];
    if (found?.rows.length) readings.push(reading('qorechain', qor, found));
    return { rates, readings };
  },
});
