import { endpoint } from '../lib/http.js';
import { sign } from '../lib/tokens.js';
import { publicUrl } from '../lib/env.js';
import { normaliseAddress, challengeMessage, newNonce, CHALLENGE_SECONDS } from '../lib/signatures.js';

export default endpoint({
  name: 'challenge',
  limit: { max: 30, windowMs: 600000 },
  async handler(body) {
    const kind = body.kind;
    const address = normaliseAddress(kind, body.address);
    const message = challengeMessage({ address, kind, host: new URL(publicUrl()).host, nonce: newNonce(), issuedAt: new Date() });
    return { message, challenge: sign('challenge', { kind, address, message }, CHALLENGE_SECONDS) };
  },
});
