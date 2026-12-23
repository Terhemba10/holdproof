// Sentences on official pages that carry a money figure about living costs or required funds.
// Used when the reader picks no amount: for one more, narrower read, and to show the visitor.
import { isOfficialUrl } from './official.js';
import { numbersIn, normalise } from './quotes.js';
import { otherGroup } from './groups.js';
import { fitsPurpose, demandsMoney } from './purpose.js';

const PRICE = /(?:[£€$¥]|\b(?:GBP|EUR|USD|CAD|AUD|NZD|CHF|SEK|NOK|DKK|AED|SGD|JPY))\s?\d[\d.,]*(?:[\u00a0\u202f ]\d{3})*|\d[\d.,]*(?:[\u00a0\u202f ]\d{3})*\s?(?:€|EUR\b|euros?\b)/g;
const ABOUT = /living (?:costs?|expenses)|cost of living|required amounts?|study amounts?|(?:sufficient|enough) (?:funds|money|financial|resources|means)|financial (?:means|resources|requirement|capacity|ability|support)|proof of (?:funds|financ)|blocked account|you(?:'ll| will)? (?:need|must)(?: to)? (?:have|show)|ressources|maintenance|income requirement|\bfunds\b/i;
const FEE = /\bfees?\b|\bleges\b|\bfrais\b/i;
const PAY = /\bsalar|\bwages?\b|\bgross\b/i;
const PURPOSE_WORDS = {
  study: /stud|universit|education|étudiant|school/i,
  work: /\bwork|employ|skilled|salar|\bjob/i,
  visit: /visit|touris|short stay|per day/i,
  rent: /\brent|tenant|housing/i,
  sponsorship: /sponsor|partner|family/i,
  residence: /residence|settle/i,
};
const BEFORE = 5;

/** Lines and sentences, exactly as the page words them. */
const unitsOf = (text) => text.split(/\n+|(?<=[.!?])(?<!\bSt\.)\s+/).map((s) => s.trim()).filter(Boolean);

/** Every candidate, best first. */
export function candidateSentences(sources, destination, purpose) {
  const wanted = PURPOSE_WORDS[purpose] || PURPOSE_WORDS.study;
  const payCounts = purpose === 'work' || purpose === 'sponsorship';
  const found = [];
  const seen = new Set();
  sources.forEach((source, index) => {
    if (!isOfficialUrl(source.url, destination)) return;
    const units = unitsOf(source.text);
    units.forEach((quote, at) => {
      if (quote.length > 300 || seen.has(normalise(quote)) || FEE.test(quote) || (!payCounts && PAY.test(quote))) return;
      // Anything under 100 is a fee or a daily extra, not money to live on.
      const own = [...quote.matchAll(PRICE)].map((m) => numbersIn(m[0])[0]).filter((n) => n >= 100);
      if (!own.length) return;
      if (purpose === 'study' && own.every((n) => otherGroup(source.text, quote, n))) return;
      if (!own.some((n) => fitsPurpose(purpose, source, quote, n))) return;
      // These are shown to the visitor as they are, so outside study they must set a condition.
      if (purpose && purpose !== 'study' && !demandsMoney(quote)) return;
      const context = units.slice(Math.max(0, at - BEFORE), at).join('\n');
      if (!ABOUT.test(`${context}\n${quote}`)) return;
      const score = (wanted.test(quote) ? 4 : wanted.test(context) ? 2 : 0) + (ABOUT.test(quote) ? 1 : 0);
      seen.add(normalise(quote));
      found.push({ quote, score, index, at, url: source.url, title: source.title });
    });
  });
  found.sort((a, b) => b.score - a.score || a.index - b.index || a.at - b.at);
  // If some are plainly about this purpose, the rest only add noise.
  return found.some((c) => c.score >= 2) ? found.filter((c) => c.score >= 2) : found;
}

/** The passages around the candidates, under the same source numbers as the full pages. */
export function passagesFor(sources, candidates) {
  return sources.map((source, index) => {
    const units = unitsOf(source.text);
    const keep = new Set();
    for (const c of candidates.filter((x) => x.index === index).slice(0, 12)) {
      for (let i = Math.max(0, c.at - BEFORE); i <= Math.min(units.length - 1, c.at + 2); i += 1) keep.add(i);
    }
    return { ...source, text: [...keep].sort((a, b) => a - b).map((i) => units[i]).join('\n') };
  });
}
