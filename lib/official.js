// Decides whether a link is an official government page FOR the destination country.
// Two ways to qualify: a government-only domain pattern for that country's
// top-level domain, or a domain on the reviewed list below.

const LISTED = {
  AE: ['u.ae', 'icp.gov.ae'],
  AT: ['oesterreich.gv.at', 'migration.gv.at'],
  AU: ['homeaffairs.gov.au', 'studyaustralia.gov.au', 'legislation.gov.au'],
  BE: ['belgium.be', 'dofi.ibz.be'],
  CA: ['canada.ca', 'gc.ca', 'quebec.ca'],
  CH: ['admin.ch', 'ch.ch'],
  CZ: ['mvcr.cz', 'gov.cz'],
  DE: ['auswaertiges-amt.de', 'diplo.de', 'bamf.de', 'make-it-in-germany.com', 'bund.de', 'arbeitsagentur.de'],
  DK: ['nyidanmark.dk', 'um.dk'],
  EE: ['politsei.ee', 'vm.ee'],
  ES: ['gob.es'],
  FI: ['migri.fi', 'um.fi'],
  // Campus France is the state agency for foreign students.
  FR: ['gouv.fr', 'service-public.fr', 'france-visas.gouv.fr', 'campusfrance.org'],
  GB: ['gov.uk', 'gov.scot', 'gov.wales'],
  HK: ['gov.hk'],
  IE: ['gov.ie', 'irishimmigration.ie'],
  IS: ['island.is', 'utl.is'],
  IT: ['esteri.it', 'gov.it', 'poliziadistato.it'],
  JP: ['go.jp'],
  KR: ['go.kr'],
  LU: ['public.lu'],
  NL: ['ind.nl', 'government.nl', 'netherlandsworldwide.nl', 'rijksoverheid.nl'],
  NO: ['udi.no', 'regjeringen.no'],
  NZ: ['govt.nz'],
  PL: ['gov.pl'],
  PT: ['gov.pt'],
  SE: ['migrationsverket.se', 'government.se', 'swedenabroad.se'],
  SG: ['gov.sg'],
  US: ['gov'],
};

const EU_EEA = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO'.split(' '));

// Second-level labels that are reserved for government under a country domain.
const GOV_LABELS = new Set(['gov', 'gob', 'gouv', 'govt']);
const GO_TLDS = new Set(['jp', 'kr', 'id', 'th', 'ke', 'tz', 'ug', 'cr']);

const tldFor = (code) => (code === 'GB' ? 'uk' : code.toLowerCase());

const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);

export function listedDomains(code) {
  return LISTED[code] || [];
}

export function isOfficialUrl(url, destination) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!/^[a-z0-9.-]+$/.test(host)) return false;

  if (listedDomains(destination).some((d) => under(host, d))) return true;
  if (EU_EEA.has(destination) && under(host, 'europa.eu')) return true;

  const labels = host.split('.');
  if (labels.length < 2) return false;
  const tld = labels.at(-1);
  const second = labels.at(-2);
  if (tld !== tldFor(destination)) return false;
  if (GOV_LABELS.has(second)) return true;
  if (second === 'go' && GO_TLDS.has(tld)) return true;
  return second === 'gv' && tld === 'at';
}

// A bare ending such as "gov" is accepted as official above, but search refuses it as a filter.
const SEARCH_DOMAINS = {
  US: ['travel.state.gov', 'uscis.gov', 'studyinthestates.dhs.gov', 'ice.gov', 'state.gov', 'dhs.gov'],
};

/** Domains to restrict a search to, best first. */
export function searchDomains(destination, purpose = 'study') {
  const tld = tldFor(destination);
  let listed = SEARCH_DOMAINS[destination] || listedDomains(destination).filter((d) => d.includes('.'));
  if (purpose !== 'study') {
    // Student sites have nothing for other purposes. Renting and the like are often set by
    // state or city governments, so the whole government ending is searched too.
    listed = listed.filter((d) => !/stud|campus/.test(d));
    if (listed.length) listed = [...listed, ...(destination === 'US' ? (purpose === 'rent' ? ['hud.gov', 'usa.gov'] : []) : [`gov.${tld}`])];
  }
  if (listed.length) return listed;
  return [`gov.${tld}`, `gob.${tld}`, `gouv.${tld}`, ...(GO_TLDS.has(tld) ? [`go.${tld}`] : [])];
}
