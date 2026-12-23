// Re-reads the pages a stored answer cites and confirms each quote is still there. No AI.
import { normalise, quoteOnPage } from './quotes.js';

/** Every quote the answer shows, with the page it is shown as coming from. */
export function citations(rule) {
  const list = [];
  for (const c of rule.components || []) {
    // Both places are shown, so both are checked.
    for (const p of c.places || [c]) for (const f of p.figures || [p]) list.push({ url: f.url, quote: f.quote });
    if (c.monthsQuote) list.push({ url: c.monthsFrom?.url || c.url, quote: c.monthsQuote });
  }
  for (const item of [rule.holding, rule.crypto, rule.noFixedAmount]) {
    if (item?.url && item.quote) list.push({ url: item.url, quote: item.quote });
  }
  return list;
}

const lettersOnly = (text) => normalise(text).replace(/[^\p{L}\p{N}]/gu, '');
// Two readings of one page can differ in spacing and punctuation, so those are ignored.
const stillThere = (quote, text) => quoteOnPage(quote, text) || lettersOnly(text).includes(lettersOnly(quote));
const blocked = (text) => text.length < 40 || (text.length < 1500 && /access denied|captcha|verify you are human|enable javascript/i.test(text));

/** "same", "gone" (a page was read and a quote is not on it) or "unchecked". */
export async function recheck(rule, extractMany) {
  const cited = citations(rule);
  let pages;
  try {
    pages = await extractMany([...new Set(cited.map((c) => c.url))]);
  } catch {
    return 'unchecked';
  }
  let outcome = cited.length ? 'same' : 'unchecked';
  for (const { url, quote } of cited) {
    const text = pages.get(url);
    if (!text || blocked(text)) outcome = 'unchecked';
    else if (!stillThere(quote, text)) return 'gone';
  }
  return outcome;
}
