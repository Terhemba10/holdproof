import { h, load, empty, money, day, moment, caseText, facts, ruleDetails, supportLine, shortAmount, usdValue, notCountedList, networkNotes } from './common.js';

const target = document.getElementById('report');
const { report } = load();

const HEADLINES = {
  ready: ['ok', 'You are ready', 'The money you showed covers the requirement.'],
  convert: ['warn', 'Not ready yet: convert crypto to bank money', 'Your crypto is enough, but it needs to be in a bank account.'],
  short: ['bad', 'Not ready: you are short', 'What you showed does not cover the requirement.'],
  too_late: ['bad', 'Not enough time for this application date', 'The holding period cannot be met by the date you chose.'],
  no_rule: ['warn', 'No confirmed total', 'So we do not judge your readiness. Your balances are listed below.'],
  no_rate: ['warn', 'Currency not available', 'So we could not compare your money with the rule.'],
};

export function resultFacts(r, reason) {
  const [tone, heading, text] = HEADLINES[r.verdict];
  // What actually happened, where there is no verdict to give.
  const title = reason || heading;
  const rows = [];
  if (r.required !== undefined) {
    const m = (n) => money(n, r.currency);
    rows.push(
      ['Required', m(r.required)],
      ['Does crypto count?', r.cryptoCounts ? 'Yes, an official page says so' : 'No, not on the pages we checked'],
      ['Crypto held', m(r.crypto)],
      ['In your bank (you told us, not verified)', m(r.bank)],
      r.cryptoCounts ? null : ['Must be in a bank', m(r.bankNeeded)],
      ['Gap', m(r.gap)],
      r.toSell ? ['Crypto to convert', m(r.toSell)] : null,
      r.shortfall ? ['Still missing (includes 5% margin)', m(r.shortfall)] : null,
      r.convertBy ? ['Convert by', day(r.convertBy)] : null,
      r.earliestApplication ? ['Earliest date you could apply if you convert today', day(r.earliestApplication)] : null,
    );
  }
  else if (r.bankCurrency) rows.push(['In your bank (you told us, not verified)', money(r.bank, r.bankCurrency)]);
  return h('section', { class: `result result-${tone}` }, h('h2', {}, title), h('p', {}, text), rows.length ? facts(rows) : null);
}

function render() {
  if (!report) {
    return target.replaceChildren(
      h('div', { class: 'page-head' }, h('h1', {}, 'Report')),
      empty('No report yet', 'Check the money rule, add your holdings and then ask for your result.', h('p', { class: 'actions' }, h('a', { class: 'button', href: '/check' }, 'Start the Readiness Check'))),
    );
  }
  const currency = report.rule.found && report.rule.currency !== 'USD' ? report.rule.currency : null;
  target.replaceChildren(
    h('div', { class: 'row no-print' },
      h('h1', {}, 'Report'),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'button', onclick: () => window.print() }, 'Download PDF'),
        h('button', { type: 'button', class: 'button button-second', onclick: copyLink }, 'Copy verify link'),
      ),
    ),
    h('p', { class: 'hint no-print' }, 'In the print window choose “Save as PDF”.'),
    h('article', { class: 'sheet' },
      h('header', { class: 'sheet-head' },
        h('div', {},
          h('img', { src: '/logo.svg', alt: 'HoldProof', class: 'brand-logo' }),
          h('h2', {}, 'Readiness report'),
          h('p', {}, caseText(report.case)),
          h('p', { class: 'muted' }, `Report ${report.id}. Issued ${moment(report.issuedAt)}. Expires ${day(report.expiresAt)}.`),
        ),
        h('figure', { class: 'qr' },
          h('img', { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(report.qr)}`, alt: 'QR code that opens this report on the Verify page' }),
          h('figcaption', {}, 'Scan to verify'),
        ),
      ),
      h('ul', { class: 'notice notice-warn' }, report.disclaimers.map((d) => h('li', {}, d))),
      resultFacts(report.result, report.reason),
      h('p', { class: 'support' }, supportLine(report.rule.checkedAt)),
      h('section', { class: 'sheet-rule' }, h('h2', {}, 'The money rule'), ...ruleDetails(report.rule)),
      h('section', {}, h('h2', {}, 'Holdings'),
        report.holdings.map((s) =>
          h('div', {},
            h('h3', {}, `${s.kind === 'qorechain' ? 'QoreChain wallet (signature checked)' : s.type === 'wallet' ? 'Wallet (signature checked)' : 'Exchange (read-only key)'} ${s.label}`),
            h('p', { class: 'muted' }, `Read ${moment(s.checkedAt)}.`),
            h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
              h('thead', {}, h('tr', {}, h('th', {}, 'Asset'), h('th', { class: 'num' }, 'Amount'), h('th', { class: 'num' }, 'USD'))),
              h('tbody', {}, s.assets.map((a) => h('tr', {}, h('td', {}, `${a.symbol} ${a.chain.replace('-wallet', '')}`, a.thin ? h('span', { class: 'badge badge-warn thin' }, 'Thinly traded') : null), h('td', { class: 'num', 'data-label': 'Amount' }, shortAmount(a.amount)), h('td', { class: 'num', 'data-label': 'USD' }, usdValue(a.usd))))),
              h('tfoot', {}, h('tr', {}, h('th', { colspan: '2' }, 'Total'), h('td', { class: 'num', 'data-label': 'USD' }, money(s.totalUsd, 'USD')))),
            )),
            notCountedList(s),
            networkNotes(s),
          ),
        ),
        currency && report.result.crypto !== undefined ? h('p', {}, `All crypto in ${currency}: ${money(report.result.crypto, currency)} (${['QAR', 'OMR', 'JOD'].includes(currency) ? 'official fixed peg to the US dollar' : 'CoinStats exchange rate'}).`) : null,
      ),
    ),
    h('p', { id: 'copy-status', class: 'no-print', 'aria-live': 'polite' }),
  );
}

async function copyLink() {
  const status = document.getElementById('copy-status');
  try {
    await navigator.clipboard.writeText(report.verifyUrl);
    status.textContent = 'Verify link copied.';
  } catch {
    status.replaceChildren(h('textarea', { rows: '4', readonly: true }, report.verifyUrl));
  }
}

if (target) render();
