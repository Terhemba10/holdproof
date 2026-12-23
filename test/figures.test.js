// Newer and older official figures, and monthly figures with no stated number of months.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkExtraction, findSources } from '../lib/rules.js';
import { ruleKeys } from '../lib/cache.js';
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
  assert.equal(result.scopeReason, 'a sentence about the money says "Nationals"');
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

// The live result of 22 December: a bare sentence in an undated PDF, and the national
// page returned by search as its "download as PDF" link.
const GUIDE = { url: 'https://www.usa.campusfrance.org/system/files/medias/documents/2026-08/Student%20Visa%20Guide.pdf', title: 'Guide', text: 'Monthly living expenses\nThe French government considers this threshold to be €877.50 per month.' };
const WRAPPED = 'Vous devez pouvoir justifier de ressources\nau moins égales à 891,8 €\npar mois.\nVérifié le 18 décembre 2026';
const labelled = (page, amount, quote) => ({ ...raw(page, amount, quote), components: [{ label: 'Monthly living expenses', amount, period: 'month', sourceIndex: 0, quote }] });
const guideQuote = 'The French government considers this threshold to be €877.50 per month.';

test('a bare quote is still compared, even when the other page breaks the sentence over lines', () => {
  const result = checkExtraction(labelled(GUIDE, 877.5, guideQuote), [GUIDE, { ...NATIONAL, text: WRAPPED }], 'FR', '2026-12-22');
  assert.equal(result.perMonth, 891.8);
  assert.deepEqual(summary(result), [[891.8, 'used'], [877.5, 'superseded']]);
  assert.equal(result.components[0].url, NATIONAL.url);
});

test('a recently verified page beats an undated document, even a higher one', () => {
  const lower = { ...NATIONAL, text: 'Vous devez justifier de ressources de 850 € par mois.\nVérifié le 18 décembre 2026' };
  const result = checkExtraction(labelled(GUIDE, 877.5, guideQuote), [GUIDE, lower], 'FR', '2026-12-22');
  assert.equal(result.perMonth, 850);
  assert.deepEqual(summary(result), [[850, 'used'], [877.5, 'superseded']]);
});

test("the national page's PDF download link is read as the page itself", async () => {
  const link = `https://www.service-public.gouv.fr:443/telecharger-pdf?path=${Buffer.from(NATIONAL.url).toString('base64')}`;
  const found = await findSources(
    { destination: 'FR', nationality: 'NG', residence: 'QA', purpose: 'study', applicationDate: '2026-12-22' },
    async () => [{ url: link, title: 't', text: 'cut' }],
    async (url) => `text of ${url}`,
  );
  assert.deepEqual(found.map((p) => [p.url, p.text]), [[NATIONAL.url, `text of ${NATIONAL.url}`]]);
});

const scopeOf = (sentence) => {
  const quote = 'You must have at least € 1,130.77 per month.';
  const source = { url: 'https://ind.nl/x', title: 't', text: `${quote}\n${sentence}` };
  return checkExtraction(raw(source, 1130.77, quote), [source], 'NL').scope;
};

test('wording about visas does not tie a rule to a nationality', () => {
  for (const sentence of ['You are the sponsor for a short stay (Schengen visa or visa-exempt period)', 'Nationals of Japan are exempt from the visa requirement.', 'Vous êtes dispensé du VLS-TS si vous êtes entré régulièrement en France.', 'Family situation foreign national: single']) {
    assert.equal(scopeOf(sentence), 'shared', sentence);
  }
});

test('the same words about the money still do', () => {
  for (const sentence of ['Visa-exempt nationals do not need to show these funds.', 'Citizens of Japan are exempt.', "Cette condition de ressources ne s'applique pas si vous avez réussi le concours.", 'Si vous êtes boursier : justificatif.', 'Les ressortissants algériens ont un montant différent.']) {
    assert.equal(scopeOf(sentence), 'person', sentence);
  }
});

test('rules stored before this change are no longer read', () => {
  const keys = ruleKeys({ destination: 'FR', purpose: 'study', applicationDate: '2026-12-22', nationality: 'NG', residence: 'QA' });
  assert.deepEqual(Object.values(keys), ['holdproof:rule:v4:FR:study:2026-12', 'holdproof:rule:v4:FR:study:2026-12:NG:QA']);
});
