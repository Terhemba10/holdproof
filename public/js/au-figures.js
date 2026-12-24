// Australian figures for the budget estimate, each read from the official page it
// links to. They are not money rules and are never compared with a wallet.
// Rents are not here: the server reads them from state files (lib/rents.js).

export const CHECKED = '2026-12-23';

const rule = (name, pages, extra) => ({ name, pages, ...extra });

// bondWeeks: the most a bond can be. advanceWeeks: [least, most] that can be
// asked in advance. 'month' means one month's rent. null: not confirmed.
export const STATE_RULES = {
  nsw: rule('New South Wales', ['https://www.nsw.gov.au/housing-and-construction/rules/costs-at-start-of-a-residential-tenancy'], {
    bond: '4 weeks', advance: [2, 2], words: 'Bond of no more than 4 weeks’ rent. Rent in advance of no more than 2 weeks.' }),
  vic: rule('Victoria', ['https://www.consumer.vic.gov.au/housing/renting/beginning-a-lease-or-residency/signing-the-lease', 'https://www.consumer.vic.gov.au/housing/renting/beginning-a-lease-or-residency/paying-rent-and-rent-in-advance'], {
    bond: 'month', advance: [2, 'month'], noLimitAbove: 900,
    words: 'Bond of no more than one month’s rent. In advance, 14 days’ rent if you pay weekly, otherwise one month. These limits do not apply above AUD 900 a week.' }),
  qld: rule('Queensland', ['https://www.rta.qld.gov.au/starting-a-tenancy/rental-bond', 'https://rta.qld.gov.au/during-a-tenancy/rent-and-other-bills/rent-in-advance'], {
    bond: '4 weeks', advance: [2, 'month'], words: 'Bond of no more than 4 weeks’ rent. In advance, 1 month on a fixed-term agreement, 2 weeks on a periodic one.' }),
  sa: rule('South Australia', ['https://www.sa.gov.au/topics/housing-and-property/renting-and-letting/residential-bonds/lodging-a-bond/maximum-amount-of-bond', 'https://www.sa.gov.au/topics/housing/renting-and-letting/renting-privately/rent-and-other-charges'], {
    dated: '2023-11-10', bond: '4 weeks, or 6 above AUD 800', advance: [2, 2], words: 'Bond of up to 4 weeks’ rent if the rent is AUD 800 a week or less, up to 6 weeks above that. Up to 2 weeks’ rent in advance.' }),
  wa: rule('Western Australia', ['https://www.consumerprotection.wa.gov.au/consumer-protection/rental-bonds'], {
    bond: '4 weeks', advance: [2, 2], noLimitAbove: 1200, words: 'Up to 4 weeks’ rent as a bond (unless rent is over AUD 1,200 a week) and up to 2 weeks’ rent in advance.' }),
  tas: rule('Tasmania', ['https://www.consumeraffairs.tas.gov.au/topics/housing/renting/beginning-tenancy/upfront-costs'], {
    dated: '2020-07-01', bond: '4 weeks', advance: [2, 2], words: 'A bond of up to 4 weeks’ rent, and rent in advance for the first payment period (usually 2 weeks if rent is paid fortnightly).' }),
  act: rule('Australian Capital Territory', ['https://www.act.gov.au/housing-planning-and-property/renting/starting-a-tenancy'], {
    bond: '4 weeks', advance: [2, 2], words: 'The bond cannot be more than 4 weeks of rent. Tenants can be asked to pay up to 2 weeks’ rent in advance.' }),
  nt: rule('Northern Territory', ['https://nt.gov.au/property/private-renters/find-out-about-rental-costs/security-deposits-bonds'], {
    bond: '4 weeks', advance: null, words: 'A security deposit up to the maximum of 4 weeks’ rent. We could not confirm the limit on rent in advance.' }),
};

export const RENT_STATES = ['nsw', 'vic', 'qld', 'sa'];

const FEES = 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/fees-and-charges/current-visa-pricing';
export const FEE_SOURCE = { url: FEES, dated: '2026-07-01' };
const fee = (label, amount, adult = null, child = null) => ({ label, amount, adult, child });

// Base application charge for the main applicant, in AUD.
export const VISA_FEES = {
  visit: [
    fee('Visitor visa (600), tourist, applied for outside Australia', 250),
  ],
  work: [
    fee('Skills in Demand (482)', 4015, 4015, 1005),
    fee('Skilled Independent (189)', 6135, 3070, 1540),
    fee('Skilled Nominated (190)', 6140, 3070, 1535),
    fee('Skilled Work Regional (491)', 6140, 3070, 1535),
    fee('Skilled Employer Sponsored Regional (494)', 6140, 3070, 1535),
    fee('Employer Nomination Scheme (186)', 6140, 3070, 1535),
  ],
  sponsorship: [
    fee('Child (101 or 802)', 4040, 2020, 1015),
    fee('Parent (103), first charge', 6600, 3300, 1655),
    fee('Partner (820/801 or 309/100)', 11710, 5860, 2935),
  ],
  residence: [
    fee('Permanent Residence, Skilled Regional (191), regional provisional stream', 630, 315, 160),
    fee('Skilled Independent (189)', 6135, 3070, 1540),
    fee('Skilled Nominated (190)', 6140, 3070, 1535),
    fee('Employer Nomination Scheme (186)', 6140, 3070, 1535),
  ],
};

const THRESHOLDS = { url: 'https://immi.homeaffairs.gov.au/news-media/archive/article?itemId=1416', dated: '2026-07-01' };

// Salary requirements. They are not savings and are shown apart from the costs.
export const INCOME = {
  work: {
    source: THRESHOLDS,
    lines: [
      'Core Skills Income Threshold (482 Core Skills stream and 186): AUD 79,423 a year.',
      'Specialist Skills Income Threshold (482 Specialist Skills stream): AUD 146,576 a year.',
      'Temporary Skilled Migration Income Threshold (494): AUD 79,423 a year.',
    ],
  },
  residence: { source: THRESHOLDS, lines: ['Employer Nomination Scheme (186) uses the Core Skills Income Threshold: AUD 79,423 a year.'] },
  sponsorship: { lines: ['Some family visas need an assurance of support, with its own income test. We could not read the current figure. Ask Services Australia before relying on your savings.'] },
};

export const ASK = {
  rent: ['Utility connection and first bills', 'Contents insurance', 'Furniture and moving costs', 'Pet bond, where allowed'],
  visit: ['Flights (not included)', 'Accommodation', 'Food and local transport', 'Travel and health insurance', 'Biometrics or health checks, if asked'],
  work: ['Skills assessment', 'English test', 'Health examinations and police certificates', 'Health insurance', 'Flights and first weeks of housing', 'Which fees the employer pays'],
  sponsorship: ['Later visa charges or instalments', 'Assurance of support bond', 'Health examinations and police certificates', 'Health insurance', 'Living costs of the person you sponsor'],
  residence: ['Skills assessment', 'English test', 'Health examinations and police certificates', 'Migration advice', 'Living costs while you wait'],
};

export const STUDY_FEES = [{ label: 'Student visa (subclass 500), most students', amount: 2500 }];

// The charge paid later, before a parent visa is granted. Read on the pages named.
export const PARENT_CHARGES = [
  { text: 'Parent visa (subclass 103): a second instalment of AUD 2,065 for each person in the application, on top of the first charge of AUD 6,600.', url: FEE_SOURCE.url },
  { text: 'Contributory Parent visa (subclass 143): from AUD 49,900 over two instalments for one applicant.', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/contributory-parent-143' },
];
