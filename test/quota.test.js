// Daily limits: visitor, site, cache, reset, hashing and messages.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createApp } from '../scripts/dev-server.js';
import { resetStore, getStore } from '../lib/store.js';
import { resetLimits } from '../lib/ratelimit.js';
import { visitorKeys, ensureAllowed, reserve } from '../lib/quota.js';
import { network } from '../lib/visitor.js';
import { localReset } from '../public/js/common.js';

for (const name of ['VERCEL', 'DAILY_AI_CAP', 'VISITOR_DAILY_LIMIT', 'NETWORK_DAILY_LIMIT', 'CRON_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];
Object.assign(process.env, {
  REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123',
  IP_SALT: 'test-salt-long-enough-0123456789',
  TAVILY_API_KEY: 'fake-tv',
  GEMINI_API_KEY: 'fake-gm',
});

const PAGE = 'You need £1,529 per month in London, for up to 9 months.';
const realFetch = globalThis.fetch;
const realLog = console.error;
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
let aiCalls = 0;
let searches = 0;
let aiStatus = 200;
let appliesToEveryone = false;
const logged = [];

async function fakeFetch(input, init = {}) {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  if (url.hostname === 'api.tavily.com') {
    searches += 1;
    return reply({ results: [{ url: 'https://www.gov.uk/student-visa/money', title: 'Money', raw_content: PAGE }] });
  }
  aiCalls += 1;
  if (aiStatus !== 200) return reply({}, aiStatus);
  const answer = { found: true, appliesToEveryone, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'Living costs', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: PAGE }] };
  return reply({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] }] });
}

let server;
let base;
before(async () => {
  globalThis.fetch = fakeFetch;
  console.error = (...args) => logged.push(args.join(' '));
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  globalThis.fetch = realFetch;
  console.error = realLog;
});
beforeEach(() => {
  resetStore();
  resetLimits();
  delete process.env.DAILY_AI_CAP;
  aiCalls = 0;
  searches = 0;
  aiStatus = 200;
});

