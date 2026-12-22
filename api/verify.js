import { endpoint } from '../lib/http.js';
import { verify } from '../lib/tokens.js';

export default endpoint({
  name: 'verify',
  limit: { max: 60, windowMs: 600000 },
  async handler(body) {
    const checked = verify('report', body.token);
    if (checked.reason === 'invalid') return { status: 'invalid' };
    return { status: checked.ok ? 'valid' : 'expired', report: checked.data };
  },
});
