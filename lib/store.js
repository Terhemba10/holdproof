// Small counters and cached rules that must outlive one request.
// On Vercel this is Upstash Redis (REST). On your own computer it is kept in memory.
//
// The database is SHARED with another project. Every key must start with PREFIX
// and expire, and the only commands used here are GET, MGET, SET and INCRBY.

export const PREFIX = 'holdproof:';

function own(key, seconds) {
  if (!String(key).startsWith(PREFIX)) throw new Error('key without prefix');
  if (seconds !== undefined && !(Number.isInteger(seconds) && seconds > 0)) throw new Error('key without expiry');
  return key;
}

const memory = new Map();

function live(key, now) {
  const entry = memory.get(key);
  if (entry && entry.until <= now) memory.delete(key);
  return memory.get(key);
}

const memoryStore = {
  async get(key, now = Date.now()) {
    return live(own(key), now)?.value ?? null;
  },
  async getMany(keys, now = Date.now()) {
    return keys.map((key) => live(own(key), now)?.value ?? null);
  },
  async set(key, value, seconds, now = Date.now()) {
    memory.set(own(key, seconds), { value, until: now + seconds * 1000 });
  },
  async addMany(keys, amount, seconds, now = Date.now()) {
    return keys.map((key) => {
      const entry = live(own(key, seconds), now);
      const value = Number(entry?.value || 0) + amount;
      // The expiry is set when the key is made and does not move.
      memory.set(key, { value, until: entry?.until ?? now + seconds * 1000 });
      return value;
    });
  },
};

function redisStore(url, token) {
  async function send(path, body) {
    const response = await fetch(`${url.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('storage failed');
    const data = await response.json();
    if ([data].flat().some((r) => r.error)) throw new Error('storage failed');
    return data;
  }
  return {
    get: async (key) => (await send('', ['GET', own(key)])).result,
    getMany: async (keys) => (await send('', ['MGET', ...keys.map((k) => own(k))])).result,
    set: async (key, value, seconds) => send('', ['SET', own(key, seconds), value, 'EX', seconds]),
    // One transaction. SET NX gives a new counter its expiry before it is counted.
    addMany: async (keys, amount, seconds) => {
      const commands = keys.flatMap((k) => [['SET', own(k, seconds), 0, 'EX', seconds, 'NX'], ['INCRBY', k, amount]]);
      const results = await send('/multi-exec', commands);
      return keys.map((_, i) => Number(results[i * 2 + 1].result));
    },
  };
}

const hosted = () => Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME);

/** Returns null on the live site when no storage is connected: memory would forget there. */
export function getStore() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return redisStore(url, token);
  return hosted() ? null : memoryStore;
}

export function resetStore() {
  memory.clear();
}
