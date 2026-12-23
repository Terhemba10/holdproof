// Median weekly rents from state government spreadsheets. The file is fetched into
// memory, read and dropped: only the figures, the period, the source link and the
// date checked are stored. No file is written to disk and no visitor supplies a URL.
import { openWorkbook } from './xlsx.js';
import { PREFIX, getStore } from './store.js';

const DAY = 24 * 60 * 60 * 1000;
export const REFRESH_AFTER = 7 * DAY;
export const TOO_OLD_AFTER = 365 * DAY; // counted from the end of the period the figures cover
const KEEP_SECONDS = 400 * 24 * 60 * 60;
const RETRY_SECONDS = 60 * 60;
const MAX_FILE = 25 * 1024 * 1024;
export const SIZES = ['1', '2', '3'];

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthOf = (name) => MONTHS.findIndex((m) => m.startsWith(String(name).slice(0, 3).toLowerCase()));
const lastDay = (year, month) => new Date(Date.UTC(Number(year), month + 1, 0)).toISOString().slice(0, 10);
const rent = (value) => {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[,$\s]/g, ''));
  return n >= 50 && n <= 5000 ? Math.round(n) : null;
};
const official = (url) => {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !hostname.endsWith('.gov.au')) throw new Error('not an official address');
  return url;
};

async function request(url, fetcher) {
  const response = await fetcher(official(url), { headers: { 'User-Agent': 'HoldProof rent figures' }, signal: AbortSignal.timeout(240_000) });
  if (!response.ok) throw new Error(`source answered ${response.status}`);
  if (response.url) official(response.url); // after any redirect
  if (Number(response.headers.get('content-length')) > MAX_FILE) throw new Error('file too large');
  return response;
}
async function workbook(url, fetcher) {
  const bytes = Buffer.from(await (await request(url, fetcher)).arrayBuffer());
  if (bytes.length > MAX_FILE) throw new Error('file too large');
  return openWorkbook(bytes);
}
const linkOnPage = async (page, pattern, fetcher) => {
  const found = (await (await request(page, fetcher)).text()).match(pattern);
  if (!found) throw new Error('file link not found on the official page');
  return new URL(found[1], page).href;
};
// The newest file listed in an official open-data catalogue.
async function newestResource(api, namePattern, fetcher) {
  const { result } = await (await request(api, fetcher)).json();
  const dated = result.resources.flatMap((r) => {
    const m = r.name.match(namePattern);
    return m ? [{ url: r.url, end: m.groups.month ? lastDay(m.groups.year, monthOf(m.groups.month)) : lastDay(m.groups.year, Number(m.groups.number) - 1) }] : [];
  }).sort((a, b) => a.end.localeCompare(b.end));
  if (!dated.length) throw new Error('no file listed');
  return dated.at(-1);
}

// Each reader returns { period, periodEnd, areas: [{ name, sizes: { '1': [low, high] } }] }.
export function readNsw(book) {
  const rows = [...book.rows('LGA')];
  const title = rows.slice(0, 8).map((r) => r[0]).find((t) => /^Reporting period:/.test(t));
  const [, from, to, year] = title.match(/:\s*(\w+) to (\w+) (\d{4})/);
  const head = rows.findIndex((r) => r[4] === 'Dwelling Types');
  const column = (name) => rows[head].findIndex((h) => String(h).startsWith(name));
  const [q1, q3] = [column('First Quartile'), column('Third Quartile')];
  const areas = new Map();
  for (const r of rows.slice(head + 1)) {
    const size = String(r[5]).match(/^([123]) Bedrooms?$/)?.[1];
    if (r[4] !== 'Total' || !size) continue;
    let name = null;
    if (r[3] !== 'Total') name = r[3];
    else if (r[0] === 'Total' && r[1] === 'Total' && r[2] === 'Total') name = 'New South Wales (whole state)';
    else if (r[1] === 'Greater Sydney' && r[2] === 'Total') name = 'Greater Sydney (all areas)';
    const range = [rent(r[q1]), rent(r[q3])];
    if (!name || range.includes(null)) continue;
    if (!areas.has(name)) areas.set(name, {});
    areas.get(name)[size] = range;
  }
  return { period: `${from} to ${to} ${year}`, periodEnd: lastDay(year, monthOf(to)), areas: list(areas) };
}

