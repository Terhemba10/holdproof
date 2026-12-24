import { COUNTRIES, PURPOSES } from './countries.js';
import { estimateCard } from './estimate.js';
import { webEstimateCard } from './web-estimate.js';
import { h, sourceLink, api, load, save, loading, fail, ruleDetails, caseText, progressText, refreshSaved } from './common.js';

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

const UNAVAILABLE = 'Live money-rule search is unavailable right now. Saved price ranges still work for London, Boston, Paris, Dubai and Doha.';
const HOUR = 3600 * 1000;
const clock = (ms) => new Date(ms).toISOString().slice(11, 16);

function refreshControls(input, rule) {
  // A saved rule is rechecked by the weekly job, not on request.
  if (rule.saved) return null;
  const open = Date.parse(rule.checkedAt) + HOUR;
  const amount = rule.found || rule.partial || rule.income;
  const waiting = amount && Date.now() < open;
  const status = h('div', { 'aria-live': 'polite' });
  const again = h('button', { type: 'button', class: 'button button-second', disabled: waiting }, 'Check again now');
  again.addEventListener('click', () => search({ ...input, refresh: true }, again, status));
  const note = waiting
    ? `Checked less than an hour ago. You can check again after ${clock(open)} UTC.`
    : `Searches the official pages again. ${amount ? 'It uses one of your free checks.' : 'A check that finds no amount does not use up one of your free checks.'}`;
  return h('div', {}, h('p', { class: 'actions' }, again), h('p', { class: 'muted' }, note), status);
}

/** Run a search, telling the visitor what is happening. A failed re-check keeps the old answer. */
async function search(input, control, target) {
  searched = true;
  failed = false;
  control.disabled = true;
  const started = Date.now();
  const tick = () => loading(target, progressText(Math.round((Date.now() - started) / 1000)));
  tick();
  const timer = setInterval(tick, 1000);
  try {
    const data = await api('rule', input);
    save({ case: data.case, rule: data.rule, ruleToken: data.ruleToken, report: null });
    show(data);
  } catch (error) {
    // The whole result area was showing progress: put the previous result back under the reason.
    if (target === output) searchFailed(input, error.message);
    else fail(target, error.message);
  } finally {
    clearInterval(timer);
    control.disabled = false;
  }
}

/** The saved result stays, labelled with the case it was for. */
function keepPrevious(message, tone) {
  const saved = load();
  const notice = h('p', { class: `notice notice-${tone}`, role: tone === 'error' ? 'alert' : 'status' }, message);
  if (!saved.rule) return output.replaceChildren(notice);
  show(saved, [notice, h('p', { class: 'notice' }, `Your previous result is still saved, and My Holdings and Report use it. It is for this case: ${caseText(saved.case)}`)]);
}

/** The price range does not need the rule, so it is offered for the case in the form. */
function searchFailed(input, reason) {
  failed = reason;
  const saved = load();
  const notices = [h('p', { class: 'notice notice-error', role: 'alert' }, UNAVAILABLE), h('p', { class: 'muted' }, reason)];
  // An older answer for this same case may stay. One for another case is never shown under this one.
  if (saved.rule && sameCase(saved.case, input)) {
    return show(saved, [...notices, h('p', { class: 'notice' }, 'The rule below is your earlier result for this same case.')]);
  }
  output.replaceChildren(
    ...notices,
    h('p', { class: 'notice notice-warn' }, `There is no money rule for this case yet: ${caseText(input)}${saved.rule ? ` Your earlier result, for another case, is still saved, and My Holdings and Report use it: ${caseText(saved.case)}` : ''}`),
    webEstimateCard(input),
  );
}

const sameCase = (a, b) => ['nationality', 'residence', 'destination', 'purpose', 'applicationDate'].every((key) => a[key] === b[key]);

function show({ case: input, rule }, notices = []) {
  const estimate = estimateCard(input, rule);
  output.replaceChildren(
    ...notices,
    h('section', { class: 'card' },
      h('h2', {}, 'The money rule'),
      h('p', { class: 'muted' }, caseText(input)),
      ...ruleDetails(rule),
      !rule.found && rule.searched?.length ? [h('h3', {}, 'Official pages we looked at'), h('div', { class: 'sources' }, rule.searched.map((s) => sourceLink(s.url)))] : null,
      h('p', { class: 'muted' }, 'No government endorses this site.'),
      refreshControls(input, rule),
      h('p', { class: 'actions' }, h('a', { class: 'button', href: '/holdings' }, 'Next: add my holdings')),
    ),
    ...(estimate ? [estimate] : []),
    webEstimateCard(input),
  );
}

function showSaved() {
  const saved = load();
  if (saved.rule) return show(saved);
  output.replaceChildren(h('div', { class: 'empty' }, h('h3', {}, saved.expired ? 'Your saved answer is out of date' : 'No rule yet'), h('p', {}, saved.expired ? 'Search again to see the current rule.' : 'Fill in the form and the official rule with its sources will appear here.')));
}
let searched = false;
let failed = false;
showSaved();
// Skipped if the visitor has started a search of their own in the meantime.
refreshSaved().then(() => searched || showSaved());

// The shown rule is kept, but it is not the answer to a changed form.
form.addEventListener('change', () => {
  // While searches are failing, the price range follows the form.
  if (failed) {
    const input = Object.fromEntries(new FormData(form));
    if (Object.values(input).every(Boolean)) return searchFailed(input, failed);
  }
  const saved = load();
  if (!saved.rule) return;
  const same = Object.entries(saved.case).every(([key, value]) => !form.elements[key] || form.elements[key].value === value);
  if (same) show(saved);
  else keepPrevious('You changed the form. Search to get the rule for the new case.', 'warn');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  if (Object.values(input).some((v) => !v)) return keepPrevious('Fill in all five fields.', 'error');
  await search(input, button, output);
});
