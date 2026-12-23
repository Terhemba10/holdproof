// Places, applicant groups, yearly totals, the AI retry order, saved rules and source logos.
// Everything is mocked. No live calls.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetStore } from '../lib/store.js';
import { checkExtraction } from '../lib/rules.js';
import { candidateSentences } from '../lib/candidates.js';
import { otherGroup } from '../lib/groups.js';
import { citations } from '../lib/recheck.js';
import { generateJson } from '../lib/gemini.js';
import { RULES } from '../data/rules.js';
import { savedRule, recheckSaved, asRule, STALE_MS } from '../lib/saved.js';
import { officialSite, imageType, logoFor } from '../lib/logo.js';
import { expiryOf, needsRecheck } from '../public/js/expiry.js';
import { moment } from '../public/js/common.js';

for (const name of ['VERCEL', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'GEMINI_MODEL']) delete process.env[name];
process.env.GEMINI_API_KEY = 'fake-gm';
const realFetch = globalThis.fetch;
const realError = console.error;
console.error = () => {};
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});
beforeEach(() => resetStore());

const LONDON = '£1,570 per month (for up to 9 months) for courses in London';
const OUTSIDE = '£1,203 per month (for up to 9 months) for courses outside London';
const UK = { url: 'https://www.gov.uk/student-visa/money', title: 'Money', text: `## Money to support yourself\nYou'll need either:\n- ${LONDON}\n- ${OUTSIDE}` };
const reading = (...components) => ({ found: true, currency: 'GBP', cryptoStance: 'not_stated', holdingPeriodDays: 0, appliesToEveryone: true, components });
const part = (amount, quote, more) => ({ label: 'Living costs', amount, period: 'month', months: 9, sourceIndex: 0, quote, ...more });

test('both places are totalled, never added, and both quotes are rechecked', () => {
  for (const components of [[part(1570, LONDON)], [part(1203, OUTSIDE)], [part(1570, LONDON), part(1203, OUTSIDE)]]) {
    const rule = checkExtraction(reading(...components), [UK], 'GB', '2027-09-01', 'study');
    assert.equal(rule.amount, 14130, 'the highest is used');
    assert.deepEqual(rule.places.map((p) => [p.place, p.total]), [['London', 14130], ['Outside London', 10827]]);
    assert.equal(rule.components.length, 1);
    assert.deepEqual([...new Set(citations(rule).map((c) => c.quote))].sort(), [OUTSIDE, LONDON]);
  }
});

const CHILD = '£1,334 per month (for up to 9 months) for courses in London';

test('a figure under a child, dependant or researcher heading is not a student figure', () => {
  const page = `## Child students\nYou must have:\n${CHILD}`;
  assert.equal(otherGroup(page, CHILD, 1334), true);
  assert.equal(otherGroup('## Researchers\nYou need €2,000 per month.', 'You need €2,000 per month.', 2000), true);
  assert.equal(otherGroup('For a dependent child:\n- AUD4,449', '- AUD4,449', 4449), true);
  assert.equal(otherGroup(UK.text, LONDON, 1570), false);
  assert.equal(otherGroup('## Financial evidence for Student and Child Student applicants\nYou need £1,570 a month.', 'You need £1,570 a month.', 1570), false);
});

test('such a figure is refused, is not listed as a disagreement and is not a fallback sentence', () => {
  const kids = { url: 'https://www.gov.uk/child-study-visa', title: 'Child', text: `## Child Student visa\nYou need money to live on:\n${CHILD}` };
  const refused = checkExtraction(reading(part(1334, CHILD)), [kids], 'GB', '2027-09-01', 'study');
  assert.deepEqual([refused.found, refused.amount], [false, null]);
  const rule = checkExtraction(reading(part(1570, LONDON)), [UK, kids], 'GB', '2027-09-01', 'study');
  assert.ok(!JSON.stringify(rule).includes('1,334'));
  assert.ok(!candidateSentences([UK, kids], 'GB', 'study').some((c) => c.quote.includes('1,334')));
});

test('two readings that settle on one figure are counted once, and a 16 or 17 year old figure is left out', () => {
  const old = '£1,529 for each month of your course (up to a maximum of 9 months), if you are studying in London';
  const oldOut = '£1,171 for each month of your course (up to a maximum of 9 months), if you are studying outside London';
  const teen = '£1,334 for each month of your course (up to a maximum of 9 months), if you are studying in London';
  const guide = { url: 'https://www.gov.uk/guidance/x', title: 'g', text: `${oldOut}\n${old}\n#### If you live independently as a 16 or 17 year old\nYou need:\n- £1,023 for each month, if you are studying outside London\n${teen}` };
  const rule = checkExtraction(reading(part(1529, old), part(1570, LONDON, { sourceIndex: 1 })), [guide, UK], 'GB', '2027-09-01', 'study');
  assert.equal(rule.amount, 14130);
  assert.equal(rule.components.length, 1);
  assert.deepEqual(rule.places.map((p) => p.total), [14130, 10827]);
  assert.ok(!JSON.stringify(rule).includes('1,334'));
});

