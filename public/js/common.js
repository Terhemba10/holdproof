import { noRuleText, forText } from './purposes.js';
import { INCOME_NOTE, isIncomeRule } from './reason.js';
import { isExpired, needsRecheck } from './expiry.js';
import { countryName, PURPOSES } from './countries.js';

/** Build DOM nodes. Text always goes in as text, never as HTML. */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** A coin amount short enough for one line. For display only: sums use the full value. */
export function shortAmount(n) {
  if (!n) return '';
  const size = Math.abs(n);
  if (size >= 1e9) return n.toLocaleString('en', { notation: 'compact', maximumFractionDigits: 2 });
  if (size >= 1000) return n.toLocaleString('en', { maximumFractionDigits: 2 });
  if (size >= 1) return n.toLocaleString('en', { maximumFractionDigits: 4 });
  if (size < 1e-8) return '<0.00000001';
  return n.toLocaleString('en', { maximumSignificantDigits: 4 });
}

/** A value in US dollars. A tiny one is not shown as nothing. */
export const usdValue = (n) => (n > 0 && n < 0.005 ? 'under USD 0.01' : money(n, 'USD'));

/** Every token that was left out, with why. Long lists start closed and open for printing. */
export function notCountedList({ notCounted = [], unlisted = 0 }) {
  const total = notCounted.length + unlisted;
  if (!total) return null;
  const box = h('details', { class: 'not-counted', open: total <= 10 },
    h('summary', {}, `Not counted (${total.toLocaleString('en')})`),
    h('p', { class: 'muted' }, 'These are not in the total.'),
    h('ul', {}, notCounted.map((t) => h('li', {},
      h('strong', {}, t.symbol), ` ${[t.name, t.chain.replace('-wallet', '')].filter((x) => x && x !== t.symbol).join(' · ')}`,
      h('span', { class: 'block muted' }, `${shortAmount(t.amount)} held. ${t.reason}.`),
    ))),
    unlisted ? h('p', { class: 'muted' }, `${unlisted.toLocaleString('en')} more are not listed here. None of them are counted.`) : null,
  );
  globalThis.addEventListener?.('beforeprint', () => box.setAttribute('open', ''));
  return box;
}

/** Which networks were read. A failure is said, never shown as an empty balance. */
export function networkNotes({ checked = [], failed = [], removed = 0, unsupported }) {
  return [
    unsupported ? h('p', { class: 'muted' }, `Your wallet's network (chain ${unsupported}) is not one we can read.`) : null,
    removed ? h('p', { class: 'muted' }, `False entries removed: ${removed}. These tokens also show on an empty address.`) : null,
    checked.length ? h('p', { class: 'muted' }, `Networks checked: ${checked.join(', ')}.`) : null,
    failed.length ? h('p', { class: 'notice notice-error', role: 'status' }, `Could not be read: ${failed.join(', ')}. Anything held there is not in the total.`) : null,
  ];
}

export const link = (url, text) =>
  /^https:\/\//.test(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text || url) : h('span', {}, text || url);

const siteName = (url) => new URL(url).hostname.replace(/^www\./, '');

/** A government building, shown when a site's logo cannot be loaded. */
function buildingIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'source-logo');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M12 2 2 7v2h20V7L12 2ZM4 11v7h3v-7H4Zm6.5 0v7h3v-7h-3ZM17 11v7h3v-7h-3ZM2 20v2h20v-2H2Z');
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

