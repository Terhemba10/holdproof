import { endpoint, UserError } from '../lib/http.js';
import { sign, verify } from '../lib/tokens.js';
import { verifySignature } from '../lib/signatures.js';
import { walletBalances, currencyRates } from '../lib/coinstats.js';
import { cleanHoldings } from '../lib/holdings.js';
import { shortAddress } from '../lib/report.js';
import { qorRows, qorFromEvm } from '../lib/qorechain.js';

export default endpoint({
  name: 'wallet',
  limit: { max: 10, windowMs: 600000, globalMax: 60 },
  async handler(body) {
    const challenge = verify('challenge', body.challenge);
    if (!challenge.ok) {
      throw new UserError(challenge.reason === 'expired' ? 'The message expired after 10 minutes. Start again.' : 'Start again: the signing request was not recognised.', 401);
    }
    const { kind, address, message } = challenge.data;
    if (!verifySignature({ kind, address, message, signature: body.signature })) {
      throw new UserError('The signature does not match this wallet address.', 401);
    }
    const rates = await currencyRates();
    // One entry per address, so the same account is never counted twice however it was proved.
    const reading = (type, who, rows, at, checked, failed = []) => {
      const source = { type: 'wallet', kind: type, label: shortAddress(who), id: `wallet:${who}`, checkedAt: new Date(at).toISOString(), checked, failed, ...cleanHoldings(rows) };
      return { source, token: sign('balance', source, 3600) };
    };
    if (kind === 'qorechain') {
      return { rates, readings: [reading('qorechain', address, await qorRows(address), Date.now(), ['QoreChain'])] };
    }
    const { rows, at } = await walletBalances(address, kind);
    const checked = kind === 'evm' ? ['Ethereum', 'BNB Smart Chain', 'Base', 'Polygon', 'Arbitrum'] : ['Solana'];
    if (kind !== 'evm') return { rates, readings: [reading(kind, address, rows, at, checked)] };

    // The signature proved the 0x address, so the qor1 address with the same bytes is proved too.
    const qor = qorFromEvm(address);
    let qorFound = [];
    const failed = [];
    try {
      qorFound = await qorRows(qor);
      checked.push('QoreChain');
    } catch {
      // Said plainly on the page: a failure is never shown as nothing held.
      failed.push('QoreChain');
    }
    const readings = [reading(kind, address, rows, at, checked, failed)];
    if (qorFound.length) readings.push(reading('qorechain', qor, qorFound, Date.now(), ['QoreChain']));
    return { rates, readings };
  },
});