test('one sentence with the monthly figure and twelve times it gives the yearly total', () => {
  const quote = '11.904 Euro for one year - equivalent to 992 Euro per month';
  const page = { url: 'https://nairobi.diplo.de/x', title: 'Student visa', text: `Proof of funds: ${quote}` };
  const rule = checkExtraction({ ...reading({ label: 'l', amount: 992, period: 'month', sourceIndex: 0, quote }), currency: 'EUR' }, [page], 'DE', '2027-09-01', 'study');
  assert.deepEqual([rule.found, rule.amount, rule.components[0].months], [true, 11904, 12]);
});

test('a web page saying the same figure is cited instead of a PDF', () => {
  const quote = 'You must have sufficient funds of EUR 9,000 per year.';
  const pdf = { url: 'https://www.auswaertiges-amt.de/law.pdf', title: 'Student visa (PDF)', text: quote };
  const web = { url: 'https://www.auswaertiges-amt.de/visa', title: 'Student visa', text: quote };
  const raw = { ...reading({ label: 'l', amount: 9000, period: 'year', sourceIndex: 0, quote }), currency: 'EUR' };
  assert.equal(checkExtraction(raw, [pdf, web], 'DE', '2027-09-01', 'study').components[0].url, web.url);
});

test('the AI reader tries the main model, two others, then the main one again', async () => {
  const asked = [];
  const answer = { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"ok":true}' }] }] };
  const replies = [new Response('{}', { status: 404 }), new Response(JSON.stringify({ status: 'completed', steps: [] })), new Response('{}', { status: 503 }), new Response(JSON.stringify(answer))];
  globalThis.fetch = async (_url, init) => {
    asked.push(JSON.parse(init.body).model);
    return replies.shift();
  };
  assert.deepEqual(await generateJson({ system: 's', input: 'i', schema: {} }, { pause: 0 }), { ok: true });
  assert.deepEqual(asked, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']);
});

const gb = RULES.find((r) => r.id === 'gb-study');
const approved = { ...gb, status: 'approved' };
const CASE = { destination: 'GB', purpose: 'study' };
const after1 = (ms) => Date.parse(gb.checkedAt) + ms;
const pages = (text) => async (urls) => new Map(urls.map((u) => [u, text]));
const all = [gb.quote, ...gb.places.map((p) => p.quote), gb.holding.quote, gb.crypto.quote].join('\n');

test('every saved rule is complete, and only the ones the owner approved are approved', () => {
  for (const r of RULES) {
    for (const key of ['id', 'status', 'destination', 'purpose', 'appliesTo', 'url', 'quote', 'checkedAt']) assert.ok(r[key], `${r.id} ${key}`);
    assert.ok('amount' in r && 'pageDate' in r && (r.amount !== null || r.asks), r.id);
    assert.equal(r.status, r.id === 'de-study' ? 'approved' : 'pending', r.id);
  }
});

test('only an approved rule checked in the last 3 weeks is shown', async () => {
  assert.equal(await savedRule(CASE, [gb], after1(1000)), null, 'pending');
  const rule = await savedRule(CASE, [approved], after1(1000));
  assert.deepEqual(rule.places.map((p) => p.total), [14130, 10827]);
  assert.equal(await savedRule(CASE, [approved], after1(STALE_MS + 1000)), null, 'stale: live search instead');
  assert.equal(needsRecheck(rule, after1(STALE_MS)), false);
  assert.equal(expiryOf(rule), Date.parse(gb.checkedAt) + STALE_MS);
});

test('the weekly recheck renews a quote that is still there and flags one that is not', async () => {
  const week = new Date(after1(14 * 864e5));
  assert.equal((await recheckSaved(pages(all), [approved], week))[0].outcome, 'same');
  assert.ok(await savedRule(CASE, [approved], after1(STALE_MS + 1000)), 'the newer check counts');
  const [changed] = await recheckSaved(pages('The amount is now different. '.repeat(5)), [approved], week);
  assert.deepEqual([changed.outcome, changed.flagged], ['changed', true]);
  assert.equal(await savedRule(CASE, [approved], after1(15 * 864e5)), null);
  const [back] = await recheckSaved(pages(all), [approved], week);
  assert.equal(back.flagged, true, 'the flag waits for the owner');
});

test('an unreadable page renews nothing', async () => {
  const [result] = await recheckSaved(async () => new Map(), [approved], new Date(after1(14 * 864e5)));
  assert.deepEqual([result.outcome, result.lastSeen], ['unreadable', gb.checkedAt]);
});

test('an income rule and a rule with no fixed amount give no savings total', () => {
  for (const id of ['us-residence', 'us-study', 'ae-study']) assert.equal(asRule(RULES.find((r) => r.id === id), gb.checkedAt).found, false, id);
});

test('logos are fetched from official sites only, and never as SVG', async () => {
  globalThis.fetch = async () => assert.fail('no request may be made');
  assert.equal(officialSite('www.gov.uk'), true);
  for (const host of ['example.com', 'gov.uk.evil.com', '127.0.0.1', 'localhost']) assert.equal(await logoFor(host), null, host);
  assert.equal(imageType(Buffer.from('<svg xmlns="x"></svg>')), null);
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'https://example.com/i.png' } });
  assert.equal(await logoFor('www.gov.uk'), null, 'a redirect off official sites is not followed');
});

test('the checked time is shown on the reader\'s own clock with its zone', () => {
  assert.match(moment('2026-12-23T16:30:00Z', 'Asia/Qatar'), /19:30 GMT\+3/);
});
