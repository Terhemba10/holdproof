// Shared cache, lifetime, "Check again", dates, warm-up and wording.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createApp } from '../scripts/dev-server.js';
import { resetStore, getStore } from '../lib/store.js';
import { resetLimits } from '../lib/ratelimit.js';
import { checkExtraction } from '../lib/rules.js';
import { lifetime, ruleKeys, writeRule } from '../lib/cache.js';
import { pageUpdated, effectiveDate, changeExpected } from '../lib/dates.js';
import { warmUp, PER_RUN } from '../lib/warm.js';
import { reserveWarm } from '../lib/quota.js';
import { dateText, supportLine, scopeText, progressText } from '../public/js/common.js';

for (const name of ['VERCEL', 'DAILY_AI_CAP', 'VISITOR_DAILY_LIMIT', 'CRON_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];
Object.assign(process.env, { REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123', IP_SALT: 'test-salt-long-enough-0123456789', TAVILY_API_KEY: 'fake-tv', GEMINI_API_KEY: 'fake-gm' });

const GENERAL = 'You need £1,529 per month in London, for up to 9 months.';
let page = GENERAL;
let aiCalls = 0;
let appliesToEveryone = true;
let unknownMonths = false;
const realFetch = globalThis.fetch;
const realError = console.error;
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });

async function fakeFetch(input, init = {}) {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  if (url.hostname === 'api.tavily.com') return reply({ results: [{ url: 'https://www.gov.uk/student-visa/money', title: 'Money', raw_content: page }] });
  aiCalls += 1;
  const answer = { found: true, appliesToEveryone, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'Living costs', amount: 1529, period: 'month', months: unknownMonths ? undefined : 9, sourceIndex: 0, quote: GENERAL }] };
  return reply({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] }] });
}

let server;
let base;
before(async () => {
  globalThis.fetch = fakeFetch;
  console.error = () => {};
  server = createApp();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  globalThis.fetch = realFetch;
  console.error = realError;
});
beforeEach(() => {
  resetStore();
  resetLimits();
  page = GENERAL;
  aiCalls = 0;
  appliesToEveryone = true;
});

