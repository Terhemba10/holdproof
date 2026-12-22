// Every nationality and residence against saved official page text. No live calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findRule, checkExtraction } from '../lib/rules.js';
import { ruleKeys } from '../lib/cache.js';
import { COUNTRIES } from '../public/js/countries.js';

const page = (name, url) => ({ url, title: name, text: readFileSync(new URL(`fixtures/${name}.txt`, import.meta.url), 'utf8') });
const FR = page('fr-service-public', 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2231');
const NL = page('nl-amounts', 'https://ind.nl/en/required-amounts-income-requirements');
const line = (source, pattern) => source.text.split('\n').find((l) => pattern.test(l)).trim();

const CASES = [
  { destination: 'FR', source: FR, quote: line(FR, /891,8/), amount: 891.8, scope: 'person', reason: /ne s'applique pas/ },
  { destination: 'NL', source: NL, quote: line(NL, /1\.130,77/), amount: 1130.77, scope: 'shared' },
];

const answer = (c) => ({ found: true, appliesToEveryone: true, currency: 'EUR', cryptoStance: 'not_stated', holdingPeriodDays: 0, components: [{ label: 'Living costs', amount: c.amount, period: 'month', sourceIndex: 0, quote: c.quote }] });

for (const c of CASES) {
  test(`${c.destination}: every nationality and residence gets the same figure and the right scope`, async () => {
    const deps = { search: async () => [c.source], extract: async () => c.source.text, generate: async () => answer(c) };
    const wrong = [];
    for (const { code } of COUNTRIES) {
      for (const who of [{ nationality: code, residence: 'QA' }, { nationality: 'NG', residence: code }]) {
        const input = { ...who, destination: c.destination, purpose: 'study', applicationDate: '2026-12-22' };
        const rule = await findRule(input, deps);
        const keys = ruleKeys(input);
        const ok = rule.partial && rule.perMonth === c.amount && rule.scope === c.scope && keys.person.endsWith(`:${who.nationality}:${who.residence}`) && keys.shared.endsWith(`:${c.destination}:study:2026-12`);
        if (!ok) wrong.push(`${who.nationality}/${who.residence} ${rule.perMonth} ${rule.scope} ${rule.scopeReason || ''}`);
      }
    }
    assert.deepEqual(wrong, []);
    const rule = checkExtraction(answer(c), [c.source], c.destination, '2026-12-22');
    if (c.reason) assert.match(rule.scopeReason, c.reason);
  });
}

test('a stray word elsewhere on the page does not tie the rule to a nationality', () => {
  const [, nl] = CASES;
  for (const stray of ['National holidays are listed here.', 'Read about visa-exempt travel.', 'Tax exemption for partners is explained elsewhere.', 'Scholarships are listed on another page.', 'Find your national ID office.']) {
    const source = { ...nl.source, text: `${nl.source.text}\nSomething else.\n${stray}` };
    assert.equal(checkExtraction(answer(nl), [source], 'NL').scope, 'shared', stray);
  }
});

test('a money sentence naming any country keeps the rule per person', () => {
  const [, nl] = CASES;
  const wrong = [];
  for (const { code, name } of COUNTRIES) {
    if (code === 'NL') continue;
    const source = { ...nl.source, text: `${nl.source.text}\nNationals of ${name} must show € 2.000 per month.` };
    if (checkExtraction(answer(nl), [source], 'NL').scope !== 'person') wrong.push(name);
  }
  assert.deepEqual(wrong, []);
});
