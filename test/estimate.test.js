import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { openWorkbook } from '../lib/xlsx.js';
import { readNsw, readQld, readSa, readVic, rentsFor, REFRESH_AFTER } from '../lib/rents.js';
import { getStore, resetStore } from '../lib/store.js';
import { feeRange, offersEstimate, rentBudget } from '../public/js/estimate-calc.js';
import { ASK, INCOME, STATE_RULES, VISA_FEES } from '../public/js/au-figures.js';
import { isOfficialUrl } from '../lib/official.js';

// A tiny .xlsx built in memory: { 'Sheet name': [[cell, cell], ...] }.
function xlsx(sheets) {
  const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const letters = (i) => (i < 26 ? '' : letters(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
  const names = Object.keys(sheets);
  const files = {
    'xl/workbook.xml': `<workbook><sheets>${names.map((n, i) => `<sheet name="${escape(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  names.forEach((n, s) => {
    files[`xl/worksheets/sheet${s + 1}.xml`] = `<worksheet><sheetData>${sheets[n].map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
      if (v === null || v === undefined) return '';
      const ref = `${letters(c)}${r + 1}`;
      return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${escape(v)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(content));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(head, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

const book = (sheets) => openWorkbook(xlsx(sheets));
const nswRow = (lga, size, q1, median, q3, place = ['Total', 'Greater Sydney', 'Total']) => [...place, lga, 'Total', size, q1, median, q3];
const nswSheets = (extra = []) => ({ LGA: [
  ['Table 1'], ['Reporting period: July to September 2026'],
  ['Greater Metropolitan Region (GMR)', 'Greater Sydney', 'Rings', 'Local Government Area (LGA)', 'Dwelling Types', 'Number of Bedrooms', 'First Quartile Weekly Rent\n$', 'Median Weekly Rent', 'Third Quartile Weekly Rent'],
  nswRow('Total', '1 Bedroom', '500', '670', '799', ['Total', 'Total', 'Total']),
  nswRow('Sydney', '1 Bedroom', '650', '750', '880'),
  nswRow('Sydney', '2 Bedrooms', '970', '1100', '1250'),
  nswRow('Small', '1 Bedroom', '-', '-', '-'),
  ...extra,
] });

test('NSW: quartiles by area, with areas that have too few bonds left out', () => {
  const data = readNsw(book(nswSheets()));
  assert.equal(data.period, 'July to September 2026');
  assert.equal(data.periodEnd, '2026-09-30');
  assert.deepEqual(data.areas.map((a) => a.name), ['New South Wales (whole state)', 'Sydney']);
  assert.deepEqual(data.areas[1].sizes, { 1: [650, 880], 2: [970, 1250] });
});

test('Victoria: the range runs from the flat median to the house median, small counts skipped', () => {
  const sheet = (rows) => [['Moving annual median rent', null, 'Lease commenced in year ending'], ['flat', null, 'Mar 2026', 'Mar 2026', 'Jun 2026', 'Jun 2026'], [null, null, 'Count', 'Median', 'Count', 'Median'], ...rows];
  const data = readVic(book({
    '1 bedroom flat': sheet([['Inner', 'Carlton', 90, 500, 100, 520], [null, 'Tiny', 1, 300, 2, 310], [null, 'Group Total', 500, 500, 500, 500]]),
    '2 bedroom flat': sheet([['Inner', 'Carlton', 90, 640, 100, 650]]),
    '2 bedroom house': sheet([['Inner', 'Carlton', 90, 800, 100, 845]]),
  }));
  assert.equal(data.period, 'year ending June 2026');
  assert.equal(data.periodEnd, '2026-06-30');
  assert.deepEqual(data.areas, [{ name: 'Carlton', sizes: { 1: [520, 520], 2: [650, 845] } }]);
});

test('Queensland: latest column, by local government area and whole state', () => {
  const sheet = (area) => [[null, 'Contents'], [null, null, 'Area', 'Dwelling', 'Mar', 'Jun', 'Sep'], [null, null, null, null, 2026, 2026, 2026], [null, null, area, 'Flat 2', 600, 640, 665], [null, null, area, 'House 2', 500, 540, 550], [null, null, area, 'All dwellings', 1, 1, 999]];
  const data = readQld(book({ '10 qld-rents': sheet('Queensland'), '7 lga-rents ': sheet('Brisbane (C)') }));
  assert.equal(data.period, 'July to September 2026');
  assert.equal(data.periodEnd, '2026-09-30');
  assert.deepEqual(data.areas, [{ name: 'Queensland (whole state)', sizes: { 2: [550, 665] } }, { name: 'Brisbane', sizes: { 2: [550, 665] } }]);
});

test('South Australia: flat and house medians by region, "*" counts skipped', () => {
  const data = readSa(book({ Region: [
    ['Regions: number of bonds lodged and median weekly rental, 1 April - 30 June 2026, South Australia'],
    [null, 'Flats/Units', null, null, null, null, null, 'Houses'],
    ['Row Labels', 'Count', 'Median', 'Count', 'Median', 'Count', 'Median', 'Count', 'Median'],
    ['Metro'],
    ['Northern Adelaide', 70, 355, 275, 472.5, '*', 502, 55, 274.5],
    ['Grand Total', 2215, 410, 2245, 500, 590, 600, 270, 530],
  ] }));
  assert.equal(data.periodEnd, '2026-06-30');
  assert.deepEqual(data.areas, [
    { name: 'South Australia (whole state)', sizes: { 1: [410, 530], 2: [500, 500], 3: [600, 600] } },
    { name: 'Northern Adelaide', sizes: { 1: [275, 355], 2: [473, 473] } },
  ]);
});

// A stand-in for the NSW site: its report page, then the spreadsheet.
function site(extra, { fail = false } = {}) {
  const calls = [];
  const bytes = xlsx(nswSheets(extra));
  const fetcher = async (url) => {
    calls.push(url);
    if (fail) return { ok: false, status: 503, headers: new Headers() };
    return url.endsWith('.xlsx')
      ? { ok: true, headers: new Headers(), arrayBuffer: async () => bytes }
      : { ok: true, headers: new Headers(), text: async () => '<a href="/files/rent-tables-september-2026-quarter.xlsx">Rent tables</a>' };
  };
  return { fetcher, calls };
}
const many = Array.from({ length: 60 }, (_, i) => nswRow(`Area ${i}`, '1 Bedroom', '400', '450', '500'));
const NOW = Date.parse('2026-12-23T00:00:00Z');

beforeEach(resetStore);

test('figures are fetched once, then served from storage for a week', async () => {
  const { fetcher, calls } = site(many);
  const first = await rentsFor('nsw', { fetcher, now: NOW });
  assert.equal(first.status, 'ok');
  assert.equal(first.pageUrl.startsWith('https://dcj.nsw.gov.au/'), true);
  assert.equal(first.checkedAt, new Date(NOW).toISOString());
  await rentsFor('nsw', { fetcher, now: NOW + REFRESH_AFTER - 1000 });
  assert.equal(calls.length, 2);
  await rentsFor('nsw', { fetcher, now: NOW + REFRESH_AFTER });
  assert.equal(calls.length, 4);
});

test('only the figures, period, links and date checked are stored', async () => {
  await rentsFor('nsw', { fetcher: site(many).fetcher, now: NOW });
  const stored = JSON.parse(await getStore().get('holdproof:rent:v1:nsw', NOW));
  assert.deepEqual(Object.keys(stored).sort(), ['areas', 'checkedAt', 'fileUrl', 'measure', 'pageUrl', 'period', 'periodEnd', 'source']);
});

test('a failed refresh keeps the last figures with their date, and waits before trying again', async () => {
  await rentsFor('nsw', { fetcher: site(many).fetcher, now: NOW });
  const down = site(many, { fail: true });
  const later = await rentsFor('nsw', { fetcher: down.fetcher, now: NOW + REFRESH_AFTER });
  assert.equal(later.status, 'ok');
  assert.equal(later.refreshFailed, true);
  assert.equal(later.checkedAt, new Date(NOW).toISOString());
  await rentsFor('nsw', { fetcher: down.fetcher, now: NOW + REFRESH_AFTER + 60_000 });
  assert.equal(down.calls.length, 1);
});

test('a file that no longer reads as expected does not replace good figures', async () => {
  await rentsFor('nsw', { fetcher: site(many).fetcher, now: NOW });
  const changed = await rentsFor('nsw', { fetcher: site([]).fetcher, now: NOW + REFRESH_AFTER });
  assert.equal(changed.areas.length > 50, true);
  assert.equal(changed.refreshFailed, true);
});

test('figures for a period more than a year old are hidden', async () => {
  await rentsFor('nsw', { fetcher: site(many).fetcher, now: NOW });
  const old = await rentsFor('nsw', { fetcher: site(many, { fail: true }).fetcher, now: Date.parse('2027-10-05T00:00:00Z') });
  assert.equal(old.status, 'old');
  assert.equal(old.areas, undefined);
  assert.equal(old.period, 'July to September 2026');
});

test('with nothing stored and the source down, no figure is shown', async () => {
  const result = await rentsFor('nsw', { fetcher: site([], { fail: true }).fetcher, now: NOW });
  assert.equal(result.status, 'unavailable');
  assert.equal(result.areas, undefined);
  assert.equal((await rentsFor('nowhere')).status, 'unavailable');
});

test('a file link that leaves government sites is refused', async () => {
  const fetcher = async () => ({ ok: true, headers: new Headers(), text: async () => '<a href="https://example.com/rent-tables-x.xlsx">x</a>' });
  assert.equal((await rentsFor('nsw', { fetcher, now: NOW })).status, 'unavailable');
});

test('upfront rent costs follow each state’s limits', () => {
  assert.deepEqual(rentBudget('nsw', [500, 800]).low, { weekly: 500, bond: 2000, advance: 1000, later: 0, total: 3000 });
  // South Australia allows 6 weeks of bond above AUD 800.
  assert.equal(rentBudget('sa', [800, 900]).low.bond, 3200);
  assert.equal(rentBudget('sa', [800, 900]).high.bond, 5400);
  // Victoria: one month of bond; 14 days to one month in advance.
  const vic = rentBudget('vic', [600, 1000]);
  assert.equal(vic.low.total, 2600 + 1200);
  assert.equal(vic.high.total, 4333 + 4333);
  assert.equal(vic.overLimit, true);
  assert.equal(rentBudget('nt', [500, 500]).high.advance, 0);
  assert.equal(rentBudget('nsw', [600, 600], 2).low.later, 5200);
});

test('an estimate is offered only for Australia, outside study, with no official rule', () => {
  const none = { found: false, partial: false };
  for (const purpose of ['rent', 'visit', 'work', 'sponsorship', 'residence']) assert.equal(offersEstimate({ destination: 'AU', purpose }, none), true);
  assert.equal(offersEstimate({ destination: 'AU', purpose: 'study' }, none), false);
  assert.equal(offersEstimate({ destination: 'DE', purpose: 'rent' }, none), false);
  assert.equal(offersEstimate({ destination: 'AU', purpose: 'rent' }, { found: true }), false);
  assert.equal(offersEstimate({ destination: 'AU', purpose: 'rent' }, { found: false, partial: true }), false);
});

test('every figure has an official source, and a salary threshold is never a cost', () => {
  for (const state of Object.values(STATE_RULES)) for (const url of state.pages) assert.equal(isOfficialUrl(url, 'AU'), true, url);
  for (const income of Object.values(INCOME)) if (income.source) assert.equal(isOfficialUrl(income.source.url, 'AU'), true);
  assert.deepEqual(feeRange('work'), [4015, 6140]);
  assert.deepEqual(feeRange('residence'), [630, 6140]);
  for (const [purpose, fees] of Object.entries(VISA_FEES)) {
    assert.equal(ASK[purpose].length > 0, true);
    assert.equal(fees.some((f) => [79423, 146576].includes(f.amount)), false);
  }
});

test('the estimate never reaches the report, holdings or readiness check', () => {
  for (const file of ['public/js/report.js', 'public/js/holdings.js', 'api/readiness.js', 'lib/report.js', 'lib/calc.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /estimate|au-figures|rents\.js/i, file);
  }
  assert.doesNotMatch(readFileSync(new URL('../public/js/estimate.js', import.meta.url), 'utf8'), /balance|ruleToken|save\(/);
});