/** A source: the site's logo and an arrow. No address or page title is written out. */
export function sourceLink(url) {
  if (!/^https:\/\//.test(url)) return null;
  const host = new URL(url).hostname;
  const logo = h('img', { src: `/api/logo?site=${encodeURIComponent(host)}`, alt: '', class: 'source-logo', width: '24', height: '24' });
  logo.addEventListener('error', () => logo.replaceWith(buildingIcon(), h('span', { class: 'source-name' }, siteName(url))));
  return h('a', { class: 'source-link', href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Open the official page on ${siteName(url)} in a new tab` }, logo, h('span', { class: 'source-arrow', 'aria-hidden': 'true' }, '↗'));
}

export async function api(path, body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('We could not reach the server. Check your connection and try again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const hint = data?.resetsAt ? ` ${localReset(data.resetsAt)}` : '';
    throw Object.assign(new Error((data?.error || 'Something went wrong. Please try again.') + hint), { status: response.status });
  }
  return data;
}

/** The reset time on the visitor's own clock. */
export function localReset(iso, timeZone) {
  const when = new Intl.DateTimeFormat('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso));
  return `On your clock that is ${when.replace(' at ', ' ')}.`;
}

/** What is probably happening after this many seconds. It is timed, not reported by the server. */
export function progressText(seconds) {
  const step =
    seconds < 4
      ? 'Looking for a recent answer'
      : seconds < 12
        ? 'Searching official government pages'
        : seconds < 40
          ? 'Reading the pages and checking each quote'
          : 'Still working: the AI service is slow just now';
  return `${step}… ${seconds} seconds. A new search can take up to two minutes.`;
}

export function loading(target, text) {
  target.replaceChildren(h('div', { class: 'notice notice-loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), h('span', {}, text)));
}

export function fail(target, message) {
  target.replaceChildren(h('p', { class: 'notice notice-error', role: 'alert' }, message));
}

export function empty(title, text, action) {
  return h('div', { class: 'empty' }, h('h3', {}, title), h('p', {}, text), action);
}

// Kept for this tab only. API keys are never put here.
const KEY = 'holdproof';
export function load() {
  try {
    const state = JSON.parse(sessionStorage.getItem(KEY)) || {};
    // The saved copy lives no longer than the server's stored answer.
    // Also dropped: a copy from before rules were kept to their own purpose.
    if (state.rule && (isExpired(state.rule) || state.rule.purpose !== state.case?.purpose)) Object.assign(state, { rule: null, ruleToken: null, expired: true });
    return state;
  } catch {
    return {};
  }
}
/** Ask the server to confirm a saved rule that is more than 6 hours old. Never starts a search. */
export async function refreshSaved() {
  const { case: input, rule } = load();
  if (!rule || !needsRecheck(rule)) return;
  try {
    const data = await api('rule', { ...input, cachedOnly: true });
    save({ case: data.case, rule: data.rule, ruleToken: data.ruleToken, expired: false });
  } catch (error) {
    if (error.status === 404 || error.status === 400) save({ rule: null, ruleToken: null, expired: true });
    else save({ rule: { ...rule, recheckFailedAt: new Date().toISOString() } });
  }
}
export function save(patch) {
  const next = { ...load(), ...patch };
  sessionStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function money(amount, currency) {
  if (amount === null || amount === undefined) return 'Not available';
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount);
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}

export const inCurrency = (usd, currency, rates) => {
  const rate = currency === 'USD' ? 1 : Number(rates?.[currency]);
  return rate > 0 ? usd * rate : null;
};

export function day(iso) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));
}

/** A time on the visitor's own clock, with the time zone named. */
export const moment = (iso, timeZone) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short', timeZone }).format(new Date(/Z$/.test(iso) ? iso : `${iso}Z`));

export function caseText(c) {
  return `${PURPOSES[c.purpose]} in ${countryName(c.destination)}. ${countryName(c.nationality)} national living in ${countryName(c.residence)}. Applying ${day(c.applicationDate)}.`;
}

export function facts(rows) {
  return h('dl', { class: 'facts' }, rows.filter(Boolean).map(([term, value]) => h('div', {}, h('dt', {}, term), h('dd', {}, value))));
}

/** Only dates read from the official page are shown. */
export function dateText(item) {
  // Answers stored before dates were read say so, rather than claim the page has none.
  if (item.effective === undefined && item.updated === undefined) return 'Date not read in this stored answer';
  const parts = [];
  if (item.effective) parts.push(`Applies from ${day(item.effective)}`);
  if (item.updated) parts.push(`Page last updated ${day(item.updated)}`);
  return parts.join('. ') || 'No date on the page';
}

export function quoteBlock(item) {
  return h('figure', { class: 'quote' }, h('blockquote', {}, item.quote), h('figcaption', {}, sourceLink(item.url), h('span', { class: 'date' }, dateText(item))));
}

export const supportLine = (checkedAt) =>
  `Supporting evidence, not official proof. Confirm on the official page linked here. Last checked: ${checkedAt ? moment(checkedAt) : 'not recorded'}.`;

export const scopeText = (scope, reason) =>
  scope === 'shared'
    ? 'Shared rule: the passages we used mention no condition for a particular nationality, residence or group.'
    : `Kept for your nationality and residence: ${reason || 'we could not rule out a condition for some nationalities, residents or groups'}.`;

const TAGS = { used: 'used', superseded: 'superseded', later: 'applies after your date', differs: 'also published' };
export const figureTag = (f) => `${TAGS[f.status]}${f.higher ? ', highest' : ''}`;

export const figuresNote = (figures) =>
  figures.some((f) => f.status === 'differs')
    ? 'These official pages disagree and their dates do not settle it. All are shown. The figure marked "used" is the one in our total.'
    : 'The figure marked "used" goes by the dates on the official pages. The others are shown so you can check.';

export function recheckNote(rule) {
  if (rule.changed) return `A quote is no longer on the official page and we could not search again just now. This is the answer stored on ${moment(rule.checkedAt)}. Check the page before you rely on it.`;
  if (rule.recheckFailedAt) return `Could not re-check the official pages just now. This is the answer stored on ${moment(rule.checkedAt)}.`;
  return null;
}

/** The most recent date the cited page gives for itself. */
const pageDate = (rule, items) => (rule.saved ? rule.saved.pageDate : items.map((i) => i.updated || i.effective).find(Boolean));

/** An income figure is always named as income. */
export const incomeAmount = (rule) =>
  `${money(rule.components[0].amount, rule.currency)} income a ${rule.components[0].period === 'month' ? 'month' : 'year'}`;

/** Amount, who it applies to, source, page date and when it was checked. */
function ruleSummary(rule) {
  const items = [...(rule.components || []), rule.noFixedAmount].filter((i) => i?.url);
  if (!items.length) return null;
  const per = (p) => (p.total === null ? `${money(p.amount, rule.currency)} a month` : money(p.total, rule.currency));
  let amount = 'Not confirmed';
  if (isIncomeRule(rule)) amount = incomeAmount(rule);
  else if (rule.places) amount = h('ul', { class: 'places' }, rule.places.map((p) => h('li', {}, `${p.place}: `, h('strong', {}, per(p)))));
  else if (rule.found) amount = money(rule.amount, rule.currency);
  else if (rule.perMonth) amount = `${money(rule.perMonth, rule.currency)} a month`;
  else if (rule.noFixedAmount) amount = 'No fixed amount';
  const sources = [...new Map(items.map((i) => [i.url, i])).keys()];
  const date = pageDate(rule, items);
  const checked = rule.verifiedAt || rule.checkedAt;
  return facts([
    ['Amount', amount],
    rule.places && !isIncomeRule(rule) ? ['Which line', 'Use the one that applies to you. They are not added together; our sum uses the highest.'] : null,
    rule.saved?.asks ? ['Asked instead', rule.saved.asks] : null,
    ['Applies to', rule.saved ? rule.saved.appliesTo : 'One adult applicant with no dependants, for the case above.'],
    ['Source', h('span', { class: 'sources' }, sources.map(sourceLink))],
    ['Page date', date ? day(date) : 'Not stated'],
    ['Checked', checked ? moment(checked) : 'Not recorded'],
  ]);
}

export function ruleDetails(rule) {
  const parts = [h('p', { class: `badge ${rule.saved ? 'badge-ok' : 'badge-warn'}` }, rule.saved ? 'Verified saved rule' : 'Not yet verified')];
  const summary = ruleSummary(rule);
  if (rule.purpose) parts.splice(1, 0, h('p', { class: 'route' }, forText(rule)));
  if (summary) parts.push(summary);
  if (recheckNote(rule)) parts.push(h('p', { class: 'notice notice-warn', role: 'status' }, recheckNote(rule)));
  if (isIncomeRule(rule)) {
    parts.push(h('p', { class: 'notice notice-warn' }, `${INCOME_NOTE}. We do not compare it with your balances.`));
    if (rule.savingsRoute) parts.push(h('h3', {}, 'The official page also gives a savings route'), quoteBlock(rule.savingsRoute));
  } else if (rule.found) {
    if (!summary) parts.push(h('p', { class: 'amount' }, money(rule.amount, rule.currency)));
    if (rule.lowerAmount) parts.push(h('p', {}, `With the lowest figure the pages publish, the total would be ${money(rule.lowerAmount, rule.currency)}.`));
  } else if (rule.partial) {
    if (rule.perMonth && !summary) parts.push(h('p', { class: 'amount' }, `${money(rule.perMonth, rule.currency)} a month`));
    parts.push(h('p', { class: 'notice notice-warn' }, 'The official page gives a monthly figure, but we could not confirm how many months of it you must show. We give no total: check the official page.'));
  } else if (rule.noFixedAmount) {
    const lead = rule.saved
      ? 'There is no fixed amount for this case. The official page says:'
      : rule.noFixedAmount.stated
      ? 'There is no single fixed official amount for this case, so we give none. The official page says:'
      : 'We found no fixed amount on the official pages we read, so we give none. They say what your money must cover:';
    parts.push(h('p', { class: 'notice notice-warn' }, lead), quoteBlock(rule.noFixedAmount));
  } else if (rule.candidates?.length) {
    parts.push(h('p', { class: 'notice notice-warn' }, 'We could not confirm which figure applies to your case, so we give no total. These sentences are on official pages, word for word:'), ...rule.candidates.map((c) => quoteBlock(c)));
  } else {
    parts.push(h('p', { class: 'notice notice-warn' }, noRuleText(rule.purpose, rule.destination)));
  }
  for (const c of rule.components || []) {
    const per = c.period === 'total' ? '' : ` per ${c.period}${c.months ? `, for ${c.months} months` : ''}`;
    // With no total, the single monthly figure is already at the top. It is not written again.
    const atTop = Boolean(summary && rule.partial && rule.components.length === 1);
    if (c.figures && !c.places) {
      parts.push(h('h3', {}, `${c.label}: official pages give different figures`), h('p', { class: 'notice notice-warn' }, figuresNote(c.figures)));
      for (const f of c.figures) parts.push(h('p', { class: 'figure' }, h('strong', {}, atTop && f.status === 'used' ? 'The figure above' : `${money(f.amount, rule.currency)}${per}`), ` (${figureTag(f)})`), quoteBlock(f));
    } else if (!c.places) {
      parts.push(h('h3', {}, atTop ? c.label : `${c.label}: ${money(c.amount, rule.currency)}${per}`), quoteBlock(c));
    }
    // Each place has its own figure and quote. The same quote is never shown twice.
    for (const p of c.places || []) {
      parts.push(h('h3', {}, `${p.place}: ${money(p.amount, rule.currency)}${per}`));
      if (!p.figures) parts.push(quoteBlock(p));
      else {
        parts.push(h('p', { class: 'notice notice-warn' }, figuresNote(p.figures)));
        for (const f of p.figures) parts.push(h('p', { class: 'figure' }, h('strong', {}, `${money(f.amount, rule.currency)}${per}`), ` (${figureTag(f)})`), quoteBlock(f));
      }
    }
    if (c.monthsQuote && c.monthsQuote !== c.quote) parts.push(quoteBlock({ ...c, ...c.monthsFrom, quote: c.monthsQuote }));
  }
  if (rule.holding?.days) parts.push(h('h3', {}, `Money must be held for ${rule.holding.days} days`), quoteBlock(rule.holding));
  if (rule.found) parts.push(h('p', { class: 'muted' }, 'This is the amount we could prove from the quotes, for one adult. Course fees, travel or dependants may be extra: read the official page.'));
  parts.push(h('h3', {}, 'Does crypto count?'));
  if (rule.crypto.stance === 'accepted') parts.push(h('p', {}, 'An official page says crypto can count.'), quoteBlock(rule.crypto));
  else if (rule.crypto.stance === 'not_accepted') parts.push(h('p', {}, 'An official page says crypto does not count.'), quoteBlock(rule.crypto));
  else parts.push(h('p', {}, 'The official pages we checked do not say crypto counts, so plan on having the money in a bank account.'));
  // The months caveat is already shown above a monthly figure.
  if (rule.problems?.length && !rule.partial && (rule.found || rule.noFixedAmount || rule.candidates?.length)) parts.push(h('ul', { class: 'notice notice-warn' }, rule.problems.map((p) => h('li', {}, p))));
  if (!rule.saved && rule.scope && (rule.found || rule.partial)) parts.push(h('p', { class: 'muted' }, scopeText(rule.scope, rule.scopeReason)));
  parts.push(h('p', { class: 'support' }, supportLine(rule.verifiedAt || rule.checkedAt)));
  return parts;
}
