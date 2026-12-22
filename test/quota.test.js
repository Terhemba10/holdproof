// Daily limits: visitor, site, cache, reset, hashing and messages.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../scripts/dev-server.js';
import { resetStore, getStore } from '../lib/store.js';
import { resetLimits } from '../lib/ratelimit.js';
import { visitorKeys, ensureAllowed, reserve } from '../lib/quota.js';
import { network } from '../lib/visitor.js';
import { localReset } from '../public/js/common.js';

for (const name of ['VERCEL', 'DAILY_AI_CAP', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];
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
  const answer = { found: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'Living costs', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: PAGE }] };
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
async function check(route, { ip = '203.0.113.7', cookie } = {}) {
  resetLimits();
  const res = await realFetch(`${base}/api/rule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': ip, ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ nationality: ROUTES[route], residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-09-01' }),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}

test('a visitor gets three checks a day and the fourth is refused without calling the AI', async () => {
  const { cookie } = await check(0);
  assert.equal((await check(1, { cookie })).status, 200);
  assert.equal((await check(2, { cookie })).status, 200);
  const fourth = await check(3, { cookie });
  assert.equal(fourth.status, 429);
  assert.equal(fourth.data.error, 'You have used 3 of 3 free checks today. They reset at 00:00 UTC.');
  assert.match(fourth.data.resetsAt, /T00:00:00\.000Z$/);
  assert.equal(aiCalls, 3);
  assert.equal(searches, 6, 'a refused check costs no search either');
});

test('clearing the cookie or changing address alone does not give more checks', async () => {
  const { cookie } = await check(0);
  await check(1, { cookie });
  await check(2, { cookie });
  assert.equal((await check(3)).status, 429, 'same address, no cookie');
  assert.equal((await check(3, { ip: '198.51.100.9', cookie })).status, 429, 'same cookie, new address');
  assert.equal((await check(3, { ip: '198.51.100.9' })).status, 200);
});

test('a cached route does not count, keeps its quotes and date, and works after the limit', async () => {
  const first = await check(0);
  const { cookie } = first;
  const again = await check(0, { cookie });
  assert.equal(aiCalls, 1);
  assert.equal(again.data.rule.checkedAt, first.data.rule.checkedAt);
  assert.equal(again.data.rule.components[0].quote, PAGE);
  assert.equal(again.data.rule.components[0].url, 'https://www.gov.uk/student-visa/money');
  await check(1, { cookie });
  await check(2, { cookie });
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
  for (let n = 0; n < 3; n += 1) await reserve(today);
  await assert.rejects(reserve(today), /3 of 3/);
  await assert.rejects(ensureAllowed(today), /3 of 3/);
  await reserve(at('2027-01-02T00:00:00Z'));
});

test('the raw address is never stored or logged', async () => {
  const keys = visitorKeys(request, response);
  assert.ok(!JSON.stringify(keys).includes('203.0.113'));
  await reserve(keys);
  assert.equal(await getStore().get(keys.ip), 1);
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
    assert.equal(missing.data.error, 'We cannot run new checks right now. Please try again later.');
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

test('counters work through the Redis REST interface', async () => {
  Object.assign(process.env, { KV_REST_API_URL: 'https://redis.example', KV_REST_API_TOKEN: 't' });
  const commands = [];
  globalThis.fetch = async (input, init) => {
    commands.push([String(input), JSON.parse(init.body), init.headers.Authorization]);
    return reply([{ result: 2 }, { result: 1 }]);
  };
  try {
    assert.equal(await getStore().add('k', 1, 60), 2);
    assert.deepEqual(commands[0], ['https://redis.example/pipeline', [['INCRBY', 'k', 1], ['EXPIRE', 'k', 60]], 'Bearer t']);
  } finally {
    globalThis.fetch = fakeFetch;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  }
});
