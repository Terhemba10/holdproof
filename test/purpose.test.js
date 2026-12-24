// Each purpose shows only figures written for it. Saved copies of pages: no live search or AI call.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { findRule } from '../lib/rules.js';
import { candidateSentences } from '../lib/candidates.js';
import { searchDomains } from '../lib/official.js';
import { searchQueries, pageFits } from '../lib/purpose.js';
import { savedRule, asRule } from '../lib/saved.js';
import { ruleKeys } from '../lib/cache.js';
import { RULES } from '../data/rules.js';
import { PURPOSES } from '../public/js/countries.js';
import { noRuleText, forText } from '../public/js/purposes.js';
import { noResultReason } from '../public/js/reason.js';

const saved = JSON.parse(readFileSync(new URL('fixtures/au-pages.json', import.meta.url), 'utf8'));
const ALL = Object.keys(PURPOSES);
const OTHERS = ALL.filter((p) => p !== 'study');
const CASE = { nationality: 'BF', residence: 'BF', destination: 'AU', applicationDate: '2027-03-01' };
const STUDENT_SENTENCE = 'From 1 October 2023, student visa applicants will need to show they have a minimum of AU$24,505 in savings to cover annual living costs.';

const reading = (amount, quote, sourceIndex = 0) => ({ found: true, appliesToEveryone: true, currency: 'AUD', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'Funds', amount, period: 'total', sourceIndex, quote }] });
const run = (purpose, pages, answer) => findRule({ ...CASE, purpose }, { search: async () => pages, extract: async () => '', generate: async () => answer });
/** Everything a visitor could be shown as money: not the list of pages looked at. */
const shown = ({ searched, ...rule }) => JSON.stringify(rule);

test('the saved student sentence is used for study and never appears under another purpose', async () => {
  assert.ok(saved.news.text.includes('24,505'));
  const study = await run('study', [saved.news], reading(24505, STUDENT_SENTENCE));
  assert.equal(study.amount, 24505);
  assert.equal(study.purpose, 'study');
  for (const purpose of OTHERS) {
    // Even an AI reader that hands it over is refused.
    const rule = await run(purpose, [saved.news, saved.law], reading(24505, STUDENT_SENTENCE));
    assert.equal(rule.found, false, purpose);
    assert.doesNotMatch(shown(rule), /24,?505|29,?710|student/i, purpose);
    assert.deepEqual(candidateSentences([saved.news, saved.law], 'AU', purpose), [], purpose);
  }
});

test('a student sentence on a general page is refused too', async () => {
  const mixed = { url: 'https://immi.homeaffairs.gov.au/visas', title: 'Visas', text: `## Visitor, work, rent, family sponsor and permanent residency\n${STUDENT_SENTENCE}` };
  for (const purpose of OTHERS) {
    const rule = await run(purpose, [mixed], reading(24505, STUDENT_SENTENCE));
    assert.doesNotMatch(shown(rule), /24,?505/, purpose);
  }
});

const OWN = {
  study: ['Student visa', 'Student visa applicants must show funds of AUD 10,001 for living costs.'],
  work: ['Skilled work visa', 'Skilled workers must have a minimum salary of AUD 10,002 per year.'],
  visit: ['Visitor visa', 'Visitors must show they have funds of AUD 10,003 for their visit.'],
  rent: ['Renting a home', 'Tenants must show an income of at least AUD 10,004 to rent the home.'],
  sponsorship: ['Family sponsorship', 'A sponsor must have a minimum income of AUD 10,005 to sponsor a relative.'],
  residence: ['Permanent residency', 'Applicants for permanent residency must have funds of AUD 10,006 to settle.'],
};

test('each of the six purposes shows its own figure and none of the others', async () => {
  for (const purpose of ALL) {
    for (const [about, [title, sentence]] of Object.entries(OWN)) {
      const amount = Number(sentence.match(/10,00\d/)[0].replace(',', ''));
      const page = { url: 'https://immi.homeaffairs.gov.au/page', title, text: sentence };
      const rule = await run(purpose, [page], reading(amount, sentence));
      // A salary or an income is shown for its own purpose, but flagged and given no total.
      const income = ['work', 'rent', 'sponsorship'].includes(about);
      assert.equal(rule.found, purpose === about && !income, `${about} figure in a ${purpose} check`);
      assert.equal(rule.income === true, purpose === about && income, `${about} income flag in a ${purpose} check`);
    }
  }
});

test('debate, factsheets and fees are not money rules', async () => {
  assert.equal(pageFits(saved.rentInquiry, 'rent'), false);
  for (const purpose of ['rent', 'residence']) assert.deepEqual(candidateSentences([saved.rentInquiry, saved.business], 'AU', purpose), []);
  const fee = 'Visitors must pay a visa fee of AUD 200 from their funds.';
  const rule = await run('visit', [{ url: 'https://immi.homeaffairs.gov.au/v', title: 'Visitor visa', text: fee }], reading(200, fee));
  assert.equal(rule.found, false);
});

test('each purpose searches with its own words, on government sites only', async () => {
  const seen = new Set();
  for (const purpose of ALL) {
    const asked = [];
    await findRule({ ...CASE, purpose }, { search: async (query, domains) => (asked.push([query, domains]), []), extract: async () => '' });
    assert.equal(asked.length >= 2, true);
    for (const [query, domains] of asked) {
      assert.ok(domains.every((d) => d.endsWith('.au')), query);
      if (purpose !== 'study') assert.doesNotMatch(`${query} ${domains}`, /stud/i);
    }
    seen.add(searchQueries(purpose, 'Australia', 'x', '2027').join());
  }
  assert.equal(seen.size, 6);
  assert.ok(searchDomains('AU', 'rent').includes('gov.au'));
});

test('with no rule, each purpose says so plainly', async () => {
  for (const purpose of ALL) {
    const rule = await run(purpose, [], null);
    assert.equal(rule.purpose, purpose);
    assert.equal(rule.amount, null);
    assert.match(noResultReason({ rule, result: { verdict: 'no_rule' } }), /We found no official government money rule for .* Australia/);
  }
  assert.match(noRuleText('rent', 'AU'), /renting a home in Australia.*landlord or agent may set their own/);
  assert.match(noRuleText('work', 'AU'), /employer may set their own/);
  assert.match(noRuleText('sponsorship', 'AU'), /may set their own/);
  assert.doesNotMatch(noRuleText('visit', 'AU'), /may set|\d/);
});

test('saved and stored rules stay with their purpose, and older stored answers are dropped', async () => {
  for (const purpose of OTHERS) assert.equal(await savedRule({ destination: 'DE', purpose }, RULES, Date.parse('2026-12-24')), null);
  const entry = RULES.find((r) => r.id === 'de-study');
  const rule = asRule(entry, entry.checkedAt);
  assert.match(forText(rule), /^For: Study\. Visa for studying/);
  for (const purpose of ALL) assert.match(ruleKeys({ ...CASE, purpose }).shared, new RegExp(`rule:v5:AU:${purpose}:`));
});