async function check(extra = {}, cookie) {
  resetLimits();
  const res = await realFetch(`${base}/api/rule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.7', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({ nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-09-01', ...extra }),
  });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const used = async () => (await getStore().get(`holdproof:limit:site:${new Date().toISOString().slice(0, 10)}`)) || 0;

test('two nationalities with the same destination, purpose and month cost one search', async () => {
  const first = await check();
  const second = await check({ nationality: 'IN', residence: 'AE', applicationDate: '2027-09-28' });
  assert.equal(aiCalls, 1);
  assert.equal(await used(), 1, 'the free answer counts toward nothing');
  assert.equal(second.data.cached, true);
  assert.equal(second.data.case.nationality, 'IN');
  assert.equal(second.data.rule.scope, 'shared');
  assert.equal(second.data.rule.checkedAt, first.data.rule.checkedAt);
  assert.equal(second.data.rule.components[0].quote, GENERAL);
  assert.equal(second.data.rule.components[0].url, 'https://www.gov.uk/student-visa/money');
});

test('a rule with any person-specific condition is kept for that nationality and residence only', async () => {
  for (const condition of ['Nationals of some countries do not need to show this.', 'You do not need this if you have a scholarship.', 'Different amounts apply if you are applying from Qatar.', 'Citizens of Japan are exempt.', 'If you have lived in the UK for 12 months you do not need to show it.']) {
    resetStore();
    aiCalls = 0;
    page = `${GENERAL} ${condition}`;
    assert.equal((await check()).data.rule.scope, 'person', condition);
    await check({ nationality: 'IN' });
    assert.equal(aiCalls, 2, condition);
    assert.equal((await check()).data.cached, true, 'the same person still gets it free');
  }
});

test('the AI must also say the rule applies to everyone', async () => {
  appliesToEveryone = false;
  assert.equal((await check()).data.rule.scope, 'person');
  appliesToEveryone = undefined;
  resetStore();
  assert.equal((await check()).data.rule.scope, 'person', 'missing answer is treated as doubt');
});

test('another application month is a new, counted search', async () => {
  await check({ applicationDate: '2027-12-31' });
  await check({ applicationDate: '2028-01-01' });
  assert.equal(aiCalls, 2);
  assert.equal(await used(), 2);
});

test('Check again is blocked for an hour, then costs one search and refreshes the cache', async () => {
  const first = await check();
  const early = await check({ refresh: true }, first.cookie);
  assert.equal(early.status, 429);
  assert.match(early.data.error, /^This was checked less than an hour ago, at \d\d:\d\d UTC\. You can check again after \d\d:\d\d UTC\.$/);
  assert.equal(aiCalls, 1);
  const old = { ...first.data.rule, checkedAt: new Date(Date.now() - 2 * 3600e3).toISOString() };
  await writeRule(ruleKeys(first.data.case), old);
  const again = await check({ refresh: true }, first.cookie);
  assert.equal(again.status, 200);
  assert.equal(again.data.cached, false);
  assert.equal(aiCalls, 2);
  assert.equal(await used(), 2);
  assert.equal((await check()).data.rule.checkedAt, again.data.rule.checkedAt);
});

test('a proven monthly figure is cached; a result with no figure is not', async () => {
  page = 'Students need £1,529 per month in London.';
  const first = await check();
  assert.equal(first.status, 200);
  await check();
  assert.equal(aiCalls, 2, 'nothing proven, so nothing stored');
  resetStore();
  aiCalls = 0;
  page = GENERAL;
  unknownMonths = true;
  try {
    const partial = await check();
    assert.equal(partial.data.rule.partial, true);
    assert.equal((await check()).data.cached, true);
    assert.equal(aiCalls, 1);
  } finally {
    unknownMonths = false;
  }
});

test('cachedOnly never starts a search', async () => {
  const missing = await check({ cachedOnly: true });
  assert.equal(missing.status, 404);
  assert.equal(aiCalls, 0);
  await check();
  assert.equal((await check({ cachedOnly: true })).data.cached, true);
});

test('cache lifetime is 72 hours only for a long-settled rule, otherwise 24', () => {
  const now = new Date('2027-06-01T00:00:00Z');
  const rule = (component, pending = false) => ({ pending, components: [component] });
  assert.equal(lifetime(rule({ effective: '2027-01-01' }), now), 72 * 3600);
  assert.equal(lifetime(rule({ effective: '2027-05-01' }), now), 24 * 3600, 'less than 60 days old');
  assert.equal(lifetime(rule({ effective: null }), now), 24 * 3600, 'no date');
  assert.equal(lifetime(rule({ effective: '2027-01-01' }, true), now), 24 * 3600, 'change expected');
  assert.equal(lifetime(rule({ effective: '2027-01-01', figures: [{}, {}] }), now), 24 * 3600, 'pages disagree');
  assert.equal(lifetime({ components: [] }, now), 24 * 3600);
});

test('dates come only from the page text', () => {
  assert.equal(pageUpdated('Money you need. Last updated: 12 March 2027'), '2027-03-12');
  assert.equal(pageUpdated('**Date modified:** 2027-02-03'), '2027-02-03');
  assert.equal(pageUpdated('Published in 2027. Apply by 1 May.'), null);
  assert.equal(pageUpdated('Last updated 31 February 2027'), null);
  const text = 'From 2 January 2027, the amounts are higher. You need £1,529 per month.';
  assert.equal(effectiveDate('You need £1,529 per month.', text), '2027-01-02');
  assert.equal(effectiveDate(GENERAL, `Courses run from 1 September 2027. ${GENERAL}`.replace('run from', 'usually run from')), null);
  assert.equal(changeExpected('The amount will increase next year.', '2027-01-01'), true);
  assert.equal(changeExpected('For applications on or after 1 April 2027', '2027-01-01'), true);
  assert.equal(changeExpected('You need this amount.', '2027-01-01'), false);
  assert.equal(dateText({ effective: null, updated: null }), 'No date on the page');
  assert.equal(dateText({}), 'Date not read in this stored answer');
  assert.match(dateText({ effective: '2027-01-02', updated: null }), /^Applies from .*2027$/);
});

test('each shown rule carries its page dates', () => {
  const source = { url: 'https://www.gov.uk/a', title: 'a', text: `${GENERAL}\nLast updated 4 May 2027` };
  const result = checkExtraction({ found: true, appliesToEveryone: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'l', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: GENERAL }] }, [source], 'GB');
  assert.equal(result.components[0].updated, '2027-05-04');
  assert.equal(result.components[0].effective, null);
});

test('the wording under every result makes no promise', () => {
  assert.match(supportLine('2027-01-01T10:00:00Z'), /^Supporting evidence, not official proof\. Confirm on the official page linked here\. Last checked: .+\.$/);
  const root = new URL('..', import.meta.url);
  const ui = ['scripts/pages.js', ...readdirSync(new URL('public/js/', root)).map((f) => `public/js/${f}`)];
  for (const file of ui) {
    assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /\b(guarantee[ds]?|approved|is safe|you are safe)\b/i, file);
  }
  assert.notEqual(scopeText('shared'), scopeText('person'));
  assert.match(progressText(20), /20 seconds/);
});

const found = (scope) => ({ found: true, scope, components: [{ effective: null }], checkedAt: new Date().toISOString() });
const searching = (scope, seen = []) => async (input, { generate }) => {
  seen.push(input.destination);
  await generate({});
  return found(scope);
};

test('the warm-up researches at most six routes, within its own budget', async () => {
  const seen = [];
  const result = await warmUp({ find: searching('shared', seen), generate: async () => ({}) });
  assert.equal(result.searches, PER_RUN);
  assert.deepEqual(seen, ['GB', 'CA', 'DE', 'FR', 'AU', 'IE']);
  assert.ok(!(await getStore().get(`holdproof:limit:ip:${new Date().toISOString().slice(0, 10)}`)));
  await assert.rejects(reserveWarm(), /budget/);
  const next = await warmUp({ find: searching('shared', seen), generate: async () => ({}) });
  assert.equal(next.searches, 0, 'budget used up');
});

test('the warm-up stops at two when searches are slow, and at a quota error', async () => {
  let time = Date.now();
  const slow = await warmUp({ now: () => (time += 35000), find: searching('shared'), generate: async () => ({}) });
  assert.equal(slow.searches, 2);
  resetStore();
  const quota = await warmUp({ find: searching('shared'), generate: async () => { throw new Error('The free AI allowance is used up for now.'); } });
  assert.equal(quota.searches, 1);
  assert.equal(await used(), 0, 'the failed search was given back');
});

test('the warm-up never shares a person-specific rule', async () => {
  await warmUp({ find: searching('person'), generate: async () => ({}) });
  const month = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 7);
  assert.equal(await getStore().get(`holdproof:rule:v2:GB:study:${month}`), null);
});

test('the warm-up endpoint needs the cron secret', async () => {
  const call = (auth) => realFetch(`${base}/api/warm`, { headers: auth ? { Authorization: auth } : {} });
  resetLimits();
  assert.equal((await call()).status, 401);
  assert.equal((await call('Bearer anything-at-all-here')).status, 401, 'no secret set');
  process.env.CRON_SECRET = 'cron-secret-for-tests-0123456789';
  try {
    assert.equal((await call('Bearer wrong')).status, 401);
    for (const destination of ['GB', 'CA', 'DE', 'FR', 'AU', 'IE']) await writeRule(ruleKeys({ destination, purpose: 'study', applicationDate: new Date(Date.now() + 30 * 864e5).toISOString() }), found('shared'));
    for (const destination of ['NL', 'US']) await getStore().set(`holdproof:warm:skip:${destination}`, '1', 60);
    const ok = await call('Bearer cron-secret-for-tests-0123456789');
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).searches, 0);
  } finally {
    delete process.env.CRON_SECRET;
  }
});
