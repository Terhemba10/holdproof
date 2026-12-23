// Search domains, "no fixed amount", re-checking stored answers and the browser's saved copy.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createApp } from '../scripts/dev-server.js';
import { resetStore, getStore } from '../lib/store.js';
import { resetLimits } from '../lib/ratelimit.js';
import { searchDomains, isOfficialUrl } from '../lib/official.js';
import { search } from '../lib/tavily.js';
import { findSources, checkExtraction } from '../lib/rules.js';
import { ruleKeys, writeRule } from '../lib/cache.js';
import { expiryOf, isExpired, needsRecheck } from '../public/js/expiry.js';
import { recheckNote, load, save, refreshSaved } from '../public/js/common.js';
import { COUNTRIES } from '../public/js/countries.js';

for (const name of ['VERCEL', 'DAILY_AI_CAP', 'VISITOR_DAILY_LIMIT', 'NETWORK_DAILY_LIMIT', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name];
Object.assign(process.env, { REPORT_SECRET: 'test-secret-that-is-long-enough-for-hmac-use-0123', IP_SALT: 'test-salt-long-enough-0123456789', TAVILY_API_KEY: 'fake-tv', GEMINI_API_KEY: 'fake-gm' });

const QUOTE = 'You need £1,529 per month in London, for up to 9 months.';
const realFetch = globalThis.fetch;
const realError = console.error;
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
let extractText;
let extracts;
let aiCalls;
let rejectDomains;

async function fakeFetch(input, init = {}) {
  const url = new URL(input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  if (url.hostname === 'api.tavily.com') {
    const body = JSON.parse(init.body);
    if (url.pathname === '/extract') {
      extracts += 1;
      if (extractText === null) return reply({}, 500);
      return reply({ results: body.urls.map((u) => ({ url: u, raw_content: extractText })) });
    }
    if (rejectDomains && body.include_domains) return reply({ detail: 'bad domain' }, 400);
    return reply({ results: [{ url: 'https://www.gov.uk/student-visa/money', title: 'Money', raw_content: extractText || QUOTE }] });
  }
  aiCalls += 1;
  const found = { found: true, appliesToEveryone: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'Living costs', amount: 1529, period: 'month', months: 9, sourceIndex: 0, quote: QUOTE }] };
  return reply({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(found) }] }] });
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
  extractText = QUOTE;
  extracts = 0;
  aiCalls = 0;
  rejectDomains = false;
});

