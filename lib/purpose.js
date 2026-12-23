// A figure may only be shown for the purpose its page wrote it for. This is checked in code,
// for every figure and quote, so it does not depend on the AI reader getting it right.
import { amountSentence, above } from './groups.js';

const WORDS = {
  study: /\bstud(?:y|ies|ent|ents|ying|ium)\w*|\buniversit|\bcollege\b|\btuition\b|\benrol|\bscholarship|étudiant|\bétudes\b|\bschools?\b/i,
  work: /\bwork(?:s|er|ers|ing)?\b|\bemploy(?:er|ment|ee)|\bskill(?:s|ed)\b|\bsalar(?:y|ies)\b|\bjobs?\b|\boccupation|\btravail\b/i,
  visit: /\bvisit(?:s|or|ors|ing)?\b|\btouris|\bshort[- ]stay\b|\bholiday\b|court séjour/i,
  rent: /\brent(?:s|al|als|ing|er|ers)?\b|\btenan(?:t|ts|cy|cies)\b|\blandlord|\blease\b|\bloyer|\blocataire/i,
  sponsorship: /\bsponsor(?:s|ing|ship)?\b|\bfamily (?:reunion|reunification|visa|stream|member)|\bpartner visa|\bparent visa|\bspouse\b|regroupement familial/i,
  residence: /\bpermanent(?:ly)? resid\w*|\bresidency\b|\bsettlement\b|\bsettle in\b|\bindefinite leave\b|\blong[- ]term resident|\bnaturali[sz]|\bcitizenship\b/i,
};
/** The amount has to be money a person must show or earn, not a price. */
const SHOW = /\bfunds?\b|\bincome\b|\bsalar|\bearn|\bsavings\b|\bbank\b|\bmeans\b|\bresources\b|ressources|revenus?|\bfinancial|\bafford|\bthreshold|per day|(?:must|need to|needs to|required to) (?:show|have|prove)/i;
const FEE = /\bfees?\b|\blevy\b|\bcharges?\b|\bfrais\b/i;
/** Official sites also publish debate and research about money. None of that is a rule. */
const NOT_RULES = /aph\.gov\.au|taxboard|committee|submission|consultation|inquir|review[_ -]report|meeting[_ -]brief|budget|statistics|\/\/minister\./i;
/** Wording that sets a condition. A sentence shown without the AI's choice must have it. */
const DEMANDS = /\b(?:you|applicants?|tenants?|sponsors?)\b[^.]{0,80}\b(?:must|needs? to|(?:is|are) required to)\b|\bminimum (?:annual |yearly |weekly |monthly )?(?:income|salary|funds|savings|amount)\b|\b(?:income|salary|financial) (?:threshold|requirement)\b[^.]{0,40}\b(?:is|of)\b|\bat least\b[^.]{0,60}\b(?:income|salary|funds|savings)\b/i;

export const demandsMoney = (sentence) => DEMANDS.test(sentence);

const named = (text) => new Set(Object.keys(WORDS).filter((purpose) => WORDS[purpose].test(text || '')));
/** What a page says it is about: its title and its address. */
const headOf = (page) => `${page.title || ''} ${String(page.url).replace(/^https?:\/\//, '').replace(/[^\p{L}]+/gu, ' ')}`;

/** False for a page that announces another purpose, such as a student page in a renting search. */
export function pageFits(page, purpose) {
  if (!purpose) return true;
  const about = named(headOf(page));
  if (purpose !== 'study' && (about.has('study') || NOT_RULES.test(`${page.url} ${page.title || ''}`))) return false;
  return about.size === 0 || about.has(purpose);
}

/**
 * True when the quote, the line or heading above it, or its page shows it was written for this
 * purpose, and nothing nearer says it was written for another.
 * `money` also asks that it is money to show or earn, and not a fee.
 */
export function fitsPurpose(purpose, page, quote, amount, { money = true } = {}) {
  if (!purpose) return true;
  if (!page || !pageFits(page, purpose)) return false;
  const sentence = amount === undefined ? String(quote) : amountSentence(quote, amount);
  const { line, heading } = above(page.text, sentence);
  const head = named(headOf(page));
  const own = named(sentence);
  if (purpose === 'study') {
    // Law and guidance often word the figure for "the applicant", so anywhere on the page counts.
    if (!own.has('study') && (own.has('visit') || own.has('rent'))) return false;
    return head.has('study') || WORDS.study.test(page.text);
  }
  if ([sentence, String(quote), heading].some((t) => WORDS.study.test(t))) return false;
  if (own.size && !own.has(purpose)) return false;
  const section = named(heading);
  if (!own.has(purpose) && section.size && !section.has(purpose)) return false;
  if (!(own.has(purpose) || section.has(purpose) || named(line).has(purpose) || head.has(purpose))) return false;
  return !money || (SHOW.test(`${heading}\n${line}\n${sentence}`) && !FEE.test(sentence));
}

/** Search wording for each purpose. */
export function searchQueries(purpose, destination, nationality, year) {
  const who = `for ${nationality} nationals official government`;
  return {
    study: [`${destination} student visa proof of funds required amount ${year}`, `${destination} study visa financial requirement ${who} bank statements`],
    work: [`${destination} work visa minimum salary income threshold ${year}`, `${destination} skilled employer sponsored visa salary requirement official government`],
    visit: [`${destination} visitor visa how much money funds required ${year}`, `${destination} tourist short stay sufficient funds ${who}`],
    rent: [`${destination} renting a home tenant income or savings requirement official government`, `${destination} private rental tenant landlord bond and rent in advance rules official government`],
    sponsorship: [`${destination} sponsor partner or family visa minimum income requirement ${year}`, `${destination} financial requirement to sponsor a relative official government`],
    residence: [`${destination} permanent residence settlement funds or income requirement ${year}`, `${destination} permanent residency application financial requirement ${who}`],
  }[purpose];
}
