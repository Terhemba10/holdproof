// Plain words for each purpose, shared by the server and the pages.
import { countryName, PURPOSES } from './countries.js';

const FOR = { study: 'studying in', work: 'working in', visit: 'visiting', rent: 'renting a home in', sponsorship: 'sponsoring someone in', residence: 'residence or settlement in' };
const OWN = {
  rent: 'A landlord or agent may set their own requirement. Ask them: we do not guess an amount.',
  work: 'An employer may set their own requirement. Ask them: we do not guess an amount.',
  sponsorship: 'A sponsorship programme or sponsor may set their own requirement. Ask them: we do not guess an amount.',
};

export const noRuleShort = (purpose, destination) => `We found no official government money rule for ${FOR[purpose]} ${countryName(destination)} on the pages we read`;

export const noRuleText = (purpose, destination) => `${noRuleShort(purpose, destination)}.${OWN[purpose] ? ` ${OWN[purpose]}` : ''}`;

/** What a result is for: the purpose, then the visa or route the official page names. */
export function forText(rule) {
  const route = rule.route || rule.components?.[0]?.title || rule.noFixedAmount?.title;
  return `For: ${PURPOSES[rule.purpose]}${route ? `. ${route}` : ''}`;
}