const CASE = { nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'study', applicationDate: '2027-09-01' };
async function check(extra = {}) {
  resetLimits();
  const res = await realFetch(`${base}/api/rule`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': '203.0.113.7' }, body: JSON.stringify({ ...CASE, ...extra }) });
  return { status: res.status, data: await res.json() };
}
const ago = (hours) => new Date(Date.now() - hours * 3600e3).toISOString();
/** Store a fresh answer, then make it look some hours old. */
async function aged(hours) {
  const first = await check();
  aiCalls = 0;
  await writeRule(ruleKeys(CASE), { ...first.data.rule, checkedAt: ago(hours) });
  return first.data.rule;
}
const siteCount = async () => (await getStore().get(`holdproof:limit:site:${new Date().toISOString().slice(0, 10)}`)) || 0;

test('no destination sends search a bare domain ending', () => {
  for (const { code } of COUNTRIES) for (const domain of searchDomains(code)) assert.match(domain, /^[a-z0-9-]+(\.[a-z0-9-]+)+$/, `${code} ${domain}`);
  assert.ok(searchDomains('US').includes('studyinthestates.dhs.gov'));
  for (const domain of searchDomains('US')) assert.ok(isOfficialUrl(`https://${domain}/x`, 'US'), domain);
});

test('a domain list the search service refuses is retried without it', async () => {
  rejectDomains = true;
  assert.equal((await search('q', ['gov.zz'])).length, 1);
});

test('one failed search does not fail the check, all failing does', async () => {
  const input = { ...CASE, destination: 'US' };
  let calls = 0;
  const some = await findSources(input, async () => {
    if ((calls += 1) === 1) throw new Error('down');
    return [{ url: 'https://travel.state.gov/x', title: 't', text: 'text' }];
  });
  assert.equal(some.length, 1);
  await assert.rejects(findSources(input, async () => { throw new Error('down'); }), /down/);
});

test('"no fixed amount" is said only with an official quote that says it', () => {
  const quote = 'The amount you must show depends on the school and is listed on your Form I-20.';
  const source = { url: 'https://studyinthestates.dhs.gov/students', title: 't', text: quote };
  const raw = { found: false, currency: 'USD', components: [], cryptoStance: 'not_stated', holdingPeriodDays: 0, noFixedAmountQuote: quote, noFixedAmountSourceIndex: 0 };
  assert.equal(checkExtraction(raw, [source], 'US').noFixedAmount.url, source.url);
  const vague = 'You must show that you have sufficient funds to cover your stay.';
  const none = checkExtraction({ ...raw, noFixedAmountQuote: vague }, [{ ...source, text: vague }], 'US');
  assert.equal(none.noFixedAmount, undefined);
  assert.equal(checkExtraction({ ...raw, noFixedAmountQuote: `${quote} Invented.` }, [source], 'US').noFixedAmount, undefined);
});

test('under 6 hours a stored answer is served without re-reading', async () => {
  await aged(5);
  assert.equal((await check()).data.cached, true);
  assert.equal(extracts, 0);
});

test('after 6 hours the quotes are re-read, with no AI and nothing counted', async () => {
  await aged(7);
  const used = await siteCount();
  const again = await check();
  assert.deepEqual([extracts, aiCalls, await siteCount()], [1, 0, used]);
  assert.ok(Date.now() - Date.parse(again.data.rule.verifiedAt) < 5000);
  assert.equal(recheckNote(again.data.rule), null);
  await check();
  assert.equal(extracts, 1, 'confirmed for another 6 hours');
});

test('a quote that is gone starts a fresh search, counted for the site only', async () => {
  await aged(7);
  const used = await siteCount();
  extractText = 'This page now says something else entirely about student money and fees.';
  const again = await check();
  assert.equal(aiCalls, 1);
  assert.equal(again.data.cached, false);
  assert.equal(await siteCount(), used + 1);
});

test('a failed re-check shows the stored answer with a note and its date', async () => {
  const stored = await aged(7);
  extractText = null;
  const again = await check();
  assert.equal(again.status, 200);
  assert.equal(again.data.rule.amount, stored.amount);
  assert.match(recheckNote(again.data.rule), /^Could not re-check .* stored on .+\d\d:\d\d .+\.$/);
  await check();
  assert.equal(extracts, 1, 'not retried for an hour');
  assert.equal(aiCalls, 0);
});

test('a vanished quote with no search allowance left is shown with a plain warning', async () => {
  await aged(7);
  process.env.DAILY_AI_CAP = '0';
  try {
    extractText = 'This page now says something else entirely about student money and fees.';
    const again = await check();
    assert.match(recheckNote(again.data.rule), /no longer on the official page/);
    assert.equal(aiCalls, 0);
    resetStore();
  } finally {
    delete process.env.DAILY_AI_CAP;
  }
});

test('after 24 hours nothing stored is served', async () => {
  const rule = await aged(1);
  // Even if the store's own expiry had not removed it.
  await getStore().set(ruleKeys(CASE).shared, JSON.stringify({ ...rule, checkedAt: ago(25) }), 60);
  assert.equal((await check({ cachedOnly: true })).status, 404);
});

test('expiry rules: 24 hours, never past 31 December, re-check after 6 hours', () => {
  const at = (iso) => Date.parse(iso);
  assert.equal(expiryOf({ checkedAt: '2027-12-31T20:00:00Z' }), at('2028-01-01T00:00:00Z'));
  assert.ok(isExpired({ checkedAt: '2027-12-31T23:00:00Z' }, at('2028-01-01T00:00:01Z')));
  const rule = { checkedAt: '2027-03-01T00:00:00Z' };
  assert.ok(!needsRecheck(rule, at('2027-03-01T05:00:00Z')));
  assert.ok(needsRecheck(rule, at('2027-03-01T07:00:00Z')));
  assert.ok(!needsRecheck({ ...rule, verifiedAt: '2027-03-01T06:00:00Z' }, at('2027-03-01T07:00:00Z')));
  assert.ok(isExpired({}), 'no search time, no trust');
});

test("the browser's saved copy follows the same rules", async () => {
  const values = new Map();
  globalThis.sessionStorage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
  try {
    save({ case: CASE, rule: { purpose: CASE.purpose, checkedAt: ago(25) }, ruleToken: 't' });
    assert.deepEqual([load().rule, load().ruleToken, load().expired], [null, null, true]);
    const stored = { purpose: CASE.purpose, checkedAt: ago(7), amount: 1 };
    let sent;
    const app = globalThis.fetch;
    const answer = async (response) => {
      save({ case: CASE, rule: stored, ruleToken: 't', expired: false });
      globalThis.fetch = async (url, init) => {
        sent = JSON.parse(init.body);
        return response();
      };
      await refreshSaved();
      globalThis.fetch = app;
      return load();
    };
    assert.equal((await answer(() => reply({ error: 'none' }, 404))).rule, null);
    assert.equal(sent.cachedOnly, true, 'it never starts a search');
    assert.match(recheckNote((await answer(() => reply({}, 500))).rule), /Could not re-check/);
    assert.equal((await answer(() => reply({ case: CASE, rule: { ...stored, verifiedAt: ago(0) }, ruleToken: 'n' }))).ruleToken, 'n');
  } finally {
    delete globalThis.sessionStorage;
  }
});

test('the saved United States page is reported as giving no fixed amount, whatever the AI says', () => {
  const url = 'https://studyinthestates.dhs.gov/students/prepare/financial-ability';
  const page = { url, title: 'Financial Ability', text: readFileSync(new URL('fixtures/us-financial-ability.txt', import.meta.url), 'utf8') };
  const nothing = { found: false, currency: 'USD', components: [], cryptoStance: 'not_stated', holdingPeriodDays: 0 };
  const result = checkExtraction(nothing, [page, { url: 'https://www.ice.gov/sevis/i901', title: 'Fee', text: 'The I-901 SEVIS fee is $350 for F and M students with financial support.' }], 'US');
  assert.match(result.noFixedAmount.quote, /sufficient funds to cover tuition and living expenses/);
  assert.equal(result.noFixedAmount.updated, '2023-05-25');
  assert.ok(!result.noFixedAmount.stated);
  assert.equal(result.problems.length, 0);
  const figure = { url: 'https://travel.state.gov/x', title: 't', text: 'You must show living funds of $2,000 per month.' };
  assert.equal(checkExtraction(nothing, [page, figure], 'US').noFixedAmount, undefined, 'a possible figure means we do not say it');
});
