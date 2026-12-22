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

export const link = (url, text) =>
  /^https:\/\//.test(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text || url) : h('span', {}, text || url);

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
    throw new Error((data?.error || 'Something went wrong. Please try again.') + hint);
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
  return `${step}… ${seconds} seconds. A new search can take up to a minute and a half.`;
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
    return JSON.parse(sessionStorage.getItem(KEY)) || {};
  } catch {
    return {};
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

export const moment = (iso) =>
  `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(/Z$/.test(iso) ? iso : `${iso}Z`))} UTC`;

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
  return h('figure', { class: 'quote' }, h('blockquote', {}, item.quote), h('figcaption', {}, link(item.url, item.title), h('span', { class: 'url' }, item.url), h('span', { class: 'date' }, dateText(item))));
}

export const supportLine = (checkedAt) =>
  `Supporting evidence, not official proof. Confirm on the official page linked here. Last checked: ${checkedAt ? moment(checkedAt) : 'not recorded'}.`;

export const scopeText = (scope) =>
  scope === 'shared'
    ? 'Shared rule: the passages we used mention no condition for a particular nationality, residence or group.'
    : 'Kept for your case: the official pages mention conditions for some nationalities, residents or groups, or we could not rule that out.';

export function ruleDetails(rule) {
  const parts = [];
  if (rule.found) {
    parts.push(h('p', { class: 'amount' }, money(rule.amount, rule.currency)));
    if (rule.lowerAmount) parts.push(h('p', {}, `Higher total shown above. With the lower figure the total would be ${money(rule.lowerAmount, rule.currency)}.`));
  } else {
    parts.push(h('p', { class: 'notice notice-warn' }, 'No official page we checked supports an amount for this case, so we are not giving one. Check the government website of your destination.'));
  }
  for (const c of rule.components || []) {
    const per = c.period === 'total' ? '' : ` per ${c.period}${c.months ? `, for ${c.months} months` : ''}`;
    if (c.figures) {
      parts.push(h('h3', {}, `${c.label}: official pages disagree`), h('p', { class: 'notice notice-warn' }, 'These official pages give different figures. Both are shown. The total above uses the higher one, so that you do not come up short.'));
      for (const f of c.figures) parts.push(h('p', { class: 'figure' }, h('strong', {}, `${money(f.amount, rule.currency)}${per}`), f.higher ? ' (higher)' : ' (lower)'), quoteBlock(f));
    } else {
      parts.push(h('h3', {}, `${c.label}: ${money(c.amount, rule.currency)}${per}`), quoteBlock(c));
    }
    if (c.monthsQuote && c.monthsQuote !== c.quote) parts.push(quoteBlock({ ...c, quote: c.monthsQuote }));
  }
  if (rule.holding?.days) parts.push(h('h3', {}, `Money must be held for ${rule.holding.days} days`), quoteBlock(rule.holding));
  if (rule.found) parts.push(h('p', { class: 'muted' }, 'This is the amount we could prove from the quotes, for one adult. Course fees, travel or dependants may be extra: read the official page.'));
  parts.push(h('h3', {}, 'Does crypto count?'));
  if (rule.crypto.stance === 'accepted') parts.push(h('p', {}, 'An official page says crypto can count.'), quoteBlock(rule.crypto));
  else if (rule.crypto.stance === 'not_accepted') parts.push(h('p', {}, 'An official page says crypto does not count.'), quoteBlock(rule.crypto));
  else parts.push(h('p', {}, 'The official pages we checked do not say crypto counts, so plan on having the money in a bank account.'));
  if (rule.problems?.length) parts.push(h('ul', { class: 'notice notice-warn' }, rule.problems.map((p) => h('li', {}, p))));
  if (rule.scope) parts.push(h('p', { class: 'muted' }, scopeText(rule.scope)));
  parts.push(h('p', { class: 'support' }, supportLine(rule.checkedAt)));
  return parts;
}
