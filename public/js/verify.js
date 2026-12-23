import { h, sourceLink, api, loading, fail, empty, money, day, moment, caseText, facts, supportLine } from './common.js';

const form = document.getElementById('verify-form');
const output = document.getElementById('verify-result');
const VERDICTS = { ready: 'Ready', convert: 'Needs to convert crypto to bank money', short: 'Short', too_late: 'Not enough time', no_rule: 'No confirmed total', no_rate: 'Currency not available' };
const CRYPTO = { accepted: 'Official page says crypto counts', not_accepted: 'Official page says crypto does not count', not_stated: 'Official pages do not say crypto counts' };

export function tokenFrom(text) {
  const value = text.trim().replace(/\s+/g, '');
  const at = value.indexOf('#t=');
  return at >= 0 ? value.slice(at + 3) : value;
}

function show({ status, report }) {
  if (status === 'invalid') {
    return output.replaceChildren(h('section', { class: 'result result-bad' }, h('h2', {}, 'Not verified'), h('p', {}, 'This code was not issued by HoldProof, or it has been changed. Do not rely on the document.')));
  }
  const r = report.result;
  const c = report.rule.currency;
  const m = (n) => (n === null || !c ? 'Not available' : money(n, c));
  output.replaceChildren(
    h('section', { class: `result result-${status === 'valid' ? 'ok' : 'warn'}` },
      h('h2', {}, status === 'valid' ? 'Genuine and unchanged' : 'Genuine, but expired'),
      h('p', {}, status === 'valid' ? 'HoldProof signed exactly these figures. Compare them with the document.' : 'HoldProof signed these figures, but the report is more than 7 days old. Ask for a new one.'),
      facts([
        ['Report', report.id],
        ['Issued', moment(new Date(report.iat * 1000).toISOString())],
        ['Expires', day(new Date(report.exp * 1000).toISOString())],
        ['Case', caseText(report.case)],
        ['Rule', report.rule.verified ? 'Verified saved rule' : 'Not yet verified'],
        ...(report.rule.places || []).map(([place, value, unit]) => [place, unit === 'month' ? `${m(value)} a month` : m(value)]),
        ['Required', report.rule.amount ? m(report.rule.amount) : report.rule.perMonth ? `${m(report.rule.perMonth)} a month, number of months not confirmed` : 'No confirmed total'],
        ['Crypto rule', CRYPTO[report.rule.crypto]],
        ['Result', r.reason || VERDICTS[r.verdict]],
        r.crypto === null ? null : ['Crypto held', m(r.crypto)],
        r.bank === null || r.bank === undefined ? null : ['Bank money (self-declared, not verified)', r.bankCurrency ? money(r.bank, r.bankCurrency) : m(r.bank)],
        r.gap === null ? null : ['Gap', m(r.gap)],
        r.shortfall ? ['Still missing (includes 5% margin)', m(r.shortfall)] : null,
        r.convertBy ? ['Convert by', day(r.convertBy)] : null,
        ...report.sources.map((s) => [`${s.type === 'wallet' ? 'Wallet' : 'Exchange'} ${s.label}`, `${money(s.usd, 'USD')} read ${moment(s.at)}${s.n === undefined ? '' : `. Tokens counted: ${s.n}. Not counted: ${s.x}`}${s.f ? `. Could not be read: ${s.f.join(', ')}` : ''}`]),
      ]),
      report.rule.urls.length ? [h('h3', {}, 'Official sources'), h('div', { class: 'sources' }, report.rule.urls.map(sourceLink))] : null,
      h('p', { class: 'muted' }, `Rule checked: ${report.rule.checked ? moment(report.rule.checked) : 'not recorded'}.`),
      h('p', { class: 'muted' }, "Not endorsed by any government. A wallet signature shows control of a key, not the owner's legal name."),
      h('p', { class: 'support' }, supportLine(report.rule.checked)),
    ),
  );
}

async function check(token) {
  if (!token) return fail(output, 'Paste the report link or code first.');
  loading(output, 'Checking the signature…');
  try {
    show(await api('verify', { token }));
  } catch (error) {
    fail(output, error.message);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  check(tokenFrom(form.elements.token.value));
});

function fromHash() {
  if (!location.hash.startsWith('#t=')) return false;
  form.elements.token.value = location.hash.slice(3);
  check(location.hash.slice(3));
  return true;
}

window.addEventListener('hashchange', fromHash);
if (!fromHash()) output.replaceChildren(empty('Nothing to check yet', 'The result of the check appears here.'));