// Victoria and South Australia give medians by dwelling type: the range runs from
// the lowest to the highest type of that size.
function add(areas, name, size, value) {
  if (value === null) return;
  if (!areas.has(name)) areas.set(name, {});
  const range = areas.get(name)[size];
  areas.get(name)[size] = range ? [Math.min(range[0], value), Math.max(range[1], value)] : [value, value];
}
const list = (areas) => {
  const whole = (n) => (/whole state/.test(n) ? 0 : /\((all|statewide)/.test(n) ? 1 : 2);
  return [...areas].map(([name, sizes]) => ({ name, sizes })).sort((a, b) => whole(a.name) - whole(b.name) || a.name.localeCompare(b.name));
};

export function readVic(book) {
  const areas = new Map();
  let end = null;
  for (const size of SIZES) {
    for (const sheet of [`${size} bedroom flat`, `${size} bedroom house`]) {
      if (!book.names.includes(sheet)) continue;
      const rows = [...book.rows(sheet)];
      const head = rows.findIndex((r) => r.includes('Median'));
      const at = rows[head].lastIndexOf('Median');
      // The quarter is named above each pair of columns.
      const label = [rows[head - 1][at], rows[head - 1][at - 1]].find((v) => /^\w{3} \d{4}$/.test(v));
      const [month, year] = label.split(' ');
      end = lastDay(year, monthOf(month));
      for (const r of rows.slice(head + 1)) {
        const name = String(r[1] ?? '').trim();
        if (!name || /total/i.test(name) || !(Number(r[at - 1]) >= 10)) continue;
        add(areas, name, size, rent(r[at]));
      }
    }
  }
  const month = MONTHS[Number(end.slice(5, 7)) - 1];
  return { period: `year ending ${month[0].toUpperCase()}${month.slice(1)} ${end.slice(0, 4)}`, periodEnd: end, areas: list(areas) };
}

export function readQld(book) {
  const areas = new Map();
  let period;
  let periodEnd;
  for (const [sheetStart, rename] of [['10 qld-rents', () => 'Queensland (whole state)'], ['7 lga-rents', (n) => n.replace(/(\s*\((C|R|S|T|Qld)\))+$/, '')]]) {
    const rows = [...book.rows(book.names.find((n) => n.trim() === sheetStart))];
    const head = rows.findIndex((r) => r.includes('Mar') && r.includes('Jun'));
    const at = rows[head].length - 1;
    const month = monthOf(rows[head][at]);
    const year = rows[head + 1][at];
    periodEnd = lastDay(year, month);
    period = `${MONTHS[month - 2][0].toUpperCase()}${MONTHS[month - 2].slice(1)} to ${MONTHS[month][0].toUpperCase()}${MONTHS[month].slice(1)} ${year}`;
    for (const r of rows.slice(head + 2)) {
      const size = String(r[3] ?? '').match(/^(?:Flat|House|Townhouse) ([123])$/)?.[1];
      if (size && r[2]) add(areas, rename(String(r[2])), size, rent(r[at]));
    }
  }
  return { period, periodEnd, areas: list(areas) };
}

export function readSa(book) {
  const rows = [...book.rows('Region')];
  const title = rows.map((r) => r[0]).find((t) => /median weekly rental/i.test(t));
  const [, from, to, year] = title.match(/\d+ (\w+) - \d+ (\w+) (\d{4})/);
  const sections = rows.findIndex((r) => r.includes('Flats/Units') && r.includes('Houses'));
  const starts = [rows[sections].indexOf('Flats/Units'), rows[sections].indexOf('Houses')];
  const names = { 'Grand Total': 'South Australia (whole state)', 'Metro Total': 'Adelaide (all metro regions)', 'Rest of State Total': 'Rest of South Australia (all)' };
  const areas = new Map();
  for (const r of rows.slice(sections + 1)) {
    const label = String(r[0] ?? '').trim();
    for (const size of SIZES) {
      for (const start of starts) {
        const count = start + (Number(size) - 1) * 2;
        if (label && Number(r[count]) >= 10) add(areas, names[label] || label, size, rent(r[count + 1]));
      }
    }
    if (label === 'Grand Total') break;
  }
  return { period: `${from} to ${to} ${year}`, periodEnd: lastDay(year, monthOf(to)), areas: list(areas) };
}

const NSW_PAGE = 'https://dcj.nsw.gov.au/about-us/families-and-communities-statistics/housing-rent-and-sales/rent-and-sales-report.html';
const QLD_PAGE = 'https://www.rta.qld.gov.au/forms-resources/rta-data-releases/median-rents-quarterly-data';

export const STATES = {
  nsw: {
    source: 'NSW Department of Communities and Justice, Rent and Sales Report',
    pageUrl: NSW_PAGE,
    measure: 'New bonds lodged. Low is the lower quartile rent, high is the upper quartile (the middle half of new rentals).',
    fileUrl: (fetcher) => linkOnPage(NSW_PAGE, /href="([^"]*rent-tables-[^"]*\.xlsx)"/i, fetcher),
    read: readNsw,
    minAreas: 50,
  },
  vic: {
    source: 'Homes Victoria, Rental Report, moving annual median rents by suburb',
    pageUrl: 'https://discover.data.vic.gov.au/dataset/rental-report-quarterly-moving-annual-rents-by-suburb-and-town',
    measure: 'Median rents of leases started in the year. Low and high are the cheaper and dearer of the flat and house medians of that size.',
    fileUrl: async (fetcher) => (await newestResource('https://discover.data.vic.gov.au/api/3/action/package_show?id=rental-report-quarterly-moving-annual-rents-by-suburb-and-town', /(?<month>Mar|Jun|Sep|Dec) (?<year>\d{4})$/, fetcher)).url,
    read: readVic,
    minAreas: 50,
  },
  qld: {
    source: 'Residential Tenancies Authority, median rents quarterly data',
    pageUrl: QLD_PAGE,
    measure: 'Median rents of new tenancies in the quarter. Low and high are the cheapest and dearest of the flat, townhouse and house medians of that size.',
    fileUrl: (fetcher) => linkOnPage(QLD_PAGE, /href="([^"]*rta-bond-statistics[^"]*\.xlsx)"/i, fetcher),
    read: readQld,
    minAreas: 20,
  },
  sa: {
    source: 'Government of South Australia, Private Rent Report',
    pageUrl: 'https://data.sa.gov.au/data/dataset/private-rent-report',
    measure: 'Median rents of bonds lodged in the quarter. Low and high are the cheaper and dearer of the flat and house medians of that size.',
    fileUrl: async (fetcher) => (await newestResource('https://data.sa.gov.au/data/api/3/action/package_show?id=private-rent-report', /(?<year>\d{4})-(?<number>\d{2})$/, fetcher)).url,
    read: readSa,
    minAreas: 8,
  },
};

export async function fetchState(state, { fetcher = fetch, now = Date.now() } = {}) {
  const spec = STATES[state];
  const fileUrl = await spec.fileUrl(fetcher);
  const data = spec.read(await workbook(fileUrl, fetcher));
  // A changed layout must fail here rather than replace good figures.
  if (data.areas.length < spec.minAreas || !data.periodEnd) throw new Error('the file did not read as expected');
  return { ...data, source: spec.source, measure: spec.measure, pageUrl: spec.pageUrl, fileUrl, checkedAt: new Date(now).toISOString() };
}

const key = (state) => `${PREFIX}rent:v1:${state}`;

/**
 * The stored figures for a state, fetched again when they are a week old. If that
 * fails, the last figures stay with their own date. Figures whose period is too
 * old are not returned at all.
 */
export async function rentsFor(state, { store = getStore(), fetcher = fetch, now = Date.now() } = {}) {
  if (!Object.hasOwn(STATES, state) || !store) return { status: 'unavailable' };
  let saved = JSON.parse((await store.get(key(state), now)) || 'null');
  if (!saved || now - Date.parse(saved.checkedAt) >= REFRESH_AFTER) {
    const [turn] = await store.addMany([`${PREFIX}rent:try:${state}`], 1, RETRY_SECONDS, now);
    if (turn === 1) {
      try {
        saved = await fetchState(state, { fetcher, now });
        await store.set(key(state), JSON.stringify(saved), KEEP_SECONDS, now);
      } catch (error) {
        console.error(`[rents] ${state} refresh failed: ${String(error.message).slice(0, 80)}`);
        if (saved) {
          saved.refreshFailed = true;
          await store.set(key(state), JSON.stringify(saved), KEEP_SECONDS, now);
        }
      }
    }
  }
  if (!saved) return { status: 'unavailable', pageUrl: STATES[state].pageUrl, source: STATES[state].source };
  if (now - Date.parse(`${saved.periodEnd}T00:00:00Z`) > TOO_OLD_AFTER) {
    const { areas, ...rest } = saved;
    return { ...rest, status: 'old' };
  }
  return { ...saved, status: 'ok' };
}
