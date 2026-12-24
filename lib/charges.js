// Visa fees and other government charges: who they apply to, and the ones read by hand from the
// destination government's own current pages.
import { VISA_FEES, STUDY_FEES, FEE_SOURCE, CHECKED } from '../public/js/au-figures.js';
import { countryName } from '../public/js/countries.js';
import { fold } from './text.js';

const codes = (list) => new Set(list.split(' '));
const EEA = codes('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH');
const GCC = codes('SA AE QA KW BH OM');
// Pacific, Timor-Leste and ASEAN citizens can pay a lower Australian student fee.
const AU_LOWER_STUDENT = codes('BN KH ID LA MY MM PH SG TH VN TL FJ KI MH FM NR PW PG WS SB TO TV VU');
// GOV.UK, Immigration Rules Appendix Visitor: Visa national list, read 2026-12-23.
const GB_VISA_NATIONALS = codes(
  'AF AL DZ AO AM AZ BD BY BJ BT BO BA BW BF BI KH CM CV CF TD CN CO KM CG CI CU CD DJ DM DO EC EG SV GQ ER SZ ET FJ GA GM GE GH GN GW HT HN IN ID IR IQ JM JO KZ KE KP XK KG LA LB LS LR LY MG MW ML MR MD MN ME MA MZ MM NA NR NP NI NE NG MK PK PS PH RU RW ST SN RS SL SO ZA SS LK LC SD SR SY TW TJ TZ TH TL TG TT TN TR TM UG UA UZ VU VE VN YE ZM ZW',
);
export const GB_LIST_URL = 'https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-visitor-visa-national-list';

/** 'none': no visa needed. 'check': we cannot tell. 'applies': the standard fee is theirs. */
export function visaStatus(nationality, destination, purpose) {
  if (nationality === destination) return 'none';
  if (EEA.has(nationality) && EEA.has(destination)) return 'none';
  if (GCC.has(nationality) && GCC.has(destination)) return 'none';
  if ((destination === 'GB' && nationality === 'IE') || (destination === 'IE' && nationality === 'GB')) return 'none';
  if (destination === 'AU' && nationality === 'NZ') return 'none';
  if (destination === 'AU' && (purpose === 'visit' || (purpose === 'study' && AU_LOWER_STUDENT.has(nationality)))) return 'check';
  if (destination === 'GB' && purpose === 'visit') return GB_VISA_NATIONALS.has(nationality) ? 'applies' : 'check';
  return 'applies';
}

const gov = (path) => `https://www.gov.uk/${path}`;
const GB_FEES = gov('government/publications/visa-regulations-revised-table/home-office-immigration-and-nationality-fees-8-april-2026');
const gb = (label, amount, url, extra = {}) => ({ label, amount, currency: 'GBP', url, checked: '2026-12-23', ...extra });
const surcharge = (who, amount) => gb(`Immigration health surcharge, ${who}`, amount, gov('healthcare-immigration-application/how-much-pay'), { per: 'year' });
const GB = {
  study: [gb('Student visa', 558, gov('student-visa')), surcharge('students and their dependants', 776)],
  work: [gb('Skilled Worker visa, from outside the UK', 819, gov('skilled-worker-visa/how-much-it-costs'), { high: 1618 }), surcharge('most adults', 1035)],
  visit: [gb('Standard Visitor visa, up to 6 months', 135, gov('standard-visitor'))],
  sponsorship: [gb('Family visa from outside the UK, each person (partner or child)', 2064, gov('uk-family-visa')), surcharge('adults', 1035)],
  residence: [gb('Indefinite leave to remain, each person', 3226, GB_FEES)],
};

const au = (list) => list.map((f) => ({ label: f.label, amount: f.amount, currency: 'AUD', url: FEE_SOURCE.url, checked: CHECKED }));
const AU = { study: au(STUDY_FEES), ...Object.fromEntries(Object.entries(VISA_FEES).map(([k, v]) => [k, au(v)])) };

/** Destinations whose charges are read by hand, so they are not searched for. */
export const KNOWN = { GB, AU };

export const PARENT_CHARGES = {
  GB: [{ text: 'Adult dependent relative visa, such as a parent: GBP 3,635 from outside the UK.', url: gov('uk-family-visa') }],
};

/** A page belongs to one mission, so it counts only for people who live where it is. */
const MISSION = /(^|\.)(emb|embassy|consulate)|emb-japan|\.diplo\.de$|embassy|consulate|usembassy|usconsulate|vfsglobal/i;
const PEOPLE = /nationals? of|citizens? of|passport holders|nationals|citizens|residents of/i;

const mentions = (text, code) => {
  // "Nigeri" also finds "Nigerian".
  const name = fold(countryName(code));
  return fold(text).includes(name.length > 5 ? name.slice(0, -1) : name);
};

// The fee's own words must be about this kind of visa. A general long-stay visa covers
// study, work and family, but is not a fee for permanent residence.
const LONG_STAY = 'national visa|visas? nationaux|long[- ]stay|long(ue)? (séjour|durée)|type d\\b';
const KIND = {
  study: new RegExp(`stud|${LONG_STAY}`, 'i'),
  work: new RegExp(`work|employ|skilled|blue card|${LONG_STAY}`, 'i'),
  visit: /visit|touris|short[- ]stay|schengen|single[- ]entry/i,
  sponsorship: new RegExp(`family|spouse|depend|partner|reunion|reunification|sponsor|${LONG_STAY}`, 'i'),
  residence: /residen|settle|permanent|immigrant/i,
};
const CHILD = /\bchild(ren)?\b|\bminor\b/i;

/** Is a fee found on an official page this person's? Anything doubtful is not. */
export function feeApplies(fee, { nationality, residence, destination, purpose }) {
  if (visaStatus(nationality, destination, purpose) !== 'applies') return false;
  const host = new URL(fee.url).hostname;
  const about = `${fee.title} ${fee.url}`;
  if (MISSION.test(host)) {
    const home = mentions(about, residence) || new RegExp(`(^|\\.)${residence.toLowerCase()}\\.|\\.${residence.toLowerCase()}\\.emb`).test(host);
    if (!home) return false;
  }
  // The page's own words decide, not the name the reader gave the fee.
  const own = `${fee.title} ${decodeURI(fee.url)} ${fee.quote || fee.context}`;
  if (!KIND[purpose]?.test(own) || (purpose !== 'sponsorship' && CHILD.test(own))) return false;
  const near = `${fee.title} ${fee.context}`;
  const named = mentions(near, nationality) || mentions(near, residence);
  // Visitors are often exempt or charged by nationality, so the page has to name theirs.
  if (purpose === 'visit') return mentions(near, nationality);
  return PEOPLE.test(fee.context) ? named : true;
}