const ROUTES = ['NG', 'GH', 'KE', 'IN', 'PK', 'EG'];
async function check(route, { ip = '203.0.113.7', cookie, date = '2027-09-01' } = {}) {
  resetLimits();
  const res = await realFetch(`${base}/api/rule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': ip, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ nationality: ROUTES[route], residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: date }),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

test('a visitor gets five new searches a day and the sixth is refused without calling the AI', async () => {
  const { cookie } = await check(0);
  for (const route of [1, 2, 3, 4]) assert.equal((await check(route, { cookie })).status, 200);
  const sixth = await check(5, { cookie });
  assert.equal(sixth.status, 429);
  assert.equal(sixth.data.error, 'You have used 5 of 5 free checks today. They reset at 00:00 UTC.');
  assert.match(sixth.data.resetsAt, /T00:00:00\.000Z$/);
  assert.equal(aiCalls, 5);
  assert.equal(searches, 10, 'a refused check costs no search either');
});

test('VISITOR_DAILY_LIMIT changes the limit', async () => {
  process.env.VISITOR_DAILY_LIMIT = '1';
  try {
    const { cookie } = await check(0);
    assert.equal((await check(1, { cookie })).data.error, 'You have used 1 of 1 free checks today. They reset at 00:00 UTC.');
  } finally {
    delete process.env.VISITOR_DAILY_LIMIT;
  }
});

test('a new visitor on the same network has their own five, up to ten between them', async () => {
  const first = await check(0);
  for (const route of [1, 2, 3, 4]) await check(route, { cookie: first.cookie });
  const person = await check(5, { cookie: first.cookie });
  assert.equal(person.data.error, 'You have used 5 of 5 free checks today. They reset at 00:00 UTC.');
  assert.equal((await check(5, { ip: '198.51.100.9', cookie: first.cookie })).status, 429, 'same cookie, new address');
  const second = await check(0, { date: '2027-10-01' });
  assert.equal(second.status, 200, 'another person behind the same address');
  for (const route of [1, 2, 3, 4]) assert.equal((await check(route, { cookie: second.cookie, date: '2027-10-01' })).status, 200);
  const third = await check(0, { date: '2027-11-01' });
  assert.equal(third.status, 429);
  assert.equal(third.data.error, 'Your network has used all 10 of its free checks today. People on the same Wi-Fi, hotspot or mobile carrier share them. They reset at 00:00 UTC.');
  assert.equal((await check(0, { date: '2027-11-01', ip: '198.51.100.9' })).status, 200);
});

test('a cached route does not count, keeps its quotes and date, and works after the limit', async () => {
  const first = await check(0);
  const { cookie } = first;
  const again = await check(0, { cookie });
  assert.equal(aiCalls, 1);
  assert.equal(again.data.rule.checkedAt, first.data.rule.checkedAt);
  assert.equal(again.data.rule.components[0].quote, PAGE);
  assert.equal(again.data.rule.components[0].url, 'https://www.gov.uk/student-visa/money');
  for (const route of [1, 2, 3, 4]) await check(route, { cookie });
  assert.equal((await check(0, { cookie })).status, 200);
});

test('the site-wide cap stops AI calls', async () => {
  process.env.DAILY_AI_CAP = '2';
  await check(0, { ip: '192.0.2.1' });
  await check(1, { ip: '192.0.2.2' });
  const third = await check(2, { ip: '192.0.2.3' });
  assert.equal(third.status, 429);
  assert.equal(third.data.error, 'The free AI allowance for today is used up. It resets at 00:00 UTC.');
  assert.equal(aiCalls, 2);
});

const request = { headers: { 'x-real-ip': '203.0.113.7' } };
const response = { setHeader() {} };

test('counts start again at the next UTC day', async () => {
  const at = (iso) => visitorKeys({ ...request, headers: { ...request.headers } }, response, new Date(iso));
  const today = at('2027-01-01T23:59:00Z');
  for (let n = 0; n < 5; n += 1) await reserve(today);
  await assert.rejects(reserve(today), /5 of 5/);
  await assert.rejects(ensureAllowed(today), /5 of 5/);
  await reserve(at('2027-01-02T00:00:00Z'));
});

test('the raw address is never stored or logged', async () => {
  const keys = visitorKeys(request, response);
  assert.ok(!JSON.stringify(keys).includes('203.0.113'));
  await reserve(keys);
  assert.equal(await getStore().get(keys.ip), 1);
  assert.ok(Object.values(keys).slice(1).every((k) => k.startsWith('holdproof:limit:')));
  aiStatus = 503;
  await check(4);
  assert.ok(!logged.join(' ').includes('203.0.113'));
  assert.equal(network('2001:db8:1:2:aaaa::1'), network('2001:db8:1:2::ffff'));
  assert.notEqual(network('2001:db8:1:2::1'), network('2001:db8:1:3::1'));
});

test('AI failures are explained in plain words', async () => {
  aiStatus = 429;
  assert.equal((await check(4)).data.error, 'The free AI allowance is used up for now. Please try again later.');
  assert.equal(localReset('2027-01-02T00:00:00Z', 'Asia/Qatar'), 'On your clock that is Saturday 03:00.');
});

test('the live site refuses new searches when storage is missing or broken', async () => {
  process.env.VERCEL = '1';
  try {
    const missing = await check(0);
    assert.equal(missing.status, 503);
    assert.equal(missing.data.error, 'The check is temporarily unavailable, please try again later.');
    Object.assign(process.env, { KV_REST_API_URL: 'https://redis.example', KV_REST_API_TOKEN: 't' });
    globalThis.fetch = async (input, init) => (String(input).startsWith('https://redis.example') ? reply({}, 500) : fakeFetch(input, init));
    assert.equal((await check(0)).status, 503);
    assert.equal(aiCalls, 0);
  } finally {
    globalThis.fetch = fakeFetch;
    delete process.env.VERCEL;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  }
});

// A stand-in for Upstash that keeps data and remembers every command it was sent.
function fakeRedis() {
  const data = new Map();
  const commands = [];
  const run = ([name, ...args]) => {
    commands.push([name, ...args]);
    if (name === 'GET') return { result: data.get(args[0]) ?? null };
    if (name === 'MGET') return { result: args.map((k) => data.get(k) ?? null) };
    if (name === 'SET') {
      if (!args.includes('NX') || !data.has(args[0])) data.set(args[0], String(args[1]));
      return { result: 'OK' };
    }
    if (name === 'INCRBY') {
      data.set(args[0], String(Number(data.get(args[0]) || 0) + args[1]));
      return { result: Number(data.get(args[0])) };
    }
    return { error: 'unexpected command' };
  };
  const fetch = async (input, init) => {
    if (!String(input).startsWith('https://redis.example')) return fakeFetch(input, init);
    const body = JSON.parse(init.body);
    return reply(Array.isArray(body[0]) ? body.map(run) : run(body));
  };
  return { data, commands, fetch };
}

async function withRedis(work) {
  const redis = fakeRedis();
  Object.assign(process.env, { VERCEL: '1', KV_REST_API_URL: 'https://redis.example', KV_REST_API_TOKEN: 't' });
  globalThis.fetch = redis.fetch;
  try {
    await work(redis);
  } finally {
    globalThis.fetch = fakeFetch;
    for (const name of ['VERCEL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) delete process.env[name];
  }
}

const counts = (redis) => [...redis.data].filter(([k]) => k.includes(':limit:')).map(([, v]) => Number(v));

test('every Redis key has the holdproof prefix and an expiry, using few commands', async () => {
  await withRedis(async (redis) => {
    const first = await check(0);
    assert.equal(first.status, 200);
    assert.equal(redis.commands.length, 9, 'a new search');
    await check(0, { cookie: first.cookie });
    assert.equal(redis.commands.length, 10, 'a cache hit is one command');
    for (const route of [1, 2, 3, 4]) await check(route, { cookie: first.cookie });
    let sent = redis.commands.length;
    assert.equal((await check(5, { cookie: first.cookie })).status, 429);
    assert.equal(redis.commands.length - sent, 2, 'a blocked visitor');
    aiStatus = 503;
    sent = redis.commands.length;
    await check(5, { ip: '192.0.2.50' });
    assert.equal(redis.commands.length - sent, 14, 'a failed search');
    for (const [name, ...args] of redis.commands) {
      assert.ok(['GET', 'MGET', 'SET', 'INCRBY'].includes(name), name);
      const keys = name === 'MGET' ? args : [args[0]];
      for (const key of keys) assert.ok(key.startsWith('holdproof:'), key);
      if (name === 'SET') assert.ok(args.includes('EX') && args[args.indexOf('EX') + 1] > 0 && args[args.indexOf('EX') + 1] <= 72 * 3600, 'expiry');
    }
    // Every counter is created with its expiry in the same transaction that counts it.
    redis.commands.forEach(([name, key], i) => {
      if (name === 'INCRBY') assert.deepEqual(redis.commands[i - 1].slice(0, 2), ['SET', key]);
    });
  });
});

test('no command that reaches other keys appears anywhere in the code', () => {
  const root = new URL('..', import.meta.url);
  for (const folder of ['api', 'lib', 'scripts']) {
    for (const file of readdirSync(new URL(`${folder}/`, root))) {
      const text = readFileSync(new URL(`${folder}/${file}`, root), 'utf8');
      // Redis commands are written in capitals, so ordinary words like "scan the code" do not match.
      assert.doesNotMatch(text, /FLUSHALL|FLUSHDB|['"`](KEYS|SCAN|DEL|UNLINK|RANDOMKEY)['"`]|redis[^\n]{0,40}\/(flushall|flushdb|keys|scan)\b/, file);
    }
  }
});

