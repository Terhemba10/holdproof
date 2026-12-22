import { endpoint, UserError } from '../lib/http.js';
import { sign, verify } from '../lib/tokens.js';
import { verifySignature } from '../lib/signatures.js';
import { walletBalances, currencyRates } from '../lib/coinstats.js';
import { cleanHoldings } from '../lib/holdings.js';
import { shortAddress } from '../lib/report.js';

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
    const [{ rows, at }, rates] = await Promise.all([walletBalances(address, kind), currencyRates()]);
    const source = {
      type: 'wallet',
      kind,
      label: shortAddress(address),
      id: `wallet:${address}`,
      checkedAt: new Date(at).toISOString(),
      ...cleanHoldings(rows),
    };
    return { source, rates, token: sign('balance', source, 3600) };
  },
});
