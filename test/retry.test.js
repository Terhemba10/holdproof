// A reader that picks no amount: the second read, the sentences shown instead, and what it costs.
// The saved IND page, a mock search service and a mock reader. No live calls.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../scripts/dev-server.js';
import { resetStore, getStore } from '../lib/store.js';
import { resetLimits } from '../lib/ratelimit.js';
import { findRule } from '../lib/rules.js';
import { candidateSentences } from '../lib/candidates.js';
import { ruleKeys, readRule, writeRule } from '../lib/cache.js';
import { ruleDetails } from '../public/js/common.js';

for (const name of ['VERCEL', 'DAILY_AI_CAP', 'VISITOR_DAILY_LIMIT', 'NETWORK_DAILY_LIMIT', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'GEMINI_MODEL']) delete process.env[name];
Object.assign(process.env, { REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123', IP_SALT: 'test-salt-long-enough-0123456789', TAVILY_API_KEY: 'fake-tv', GEMINI_API_KEY: 'fake-gm' });

const URL_NL = 'https://ind.nl/en/required-amounts-income-requirements';
const PAGE = { url: URL_NL, title: 'Required amounts income requirements', text: readFileSync(new URL('fixtures/nl-amounts.txt', import.meta.url), 'utf8') };
const HE = 'Higher professional education (hbo) or university€1.130,77';
const NONE = { found: false, currency: 'EUR', components: [], cryptoStance: 'not_stated', holdingPeriodDays: 0, appliesToEveryone: true };
const FOUND = { ...NONE, found: true, components: [{ label: 'Living costs', amount: 1130.77, period: 'month', sourceIndex: 0, quote: HE }] };
const CASE = { nationality: 'NG', residence: 'QA', destination: 'NL', purpose: 'study', applicationDate: '2026-12-22' };

/** A reader that gives these answers in turn, and remembers what it was asked. */
function reader(...answers) {
  const asked = [];
  const generate = async (args) => {
    asked.push(args);
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { asked, deps: { search: async () => [PAGE], extract: async () => PAGE.text, generate } };
}

test('the study sentences on the IND page are the candidates, higher education first', () => {
  assert.deepEqual(candidateSentences([PAGE], 'NL', 'study').map((c) => c.quote), [HE, 'Secondary education or senior secondary vocational education (mbo)€928,58']);
  assert.deepEqual(candidateSentences([{ ...PAGE, url: 'https://example.com/x' }], 'NL', 'study'), []);
});

test('found=false once: a second read of only the money passages finds the figure', async () => {
  const { asked, deps } = reader(NONE, FOUND);
  const rule = await findRule(CASE, deps);
  assert.deepEqual([rule.partial, rule.perMonth, rule.candidates], [true, 1130.77, undefined]);
  assert.equal(asked.length, 2);
  assert.equal(asked[1].retry, true);
  assert.equal(asked[1].deadline, asked[0].deadline, 'one time budget');
  assert.ok(asked[1].input.includes(HE));
  assert.ok(asked[1].input.length < asked[0].input.length / 2);
});

test('the second read cannot widen who the rule applies to', async () => {
  const rule = await findRule(CASE, reader({ ...NONE, appliesToEveryone: false }, FOUND).deps);
  assert.equal(rule.scope, 'person');
});

test('found=false twice: the sentences are shown word for word, with no total', async () => {
  const rule = await findRule(CASE, reader(NONE, NONE).deps);
  assert.deepEqual([rule.found, rule.partial, rule.amount, rule.perMonth], [false, undefined, null, undefined]);
  assert.equal(rule.candidates[0].quote, HE);
  assert.ok(rule.candidates.length <= 3);
  for (const c of rule.candidates) assert.ok(PAGE.text.includes(c.quote) && c.url === URL_NL);
  assert.deepEqual(rule.problems, []);
});

test('a failed second read still shows the sentences', async () => {
  const rule = await findRule(CASE, reader(NONE, new Error('503')).deps);
  assert.equal(rule.candidates[0].quote, HE);
});

test('a made-up figure from the second read is refused', async () => {
  const made = { ...FOUND, components: [{ ...FOUND.components[0], amount: 999, quote: 'University students need €999' }] };
  const rule = await findRule(CASE, reader(NONE, made).deps);
  assert.ok(!rule.found && rule.candidates.length);
});

test('a page with no money sentence gets one read and the old answer', async () => {
  const { asked, deps } = reader(NONE);
  const rule = await findRule(CASE, { ...deps, search: async () => [{ ...PAGE, text: 'Students must show they have enough money.' }] });
  assert.equal(asked.length, 1);
  assert.equal(rule.candidates, undefined);
  assert.match(rule.problems[0], /did not pick out/);
});

test('the United States "no fixed amount" answer needs no second read', async () => {
  const page = { url: 'https://studyinthestates.dhs.gov/students/prepare/financial-ability', title: 'Financial Ability', text: readFileSync(new URL('fixtures/us-financial-ability.txt', import.meta.url), 'utf8') };
  const { asked, deps } = reader(NONE);
  const rule = await findRule({ ...CASE, destination: 'US' }, { ...deps, search: async () => [page] });
  assert.equal(asked.length, 1);
  assert.match(rule.noFixedAmount.quote, /sufficient funds to cover/);
  assert.equal(rule.candidates, undefined);
});

// Just enough of a page to read what the visitor would see.
function textShown(rule) {
  const node = (tag) => ({ tag, children: [], setAttribute() {}, addEventListener() {}, append(...c) { this.children.push(...c); } });
  const read = (n) => (typeof n === 'string' ? n : n.children.map(read).join(' '));
  globalThis.document = { createElement: node };
  try {
    return ruleDetails(rule).map(read).join(' ');
  } finally {
    delete globalThis.document;
  }
}

test('the page shows the sentences, never "no official page", and no kept-for line', async () => {
  const none = await findRule(CASE, reader({ ...NONE, appliesToEveryone: false }, NONE).deps);
  const shown = textShown(none);
  assert.ok(shown.includes('could not confirm which figure applies') && shown.includes(HE));
  assert.ok(!shown.includes('No official page') && !shown.includes('Kept for your nationality'));
  const some = await findRule(CASE, reader({ ...NONE, appliesToEveryone: false }, FOUND).deps);
  assert.match(textShown(some), /Kept for your nationality/);
});

const realFetch = globalThis.fetch;
const realError = console.error;
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
let answers;
let models;
async function fakeFetch(input, init = {}) {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  if (url.hostname === 'api.tavily.com') return reply({ results: [{ url: URL_NL, title: PAGE.title, raw_content: PAGE.text }] });
  models.push(JSON.parse(init.body).model);
  const next = answers.shift() ?? NONE;
  if (typeof next === 'number') return reply({}, next);
  return reply({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(next) }] }] });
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
  answers = [];
  models = [];
});