test('a failed AI call gives the check back', async () => {
  await withRedis(async (redis) => {
    let cookie;
    for (const status of [503, 500, 429, 400]) {
      aiStatus = status;
      const failed = await check(0, { cookie });
      cookie ||= failed.cookie;
      assert.equal(failed.status, 503);
      assert.deepEqual(counts(redis), [0, 0, 0], `after ${status}`);
    }
    aiStatus = 200;
    for (const route of [1, 2, 3]) assert.equal((await check(route, { cookie })).status, 200);
    assert.deepEqual(counts(redis), [3, 3, 3]);
  });
});

test('a timed-out AI call also gives the check back', async () => {
  await withRedis(async (redis) => {
    const working = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (String(input).includes('generativelanguage')) throw new DOMException('timed out', 'TimeoutError');
      return working(input, init);
    };
    assert.equal((await check(0)).status, 502);
    assert.deepEqual(counts(redis), [0, 0, 0]);
  });
});

test('if Redis is unreachable, new searches stop but readable cached rules are still served', async () => {
  await withRedis(async () => {
    await check(0);
    const working = globalThis.fetch;
    // Reading works; counting does not.
    globalThis.fetch = async (input, init) => {
      if (String(input).startsWith('https://redis.example') && JSON.parse(init.body)[0] !== 'MGET') throw new TypeError('unreachable');
      return working(input, init);
    };
    aiCalls = 0;
    assert.equal((await check(0)).status, 200);
    const fresh = await check(1);
    assert.equal(fresh.status, 503);
    assert.equal(fresh.data.error, 'The check is temporarily unavailable, please try again later.');
    assert.equal(aiCalls, 0);
  });
});
