// The saved rules in data/rules.js: whether one may be shown as verified, and the weekly recheck.
import { RULES } from '../data/rules.js';
import { getStore, PREFIX } from './store.js';
import { normalise, quoteOnPage } from './quotes.js';

export const STALE_MS = 21 * 24 * 3600e3;
const KEEP_SECONDS = 90 * 24 * 3600;
const keyOf = (id) => `${PREFIX}saved:${id}`;

/** What the weekly recheck last recorded. Never throws: nothing recorded is the safe reading. */
async function readStates(rules) {
  try {
    const values = (await getStore()?.getMany(rules.map((r) => keyOf(r.id)))) || [];
    return rules.map((_, i) => (values[i] ? JSON.parse(values[i]) : {}));
  } catch {
    return rules.map(() => ({}));
  }
}

/** The newest of the hand check and the last recheck that found every quote. */
const lastSeen = (entry, state) => (state.checkedAt > entry.checkedAt ? state.checkedAt : entry.checkedAt);
const isFlagged = (entry, state) => Boolean(state.flaggedAt && state.flaggedAt > entry.checkedAt);

export function mayShow(entry, state, now = Date.now()) {
  return entry.status === 'approved' && !isFlagged(entry, state) && now - Date.parse(lastSeen(entry, state)) <= STALE_MS;
}

/** A saved entry in the shape of a researched rule, so the sums and pages treat both alike. */
export function asRule(entry, checkedAt) {
  const page = { url: entry.url, title: entry.title, effective: null, updated: entry.pageDate };
  const cite = (item) => ({ quote: item.quote, url: item.url || entry.url, title: item.title || entry.title, effective: null, updated: item.url ? item.updated : entry.pageDate });
  const rule = {
    purpose: entry.purpose,
    destination: entry.destination,
    route: entry.route || entry.title,
    found: false,
    currency: entry.currency,
    amount: null,
    components: [],
    crypto: entry.crypto ? { stance: entry.crypto.stance, ...cite(entry.crypto) } : { stance: 'not_stated' },
    holding: entry.holding ? { days: entry.holding.days, ...cite(entry.holding) } : { days: 0 },
    problems: [],
    checkedAt,
    saved: { id: entry.id, appliesTo: entry.appliesTo, pageDate: entry.pageDate, asks: entry.asks || null, income: entry.income === true },
  };
  if (entry.amount === null) {
    rule.noFixedAmount = { quote: entry.quote, ...page, stated: true };
    return rule;
  }
  const factor = entry.period === 'month' ? entry.months : 1;
  const component = {
    label: entry.income ? 'Sponsor income' : 'Required funds',
    amount: entry.amount,
    period: entry.period,
    months: entry.period === 'total' ? null : entry.months,
    quote: entry.quote,
    ...page,
  };
  if (entry.monthsQuote) component.monthsQuote = entry.monthsQuote;
  if (entry.places) {
    component.places = entry.places.map((p) => ({ place: p.place, amount: p.amount, quote: p.quote, ...page }));
    rule.places = entry.places.map((p) => ({ place: p.place, amount: p.amount, period: entry.period, total: factor ? Math.round(p.amount * factor * 100) / 100 : null }));
  }
  rule.components = [component];
  // An income test says nothing about savings, so it is never compared with balances.
  if (entry.income) return rule;
  if (factor) {
    rule.found = true;
    rule.amount = Math.round(entry.amount * factor * 100) / 100;
  } else {
    rule.partial = true;
    rule.perMonth = entry.amount;
  }
  return rule;
}

/** The verified rule for this case, or null: the caller then searches live. */
export async function savedRule({ destination, purpose }, rules = RULES, now = Date.now()) {
  const entry = rules.find((r) => r.destination === destination && r.purpose === purpose && r.status === 'approved');
  if (!entry) return null;
  const [state] = await readStates([entry]);
  return mayShow(entry, state, now) ? asRule(entry, lastSeen(entry, state)) : null;
}

/** Each page a saved rule quotes, with its quotes. */
function quotesByPage(entry) {
  const pages = new Map();
  for (const item of [entry, entry.holding, entry.crypto, ...(entry.places || [])]) {
    if (!item?.quote) continue;
    const url = item.url || entry.url;
    pages.set(url, [...(pages.get(url) || []), item.quote, ...(item === entry && entry.monthsQuote ? [entry.monthsQuote] : [])]);
  }
  return pages;
}

const lettersOnly = (text) => normalise(text).replace(/[^\p{L}\p{N}]/gu, '');
const present = (quote, text) => quoteOnPage(quote, text) || lettersOnly(text).includes(lettersOnly(quote));
const blocked = (text) => text.length < 40 || (text.length < 1500 && /access denied|captcha|verify you are human|verifying your browser|enable javascript/i.test(text));

/** "same", "changed" (a page was read and a quote is not on it) or "unreadable". */
async function checkEntry(entry, extractMany) {
  let outcome = 'same';
  for (const [url, quotes] of quotesByPage(entry)) {
    // One page at a time, so a slow site does not spoil the others.
    const text = (await extractMany([url]).catch(() => new Map())).get(url);
    if (!text || blocked(text)) outcome = 'unreadable';
    else if (!quotes.every((q) => present(q, text))) return 'changed';
  }
  return outcome;
}

/** The weekly job. It never edits or approves a rule: it records what it saw. */
export async function recheckSaved(extractMany, rules = RULES, now = new Date()) {
  const states = await readStates(rules);
  const report = [];
  const results = await Promise.all(rules.map((entry) => checkEntry(entry, extractMany)));
  for (const [i, entry] of rules.entries()) {
    const at = now.toISOString();
    const outcome = results[i];
    // A flag stays until the owner has reviewed the rule, even if the quote comes back.
    const flagged = isFlagged(entry, states[i]) ? { flaggedAt: states[i].flaggedAt } : {};
    const next =
      outcome === 'same' ? { checkedAt: at, ...flagged } : outcome === 'changed' ? { ...states[i], flaggedAt: flagged.flaggedAt || at } : states[i];
    if (Object.keys(next).length) await getStore()?.set(keyOf(entry.id), JSON.stringify(next), KEEP_SECONDS);
    report.push({ id: entry.id, status: entry.status, outcome, flagged: isFlagged(entry, next), lastSeen: lastSeen(entry, next) });
  }
  return report;
}
