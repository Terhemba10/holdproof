// "Estimate from web search, not an official requirement", below the official rule.
import { h, api, money, moment, day, loading, fail } from './common.js';
import { countryName, PURPOSES } from './countries.js';

const amount = (n, currency) => money(n, currency).replace(/\.00$/, '');
const fromTo = (low, high, currency) => (low === high ? `About ${amount(low, currency)}` : `From ${amount(low, currency)} to ${amount(high, currency)}`);
const PER = { month: 'a month', night: 'a night', day: 'a day' };

/** A source: its logo and an arrow. The name stands in where a site has no logo. */
function link({ url, host, logo, title }) {
  const image = h('img', { src: logo, alt: '', class: 'source-logo', width: '24', height: '24' });
  image.addEventListener('error', () => image.replaceWith(h('span', { class: 'source-name' }, host)));
  return h('a', { class: 'source-link', href: url, target: '_blank', rel: 'noopener noreferrer', title: title || host, 'aria-label': `Open ${host} in a new tab` }, image, h('span', { class: 'source-arrow', 'aria-hidden': 'true' }, '↗'));
}

const unique = (sources) => sources.filter((s, i) => sources.findIndex((o) => o.url === s.url) === i);
const words = (sources, saved) =>
  h('details', {}, h('summary', {}, saved ? 'See what each source says' : 'See the exact words found'), h('ul', {}, sources.map((s) => h('li', {}, saved ? `${s.quote} (${s.host})` : `“${s.quote}” (${s.host})`))));

function costRow(row, data, length) {
  const unit = data.case.purpose === 'visit' ? (length === 1 ? 'night' : 'nights') : length === 1 ? 'month' : 'months';
  const each = row.per === 'once'
    ? `${row.low === row.high ? row.low : `${row.low} to ${row.high}`} months of rent`
    : `${fromTo(row.low, row.high, data.currency).replace(/^(From|About) /, '')} ${PER[row.per]}, for ${length} ${unit}`;
  return h('div', { class: 'estimate-row' },
    h('h4', {}, row.label),
    h('p', { class: 'estimate-amount' }, row.total ? fromTo(row.total.low, row.total.high, data.currency) : 'Not added up: no rent figure to work from'),
    h('p', { class: 'muted' }, each, row.national ? ' (country-wide figure)' : '', row.pages < 2 ? ' · one source only' : ''),
    h('div', { class: 'sources' }, unique(row.sources).map(link)),
    words(unique(row.sources), data.saved),
  );
}

function feeBox(data) {
  if (!data.charges.length && !data.chargeNote && !data.parentWarning) return null;
  return h('div', { class: 'estimate-fees' },
    h('h3', {}, 'Visa fees and government charges (not included in the total)'),
    data.charges.map((f) =>
      h('div', { class: 'estimate-row' },
        h('h4', {}, f.label),
        h('p', { class: 'estimate-amount' }, f.high ? fromTo(f.amount, f.high, f.currency) : amount(f.amount, f.currency), f.per ? ` a ${f.per}` : ''),
        f.quote ? h('p', { class: 'muted' }, `“${f.quote}” Check that this is your visa type.`) : null,
        h('div', { class: 'sources' }, link(f.source)),
      )),
    data.chargeNote ? h('p', {}, data.chargeNote) : null,
    data.parentWarning
      ? h('div', { class: 'notice notice-warn' },
          h('p', {}, h('strong', {}, 'Bringing parents? Expect an extra charge. '), 'Parent visas often carry a much larger payment. It is not in the figures above.'),
          data.parentCharges.length
            ? h('ul', {}, data.parentCharges.map((c) => h('li', {}, c.text, ' ', h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, 'Official page ↗'))))
            : h('p', {}, 'Check the amount on the official immigration site before you apply.'))
      : null,
  );
}

