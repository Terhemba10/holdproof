// Small counters and cached results that must outlive one request.
// On Vercel this is Upstash Redis (REST). On your own computer it is kept in memory.

const memory = new Map();

function live(key, now) {
  const entry = memory.get(key);
  if (entry && entry.until <= now) memory.delete(key);
  return memory.get(key);
}

const memoryStore = {
  async get(key, now = Date.now()) {
    return live(key, now)?.value ?? null;
  },
  async set(key, value, seconds, now = Date.now()) {
    memory.set(key, { value, until: now + seconds * 1000 });
  },
  async add(key, amount, seconds, now = Date.now()) {
    const value = Number(live(key, now)?.value || 0) + amount;
    memory.set(key, { value, until: now + seconds * 1000 });
    return value;
  },
};

function redisStore(url, token) {
  async function run(commands) {
    const response = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(5000),
    });
    const results = response.ok ? await response.json() : null;
    if (!results || results.some((r) => r.error)) throw new Error('storage failed');
    return results.map((r) => r.result);
  }
  return {
    get: async (key) => (await run([['GET', key]]))[0],
    set: async (key, value, seconds) => run([['SET', key, value, 'EX', seconds]]),
    add: async (key, amount, seconds) => Number((await run([['INCRBY', key, amount], ['EXPIRE', key, seconds]]))[0]),
  };
}

/** Returns null on Vercel when no storage is connected: memory would forget there. */
export function getStore() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return redisStore(url, token);
  return process.env.VERCEL ? null : memoryStore;
}

export function resetStore() {
  memory.clear();
}
