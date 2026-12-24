// "Budget estimate (not an official requirement)", shown on the check page only.
import { h, sourceLink, api, money, day, facts, loading, fail } from './common.js';
import { ASK, CHECKED, FEE_SOURCE, INCOME, RENT_STATES, STATE_RULES, VISA_FEES } from './au-figures.js';
import { feeRange, offersEstimate, rentBudget } from './estimate-calc.js';

const aud = (n) => money(n, 'AUD').replace(/\.00$/, '');
const range = (low, high) => (low === high ? aud(low) : `${aud(low)} to ${aud(high)}`);
const source = (urls, text) => h('p', { class: 'estimate-source muted' }, urls.map((u) => sourceLink(u)), h('span', {}, text));
const askList = (purpose) => [h('h3', {}, 'Costs to ask about'), h('ul', {}, ASK[purpose].map((c) => h('li', {}, c)))];

function select(label, options, value) {
  const control = h('select', {}, options.map(([v, text]) => h('option', { value: v }, text)));
  if (value !== undefined) control.value = value;
  return { field: h('label', {}, label, control), control };
}

function rentPart() {
  const out = h('div', { 'aria-live': 'polite' });
  // replaceChildren would write an absent part out as the word "null".
  const put = (...nodes) => out.replaceChildren(...nodes.flat().filter(Boolean));
  const state = select('State or territory', [['', 'Choose one'], ...Object.entries(STATE_RULES).map(([id, r]) => [id, r.name])]);
  const choices = h('div', { class: 'fields' }, state.field);
  let extra = [];

  const limits = (id) => [
    h('h3', {}, 'What can be asked at the start'),
    h('p', {}, STATE_RULES[id].words),
    source(STATE_RULES[id].pages, `${STATE_RULES[id].dated ? `Page last updated ${day(STATE_RULES[id].dated)}` : 'No page date read'}. Checked ${day(CHECKED)}.`),
  ];

  function show(id, data, area, size, months) {
    const rent = area.sizes[size];
    if (!rent) return put(h('p', { class: 'notice' }, `There is no published figure for that size in ${area.name}. Try another size or area.`), limits(id), askList('rent'));
    const { low, high, overLimit } = rentBudget(id, rent, months);
    const covers = months
      ? `Upfront costs (bond and rent in advance) plus ${months} more ${months === 1 ? 'month' : 'months'} of rent.`
      : 'Upfront costs only: the bond and rent in advance. No later months of rent.';
    put(
      h('p', { class: 'estimate-total' }, range(low.total, high.total)),
      h('p', {}, covers),
      facts([
        ['Weekly rent', range(low.weekly, high.weekly)],
        ['Bond (the most allowed)', range(low.bond, high.bond)],
        ['Rent in advance', STATE_RULES[id].advance ? range(low.advance, high.advance) : 'Not confirmed, not included'],
        months ? [`${months} more ${months === 1 ? 'month' : 'months'} of rent`, range(low.later, high.later)] : null,
      ]),
      overLimit ? h('p', { class: 'notice notice-warn' }, `Above AUD ${STATE_RULES[id].noLimitAbove.toLocaleString('en')} a week there is no fixed limit, so you may be asked for more.`) : null,
      h('h3', {}, 'How this was worked out'),
      h('p', {}, `${data.measure} The bond and advance are the most this state allows on that rent. A month of rent is 52 weeks divided by 12.`),
      source([data.pageUrl], `${data.source}. Figures for ${data.period}. Checked ${day(data.checkedAt)}.${data.refreshFailed ? ' The latest refresh did not work, so these are the last figures we read.' : ''}`),
      ...limits(id),
      ...askList('rent'),
    );
  }

  async function chooseState() {
    const id = state.control.value;
    extra.forEach((field) => field.remove());
    extra = [];
    out.replaceChildren();
    if (!id) return;
    const noFigures = (text, more) => put(h('p', { class: 'notice' }, text), more, limits(id), askList('rent'));
    if (!RENT_STATES.includes(id)) return noFigures(`We have no reliable official median rent for ${STATE_RULES[id].name}, so there is no amount. Check current listings for the area.`);
    loading(out, 'Reading the government rent figures. The first time can take a minute…');
    let data;
    try {
      data = await api(`rents?state=${id}`);
    } catch (error) {
      return fail(out, error.message);
    }
    if (state.control.value !== id) return;
    if (data.status === 'old') return noFigures(`The latest rent figures we have are for ${data.period}, which is too old to use.`, source([data.pageUrl], data.source));
    if (data.status !== 'ok') return noFigures('We could not read the government rent figures just now. Please try again later.', data.pageUrl ? source([data.pageUrl], data.source) : null);

    const area = select('City or area', data.areas.map((a, i) => [String(i), a.name]));
    const size = select('Bedrooms', [['1', '1'], ['2', '2'], ['3', '3']], '1');
    const months = select('Months of rent after moving in', [['0', 'None, upfront costs only'], ['1', '1 month'], ['2', '2 months'], ['3', '3 months'], ['6', '6 months']]);
    extra = [area.field, size.field, months.field];
    choices.append(...extra);
    const update = () => show(id, data, data.areas[Number(area.control.value)], size.control.value, Number(months.control.value));
    for (const c of [area, size, months]) c.control.addEventListener('change', update);
    update();
  }
  state.control.addEventListener('change', chooseState);
  return [choices, out];
}

function feePart(purpose) {
  const [low, high] = feeRange(purpose);
  const others = (f) => [f.adult ? `each extra adult ${aud(f.adult)}` : null, f.child ? `each child ${aud(f.child)}` : null].filter(Boolean).join(', ');
  return [
    h('p', { class: 'estimate-total' }, range(low, high)),
    h('p', {}, purpose === 'visit' ? 'The visa fee only. It does not include flights or any spending while you are there.' : 'The visa application charge for the main applicant only. It does not include living costs.'),
    facts(VISA_FEES[purpose].map((f) => [f.label, [aud(f.amount), others(f) ? h('span', { class: 'block muted' }, others(f)) : null]])),
    source([FEE_SOURCE.url], `Department of Home Affairs, current visa pricing. Fees as of ${day(FEE_SOURCE.dated)}. Checked ${day(CHECKED)}. ${purpose === 'visit' ? '' : 'The range runs from the lowest to the highest fee listed here.'}`),
    purpose === 'visit'
      ? h('p', { class: 'notice' }, 'We have no reliable official daily spending figure read yet, so there is no total for your days. Some passports can use a free eVisitor (651) instead: check which visa yours can use.')
      : h('p', { class: 'notice' }, 'We found no reliable official living cost figure for this, so none is added.'),
    INCOME[purpose]
      ? h('div', {},
          h('h3', {}, 'Income requirement (not savings)'),
          h('ul', {}, INCOME[purpose].lines.map((line) => h('li', {}, line))),
          INCOME[purpose].source ? source([INCOME[purpose].source.url], `Applies from ${day(INCOME[purpose].source.dated)}. Checked ${day(CHECKED)}.`) : null)
      : null,
    ...askList(purpose),
  ];
}

export function estimateCard(input, rule) {
  if (!offersEstimate(input, rule)) return null;
  return h('section', { class: 'card estimate' },
    h('h2', {}, 'Government figures for Australia (not an official requirement)'),
    h('p', { class: 'muted' }, 'A planning figure in Australian dollars. It is not a money rule, nothing passes or fails against it, and it is not compared with your wallet.'),
    ...(input.purpose === 'rent' ? rentPart() : feePart(input.purpose)),
  );
}
