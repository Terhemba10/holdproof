// Newer and older official figures, and monthly figures with no stated number of months.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkExtraction, findSources } from '../lib/rules.js';
import { effectiveDate, pageUpdated, toIso } from '../lib/dates.js';
import { isOfficialUrl } from '../lib/official.js';
import { figureTag, figuresNote, scopeText } from '../public/js/common.js';

// Wording as published on the French and Dutch official pages in December 2026.
const NATIONAL = { url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2231', title: 'Étudiant étranger', text: 'Vous devez pouvoir justifier de ressources au moins égales à  891,8 €  par mois.\nVérifié le 18 décembre 2026' };
const CAMPUS = { url: 'https://www.singapour.campusfrance.org/student-visa-changes', title: 'Changes', text: 'From 1 August 2026, the minimum financial resources are €877.50 per month, replacing €615.\nUpdated on: 28/07/2026' };
const OLD = { url: 'https://www.example.gouv.fr/etudiants', title: 'Old', text: 'Vous devez justifier de ressources de 615 € par mois.' };

const raw = (page, amount, quote = page.text.split('\n')[0]) => ({
  found: true, appliesToEveryone: true, currency: 'EUR', cryptoStance: 'not_stated', holdingPeriodDays: 0,
  components: [{ label: 'Living costs', amount, period: 'month', sourceIndex: 0, quote }],
});
const run = (sources, amount, date = '2026-12-22') => checkExtraction(raw(sources[0], amount), sources, 'FR', date);
const summary = (result) => result.components[0].figures.map((f) => [f.amount, f.status]);

test('Campus France counts as an official French source', () => {
  assert.ok(isOfficialUrl(CAMPUS.url, 'FR'));
  assert.ok(!isOfficialUrl('https://campusfrance.org.example.com/', 'FR'));
});

test('French dates are read', () => {
  assert.equal(toIso('1er décembre 2026'), '2026-12-01');
  assert.equal(pageUpdated(NATIONAL.text), '2026-12-18');
  assert.equal(pageUpdated('Publié le 11/03/2019 • Mis à jour le 02/12/2026'), '2026-12-02');
  assert.equal(effectiveDate('891,80 € par mois', 'Le montant est de 891,80 € à compter du 1er décembre 2026. 891,80 € par mois'), '2026-12-01');
});

test('the newest dated official figure is used and older ones are marked superseded', () => {
  for (const order of [[NATIONAL, CAMPUS, OLD], [CAMPUS, NATIONAL, OLD], [OLD, CAMPUS, NATIONAL]]) {
    const first = order[0] === NATIONAL ? 891.8 : order[0] === CAMPUS ? 877.5 : 615;
    const result = run(order, first);
    assert.equal(result.partial, true);
    assert.equal(result.perMonth, 891.8, order[0].title);
    assert.deepEqual(summary(result), [[891.8, 'used'], [877.5, 'superseded'], [615, 'superseded']]);
    assert.equal(result.components[0].url, NATIONAL.url);
  }
});

test('877.50 replaces 615 when nothing newer is found', () => {
  const result = run([OLD, CAMPUS], 615);
  assert.equal(result.perMonth, 877.5);
  assert.deepEqual(summary(result), [[877.5, 'used'], [615, 'superseded']]);
  assert.equal(figureTag(result.components[0].figures[0]), 'used, highest');
  assert.equal(figureTag(result.components[0].figures[1]), 'superseded');
});

test('a lower figure wins only with a newer "applies from" date', () => {
  const lower = { url: 'https://www.example.gouv.fr/new', title: 'n', text: 'À compter du 1er décembre 2026, ressources de 800 € par mois.' };
  const dated = run([CAMPUS, lower], 877.5);
  assert.equal(dated.perMonth, 800);
  assert.deepEqual(summary(dated), [[800, 'used'], [877.5, 'superseded']]);
  const onlyUpdated = { url: 'https://www.example.gouv.fr/new', title: 'n', text: 'Ressources de 800 € par mois.\nMis à jour le 20/12/2026' };
  assert.equal(run([CAMPUS, onlyUpdated], 877.5).perMonth, 877.5, 'a refreshed page alone does not lower the figure');
});

test('a figure that starts after the application date is not used', () => {
  const future = { url: 'https://www.example.gouv.fr/next', title: 'f', text: 'À compter du 1er janvier 2027, ressources de 950 € par mois.' };
  const result = run([CAMPUS, future], 877.5);
  assert.equal(result.perMonth, 877.5);
  assert.deepEqual(summary(result), [[877.5, 'used'], [950, 'later']]);
});

test('undated figures that differ stay a disagreement', () => {
  const a = { url: 'https://www.example.gouv.fr/a', title: 'a', text: 'Vous devez justifier de ressources de 700 € par mois.' };
  const result = run([OLD, a], 615);
  assert.deepEqual(summary(result), [[700, 'used'], [615, 'differs']]);
  assert.match(figuresNote(result.components[0].figures), /disagree/);
});

test('a proven monthly figure with unknown months is partial, never a total', () => {
  const quote = 'You must have at least € 1,130.77 per month.';
  const source = { url: 'https://ind.nl/en/required-amounts', title: 'IND', text: quote };
  const answer = { ...raw(source, 1130.77, quote), appliesToEveryone: true };
  const result = checkExtraction(answer, [source], 'NL', '2026-12-22');
  assert.deepEqual([result.found, result.partial, result.perMonth, result.amount], [false, true, 1130.77, null]);
  assert.equal(result.scope, 'shared');
  const invented = checkExtraction(raw(source, 999, quote), [source], 'NL', '2026-12-22');
  assert.deepEqual([invented.found, invented.partial, invented.components.length], [false, false, 0]);
});

test('the reason a rule is not shared is recorded and shown', () => {
  const quote = 'You must have at least € 1,130.77 per month.';
  const source = { url: 'https://ind.nl/x', title: 'IND', text: `${quote} Nationals of some countries are exempt.` };
  const result = checkExtraction(raw(source, 1130.77, quote), [source], 'NL');
  assert.equal(result.scope, 'person');
  assert.equal(result.scopeReason, 'a page we used says "Nationals"');
  assert.match(scopeText(result.scope, result.scopeReason), /says "Nationals"/);
});

test('when the AI finds nothing, the result says so', () => {
  const result = checkExtraction({ found: false, components: [], cryptoStance: 'not_stated' }, [NATIONAL], 'FR');
  assert.match(result.problems.at(-1), /did not pick out an amount/);
});

test('France gets one extra search on its public service site', async () => {
  const calls = [];
  await findSources({ destination: 'FR', nationality: 'NG', residence: 'QA', purpose: 'study', applicationDate: '2026-12-22' }, async (query, domains) => {
    calls.push(domains);
    return [];
  });
  assert.equal(calls.length, 3);
  assert.ok(calls.some((d) => d?.join() === 'service-public.gouv.fr,campusfrance.org'));
});
