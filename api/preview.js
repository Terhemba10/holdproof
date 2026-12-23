// Balances of a pasted address, for looking only. Nothing here proves who owns it, so the
// answer carries no signed token: it can never be sent to the readiness result or a report.
import { endpoint, UserError } from '../lib/http.js';
import { normaliseAddress } from '../lib/signatures.js';
import { walletBalances, currencyRates } from '../lib/coinstats.js';
import { cleanHoldings } from '../lib/holdings.js';
import { shortAddress } from '../lib/report.js';
import { reservePreview, refundPreview } from '../lib/quota.js';

export default endpoint({
  name: 'preview',
  limit: { max: 6, windowMs: 600000, globalMax: 30 },
  async handler(body, req, res) {
    const kind = body.kind;
    if (kind !== 'evm' && kind !== 'solana') throw new UserError('Choose an EVM or Solana wallet.');
    const address = normaliseAddress(kind, body.address);
    // Counted before the balance service is called, which is what costs.
    const keys = await reservePreview(req, res);
    try {
      const [{ rows, at, checked, failed, removed }, rates] = await Promise.all([walletBalances(address, kind), currencyRates()]);
      const preview = { kind, address, label: shortAddress(address), checkedAt: new Date(at).toISOString(), checked, failed, removed, ...cleanHoldings(rows) };
      return { preview, rates };
    } catch (error) {
      await refundPreview(keys);
      throw error;
    }
  },
});