async function check(extra = {}) {
  resetLimits();
  const res = await realFetch(`${base}/api/rule`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.9' }, body: JSON.stringify({ ...CASE, ...extra }) });
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie') };
}
const day = () => new Date().toISOString().slice(0, 10);
const siteCount = async () => (await getStore().get(`holdproof:limit:site:${day()}`)) || 0;

test('a check with no amount costs the site one, the visitor nothing, and is not stored', async () => {
  process.env.VISITOR_DAILY_LIMIT = '1';
  process.env.NETWORK_DAILY_LIMIT = '1';
  try {
    for (let n = 1; n <= 3; n += 1) {
      const result = await check();
      assert.equal(result.status, 200, `check ${n}`);
      assert.equal(result.data.rule.candidates[0].quote, HE);
      assert.equal(Number(await siteCount()), n, 'one per check, not one per read');
    }
    assert.ok(!(await readRule(ruleKeys(CASE))).rule, "not stored");
    assert.equal((await check({ cachedOnly: true })).status, 404);
    answers = [FOUND];
    assert.equal((await check()).data.rule.perMonth, 1130.77, 'the one free check is still there');
    assert.equal((await check({ applicationDate: '2027-01-22' })).status, 429, 'a check with an amount uses it');
  } finally {
    delete process.env.VISITOR_DAILY_LIMIT;
    delete process.env.NETWORK_DAILY_LIMIT;
  }
});

test('the second read asks the strongest model first', async () => {
  answers = [503, 503, NONE, 503, FOUND];
  const result = await check();
  assert.equal(result.data.rule.perMonth, 1130.77);
  assert.deepEqual(models, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash']);
  assert.equal(Number(await siteCount()), 1);
});

test('a stored answer with no amount can be searched again at once', async () => {
  const first = await check();
  await writeRule(ruleKeys(CASE), { ...first.data.rule, candidates: undefined, noFixedAmount: { quote: 'q', url: URL_NL, title: 't' } });
  assert.equal((await check({ refresh: true })).status, 200);
  answers = [FOUND];
  await check();
  await writeRule(ruleKeys(CASE), (await findRule(CASE, reader(FOUND).deps)));
  assert.equal((await check({ refresh: true })).status, 429, 'an answer with an amount waits an hour');
});
