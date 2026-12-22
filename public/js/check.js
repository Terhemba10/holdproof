import { COUNTRIES, PURPOSES } from './countries.js';
import { h, link, api, load, save, loading, fail, ruleDetails, caseText, moment } from './common.js';

const form = document.getElementById('case-form');
const output = document.getElementById('rule');
const button = form.querySelector('button[type=submit]');

for (const name of ['nationality', 'residence', 'destination']) {
  form.elements[name].append(h('option', { value: '' }, 'Choose a country'), ...COUNTRIES.map((c) => h('option', { value: c.code }, c.name)));
}
form.elements.purpose.append(h('option', { value: '' }, 'Choose a purpose'), ...Object.entries(PURPOSES).map(([value, label]) => h('option', { value }, label)));
form.elements.applicationDate.min = new Date().toISOString().slice(0, 10);

const state = load();
if (state.case) for (const [key, value] of Object.entries(state.case)) if (form.elements[key]) form.elements[key].value = value;

function show({ case: input, rule }) {
  output.replaceChildren(
    h('section', { class: 'card' },
      h('h2', {}, 'The money rule'),
      h('p', { class: 'muted' }, caseText(input)),
      ...ruleDetails(rule),
      !rule.found && rule.searched?.length ? [h('h3', {}, 'Official pages we looked at'), h('ul', {}, rule.searched.map((s) => h('li', {}, link(s.url, s.title))))] : null,
      h('p', { class: 'muted' }, `Rule last checked: ${moment(rule.checkedAt)}. This is supporting evidence, not an official proof of funds, and no government endorses it. Check the linked pages before you apply.`),
      h('p', { class: 'actions' }, h('a', { class: 'button', href: '/holdings' }, 'Next: add my holdings')),
    ),
  );
}

if (state.rule) show(state);
else output.replaceChildren(h('div', { class: 'empty' }, h('h3', {}, 'No rule yet'), h('p', {}, 'Fill in the form and the official rule with its sources will appear here.')));

// A changed case makes the shown rule wrong, so clear it.
form.addEventListener('change', () => {
  if (!load().rule) return;
  save({ rule: null, ruleToken: null, report: null });
  output.replaceChildren(h('div', { class: 'empty' }, h('p', {}, 'You changed your case. Search again to see the rule.')));
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  if (Object.values(input).some((v) => !v)) return fail(output, 'Fill in all five fields.');
  button.disabled = true;
  loading(output, 'Searching official government pages and checking the quotes. This can take up to a minute.');
  try {
    const data = await api('rule', input);
    save({ case: data.case, rule: data.rule, ruleToken: data.ruleToken, report: null });
    show(data);
  } catch (error) {
    fail(output, error.message);
  } finally {
    button.disabled = false;
  }
});