function result(data) {
  const { length, city, purpose, start } = data.case;
  const stay = purpose === 'visit' ? `${length} ${length === 1 ? 'night' : 'nights'}` : `${length} ${length === 1 ? 'month' : 'months'}`;
  return [
    h('p', { class: 'muted' }, `${PURPOSES[purpose]} in ${city}, ${countryName(data.case.destination)}, ${stay} from ${day(start)}.`),
    data.total
      ? h('p', { class: 'estimate-total' }, fromTo(data.total.low, data.total.high, data.currency))
      : h('p', { class: 'notice' }, `${data.noHousing && data.rows.length ? 'No total: we could not confirm a housing price, which is most of the cost. The items we did find are below.' : 'No amount: nothing could be confirmed for this city.'} ${data.why} This check did not count against your daily limit.`),
    data.lowConfidence && data.total ? h('p', { class: 'notice notice-warn' }, h('strong', {}, 'Low confidence. '),
      data.missing.length ? `Not included, because nothing could be confirmed: ${data.missing.join(', ')}. ` : '',
      data.thin.length ? `Only one source for: ${data.thin.join(', ')}. ` : '',
      data.wide.length ? `Sources disagree widely on: ${data.wide.join(', ')}.` : '') : null,
    data.incomplete ? h('p', { class: 'notice' }, 'Part of the search or reading did not work this time. You can try again.') : null,
    data.total && data.why ? h('p', { class: 'muted' }, data.why) : null,
    data.rows.map((row) => costRow(row, data, length)),
    purpose === 'study' ? h('p', { class: 'muted' }, 'Tuition is not included: it depends on your course.') : null,
    purpose === 'visit' ? h('p', { class: 'muted' }, 'Flights are not included.') : null,
    feeBox(data),
    h('p', { class: 'muted' }, `${data.saved ? `Ranges compared from the sources above on ${day(data.checkedAt.slice(0, 10))}. Prices change, so confirm before you budget.` : `Checked ${moment(data.checkedAt)}.${data.cached ? ' Figures are kept for 7 days.' : ''}`} Figures come from the pages linked above, which may not be official. Nothing passes or fails against this, and it is not compared with your wallet.`),
  ];
}

function field(label, control) {
  return h('label', {}, label, control);
}

export function webEstimateCard(input) {
  const visit = input.purpose === 'visit';
  const today = new Date().toISOString().slice(0, 10);
  const city = h('input', { type: 'text', name: 'city', required: true, maxlength: '60', autocomplete: 'address-level2' });
  const start = h('input', { type: 'date', name: 'start', required: true, min: today });
  start.value = input.applicationDate >= today ? input.applicationDate : today;
  const length = h('input', { type: 'number', name: 'length', required: true, min: '1', max: visit ? '90' : '24', step: '1', inputmode: 'numeric' });
  length.value = visit ? '7' : '6';
  const out = h('div', { 'aria-live': 'polite' });
  const button = h('button', { type: 'submit', class: 'button' }, 'Get an estimate');

  async function submit(event) {
    event.preventDefault();
    button.disabled = true;
    loading(out, 'Searching and checking the figures. This can take up to a minute…');
    try {
      const data = await api('estimate', { destination: input.destination, nationality: input.nationality, residence: input.residence, purpose: input.purpose, city: city.value, start: start.value, length: Number(length.value) });
      out.replaceChildren(...result(data).flat().filter(Boolean));
    } catch (error) {
      fail(out, error.message);
    }
    button.disabled = false;
  }

  return h('section', { class: 'card estimate' },
    h('h2', {}, 'Estimate from web search, not an official requirement'),
    h('p', { class: 'muted' }, 'A planning range for your city and dates. The official money rule is above and is separate.'),
    h('form', { onsubmit: submit },
      h('div', { class: 'fields' }, field('City', city), field('Start date', start), field(visit ? 'Number of nights' : 'Number of months', length)),
      h('p', { class: 'actions' }, button)),
    out,
  );
}
