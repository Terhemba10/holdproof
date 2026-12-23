// Money rules read by hand from official pages. Each one is shown as verified only while:
//   status is "approved" (the owner's decision, made in this file), and
//   its quotes were seen on the official page in the last 3 weeks, and
//   the weekly recheck has not flagged it since `checkedAt`.
// A new or changed rule is "pending": the app then searches live, as for any other country.
// To approve one, change its status to "approved". To clear a flag, correct the rule and
// move its checkedAt forward.

const CHECKED = '2026-12-23T16:30:00Z';
const UK_GUIDANCE = { url: 'https://www.gov.uk/guidance/financial-evidence-for-student-and-child-student-route-applicants', title: 'Financial evidence for Student and Child Student route applicants', updated: '2025-12-31' };
const UK_MONEY = { url: 'https://www.gov.uk/student-visa/money', title: 'Student visa: Money you need', updated: null };

export const RULES = [
  {
    id: 'fr-study', status: 'pending', destination: 'FR', purpose: 'study',
    currency: 'EUR', amount: 891.8, period: 'month', months: null,
    appliesTo: 'Adult foreign students applying for a long-stay student visa or student residence permit. Students admitted through a competitive entrance exam under a state agreement are exempt.',
    url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2231', title: 'Étudiant étranger en France (Service-Public)',
    quote: 'Vous devez pouvoir justifier de ressources au moins égales à 891,8 € par mois.',
    pageDate: '2026-12-18', checkedAt: CHECKED,
  },
  {
    id: 'gb-study', status: 'pending', destination: 'GB', purpose: 'study',
    currency: 'GBP', amount: 1570, period: 'month', months: 9,
    places: [
      { place: 'London', amount: 1570, quote: '£1,570 per month (for up to 9 months) for courses in London' },
      { place: 'Outside London', amount: 1203, quote: '£1,203 per month (for up to 9 months) for courses outside London' },
    ],
    appliesTo: 'Adult Student visa applicants supporting only themselves. Not needed after 12 months in the UK on a visa, and some nationalities are only asked for it later. Course fees are extra.',
    ...UK_MONEY,
    quote: '£1,570 per month (for up to 9 months) for courses in London',
    holding: { days: 28, quote: 'You must have this money for at least 28 days in a row.', ...UK_MONEY },
    crypto: { stance: 'not_accepted', quote: 'You cannot use: - overdrafts - cryptocurrency', ...UK_GUIDANCE },
    pageDate: null, checkedAt: CHECKED,
  },
  {
    id: 'de-study', status: 'approved', destination: 'DE', purpose: 'study',
    currency: 'EUR', amount: 11904, period: 'year', months: 12,
    appliesTo: 'Applicants admitted to a state-recognised university who prove funds with a blocked account. The page gives this figure for 2026.',
    url: 'https://www.make-it-in-germany.com/en/visa-recognition/visa-types/studying', title: 'Visa for studying (Make it in Germany, Federal Government)',
    quote: 'You can prove that you have sufficient funds through a blocked bank account (at least €11,904 in 2026)',
    pageDate: null, checkedAt: '2026-12-23T17:03:00Z',
  },
  {
    id: 'us-study', status: 'pending', destination: 'US', purpose: 'study',
    currency: null, amount: null,
    asks: 'Evidence that you or a sponsor can pay tuition and living costs for the whole period of study. Your school collects it before it issues Form I-20.',
    appliesTo: 'F-1 and M-1 students.',
    url: 'https://studyinthestates.dhs.gov/students/prepare/financial-ability', title: 'Financial Ability (Study in the States)',
    quote: 'A prospective student must have financial evidence showing that they or a sponsor has sufficient funds to cover tuition and living expenses during the period of intended study.',
    pageDate: '2023-05-25', checkedAt: CHECKED,
  },
  {
    id: 'au-study', status: 'pending', destination: 'AU', purpose: 'study',
    currency: 'AUD', amount: 29710, period: 'year', months: 12,
    appliesTo: 'Student visa (subclass 500) main applicant staying 12 months or more. Travel and course fees are extra.',
    url: 'https://www.legislation.gov.au/F2019L01366/2024-05-10/2024-05-10/text/original/epub/OEBPS/document_1/document_1.html', title: 'Evidence of financial capacity instrument, compilation of 10 May 2024',
    quote: 'if the primary applicant intends to stay in Australia for a period of 12 months or more—AUD29,710 (primary applicant annual living costs)',
    pageDate: '2024-05-10', checkedAt: CHECKED,
  },
  {
    id: 'ca-study', status: 'pending', destination: 'CA', purpose: 'study',
    currency: 'CAD', amount: 23448, period: 'year', months: 12,
    appliesTo: 'One applicant applying on or after 1 September 2026 to study outside Quebec. Tuition and transport are extra.',
    url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html', title: 'Proof of financial support (Canada.ca)',
    quote: 'If you apply on or after September 1, 2026 All provinces and territories except Quebec Number of family members (including the applicant) Amount required per year (excluding tuition and transportation costs) (in CAN$) 1$23,448',
    pageDate: '2026-08-28', checkedAt: CHECKED,
  },
  {
    id: 'ae-study', status: 'pending', destination: 'AE', purpose: 'study',
    currency: null, amount: null,
    asks: 'The institution sponsors you. A medical examination, an ID receipt and health insurance are asked for.',
    appliesTo: 'Foreign students at an accredited institution, applying through Dubai (GDRFA).',
    url: 'https://www.gdrfad.gov.ae/en/node/13963', title: 'Student residence permit (GDRFA Dubai)',
    quote: 'A foreign student enrolled in an accredited university, college, educational institution, or research institute in the country is given a residence permit without the requirement that they work.',
    pageDate: null, checkedAt: CHECKED,
  },
  {
    id: 'us-residence', status: 'pending', destination: 'US', purpose: 'residence',
    currency: 'USD', amount: 27050, period: 'year', months: 12, income: true,
    appliesTo: 'A US sponsor of one relative for a family green card (Form I-864), household of 2, in the 48 contiguous states. It is the sponsor\'s yearly income, not savings. Alaska and Hawaii are higher; active-duty military sponsoring a spouse or child need less.',
    url: 'https://www.uscis.gov/i-864p', title: 'HHS Poverty Guidelines for Affidavit of Support (USCIS)',
    quote: '| 2 | $21,640 | $27,050 |',
    monthsQuote: 'These poverty guidelines are effective beginning Mar. 1, 2026.',
    pageDate: '2026-02-27', checkedAt: CHECKED,
  },
  {
    id: 'ae-residence', status: 'pending', destination: 'AE', purpose: 'residence',
    currency: 'AED', amount: 1000000, period: 'total', months: null,
    appliesTo: 'Retired residence visa: aged 55 or over, or 15 years of work. A deposit of this value, or property worth as much, or instead an annual income of AED 240,000.',
    url: 'https://icp.gov.ae/en/services-details?serviceid=64afe3c1035448005bd52e64', title: 'Retiree residence permit (ICP)',
    quote: 'Own property worth at least AED 1 million or a financial deposit of the same value, deposited in a UAE financial institution within 60 days of residence issuance, except if invested in the UAE.',
    monthsQuote: 'Or Annual income must not be less than AED 240,000 or equivalent in foreign currency',
    pageDate: null, checkedAt: CHECKED,
  },
];
