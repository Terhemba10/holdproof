import { h, api, load, save, loading, fail, empty, money, inCurrency, moment, caseText, refreshSaved, shortAmount, usdValue, notCountedList, networkNotes, incomeAmount } from './common.js';
import { INCOME_NOTE, isIncomeRule } from './reason.js';
import { watchWallets, walletProblem } from './wallets.js';
import { EVM } from './chains.js';

const $ = (id) => document.getElementById(id);
const walletStatus = $('wallet-status');
const exchangeStatus = $('exchange-status');

function renderCase() {
  const { case: input, rule } = load();
  $('case-summary').replaceChildren(
    input && rule
      ? h('p', { class: 'notice' }, `${caseText(input)} ${isIncomeRule(rule) ? `${incomeAmount(rule)}. ${INCOME_NOTE}.${rule.savingsRoute ? ' A savings route is quoted on the Readiness Check.' : ''}` : rule.places ? `${rule.places.map((p) => `${p.place}: ${p.total === null ? `${money(p.amount, rule.currency)} a month` : money(p.total, rule.currency)}`).join('. ')}. Use the line that applies to you; the result uses the highest.` : rule.found ? `Required: ${money(rule.amount, rule.currency)}.` : rule.perMonth ? `Monthly figure: ${money(rule.perMonth, rule.currency)}. Number of months not confirmed.` : 'No total could be confirmed.'} `, h('a', { href: '/check' }, 'Change'))
      : h('p', { class: 'notice notice-warn' }, 'You have not checked a money rule yet. ', h('a', { href: '/check' }, 'Start with the Readiness Check'), ' so we can compare your balances with it.'),
  );
  $('bank-label').textContent = rule?.currency ? `Money already in your bank, in ${rule.currency} (optional)` : 'Money already in your bank (optional)';
  // A rule with no confirmed figure has no currency, so the user names theirs.
  $('bank-currency').hidden = !rule || Boolean(rule.currency);
}

function assetsTable(source, rates, currency) {
  if (!source.assets.length) return h('div', {}, h('p', {}, 'No countable balances were found here.'), notCountedList(source));
  const value = (usd) => [h('td', { class: 'num', 'data-label': 'USD' }, usdValue(usd)), currency ? h('td', { class: 'num', 'data-label': currency }, money(inCurrency(usd, currency, rates), currency)) : null];
  return h('div', {}, h('div', { class: 'table-wrap' }, h('table', { class: 'stack' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Asset'), h('th', { class: 'num' }, 'Amount'), h('th', { class: 'num' }, 'USD'), currency ? h('th', { class: 'num' }, currency) : null)),
    h('tbody', {}, source.assets.map((a) =>
      h('tr', {},
        h('td', {}, h('strong', {}, a.symbol), h('span', { class: 'muted block' }, [a.name, a.chain.replace('-wallet', '')].filter(Boolean).join(' · ')), a.thin ? h('span', { class: 'badge badge-warn' }, 'Thinly traded') : null),
        h('td', { class: 'num', 'data-label': 'Amount' }, shortAmount(a.amount)),
        value(a.usd),
      ),
    )),
    h('tfoot', {}, h('tr', {}, h('th', { colspan: '2' }, 'Total'), value(source.totalUsd))),
  )), notCountedList(source));
}

/** A picker for the networks not read yet. A failed one can be picked to try again. */
function otherNetworks(id) {
  const stored = () => (load().sources || []).find((s) => s.source.id === id);
  const done = stored().source.checked || [];
  const select = h('select', { 'aria-label': 'Check another network' }, h('option', { value: '' }, 'Check another network…'), EVM.filter((n) => !done.includes(n.name)).map((n) => h('option', { value: n.id }, n.name)));
  const status = h('div', { 'aria-live': 'polite' });
  select.addEventListener('change', async () => {
    if (!select.value) return;
    select.disabled = true;
    loading(status, 'Reading that network…');
    try {
      const { readings, rates } = await api('wallet', { token: stored().token, network: select.value });
      add(...readings.map((r) => ({ ...r, rates })));
    } catch (error) {
      fail(status, error.message);
      select.disabled = false;
      select.value = '';
    }
  });
  return h('div', { class: 'other-network' }, select, status);
}

function renderBalances() {
  const { sources = [], rule } = load();
  const target = $('balances');
  if (!sources.length) return target.replaceChildren(empty('Nothing connected yet', 'Connect a wallet or exchange above to see your balances.'));
  const currency = rule?.found && rule.currency !== 'USD' ? rule.currency : null;
  target.replaceChildren(
    ...sources.map(({ source, rates }) =>
      h('article', { class: 'card' },
        h('div', { class: 'row' },
          h('div', {}, h('h3', {}, `${source.kind === 'qorechain' ? 'QoreChain wallet' : source.type === 'wallet' ? 'Wallet' : 'Exchange'} ${source.label}`), h('p', { class: 'muted' }, `Read ${moment(source.checkedAt)}.`)),
          h('button', { type: 'button', class: 'button button-second', onclick: () => remove(source.id) }, 'Remove'),
        ),
        assetsTable(source, rates, currency),
        networkNotes(source),
        source.kind === 'evm' ? otherNetworks(source.id) : null,
      ),
    ),
  );
}

function add(...added) {
  const ids = new Set(added.map((a) => a.source.id));
  const sources = (load().sources || []).filter((s) => !ids.has(s.source.id));
  save({ sources: [...sources, ...added].slice(-10), report: null });
  renderBalances();
}

function remove(id) {
  save({ sources: (load().sources || []).filter((s) => s.source.id !== id), report: null });
  renderBalances();
}

const currencyNames = new Intl.DisplayNames(['en'], { type: 'currency' });
$('result-form').elements.bankCurrency.append(
  h('option', { value: '' }, 'Choose a currency'),
  ...Intl.supportedValuesOf('currency').map((code) => h('option', { value: code }, `${code} ${currencyNames.of(code)}`)),
);

// Wallets
let pending = null;

async function finish(challenge, signature, chainId) {
  loading(walletStatus, 'Signature received. Reading balances…');
  const { readings, rates } = await api('wallet', { challenge, signature, chainId });
  add(...readings.map((r) => ({ ...r, rates })));
  walletStatus.replaceChildren(h('p', { class: 'notice notice-ok' }, 'Wallet added. See your balances below.'));
}

async function run(buttonEl, work) {
  buttonEl.disabled = true;
  try {
    await work();
  } catch (error) {
    fail(walletStatus, error.message || 'Something went wrong. Please try again.');
  } finally {
    buttonEl.disabled = false;
  }
}

// Extension wallets
const wallets = watchWallets();
const choices = $('wallet-choices');
let busy = false;

/** A message with a button that does the same thing again. */
function problem(text, again) {
  walletStatus.replaceChildren(h('p', { class: 'notice notice-error', role: 'alert' }, text), h('button', { type: 'button', class: 'button button-second', onclick: again }, 'Try again'));
}

/** Connect, sign, then read the balances. `expected` is an address the visitor is verifying. */
async function use(wallet, expected) {
  if (busy) return;
  busy = true;
  choices.replaceChildren();
  let step = 'wallet';
  try {
    loading(walletStatus, `Open ${wallet.name} and approve the connection. If it is locked, unlock it there.`);
    const { addresses, sign, chainId } = await wallet.connect();
    const same = (a) => (wallet.kind === 'evm' ? a.toLowerCase() === expected.toLowerCase() : a === expected);
    const address = expected ? addresses.find(same) : addresses[0];
    if (!address) return problem(`${wallet.name} is on a different address. Switch to ${expected} in the wallet, then try again.`, () => use(wallet, expected));
    step = 'server';
    const { message, challenge } = await api('challenge', { kind: wallet.kind, address });
    step = 'wallet';
    loading(walletStatus, `Now sign the message in ${wallet.name}. It is not a transaction.`);
    const signature = await sign(message, address);
    step = 'server';
    await finish(challenge, signature, chainId);
    if (expected) clearPreview();
  } catch (error) {
    problem(step === 'wallet' ? walletProblem(error, wallet.name) : error.message, () => use(wallet, expected));
  } finally {
    busy = false;
  }
}

const walletButton = (wallet, expected) =>
  h('button', { type: 'button', class: 'button button-second wallet-choice', onclick: () => use(wallet, expected) },
    wallet.icon ? h('img', { src: wallet.icon, alt: '', width: '24', height: '24' }) : h('span', { class: 'wallet-letter', 'aria-hidden': 'true' }, wallet.name.slice(0, 1)),
    h('span', {}, wallet.name),
  );

/** One wallet opens at once. Several are offered by name and icon. */
function pick(kind, expected) {
  if (busy) return;
  choices.replaceChildren();
  walletStatus.replaceChildren();
  // Some extensions announce themselves late, so ask again each time.
  wallets.ask();
  const found = wallets.list(kind);
  if (!found.length) {
    return problem(`No ${{ evm: 'EVM', solana: 'Solana', bitcoin: 'Bitcoin', tron: 'Tron', qorechain: 'QoreChain' }[kind]} wallet was found in this browser. Install or enable one, or open this page in your wallet app's browser. You can also sign somewhere else below.`, () => pick(kind, expected));
  }
  if (found.length === 1) return use(found[0], expected);
  choices.replaceChildren(h('p', {}, 'Choose a wallet:'), h('div', { class: 'actions' }, found.map((w) => walletButton(w, expected))));
}

$('connect-evm').addEventListener('click', () => pick('evm'));
$('connect-solana').addEventListener('click', () => pick('solana'));
$('connect-qorechain').addEventListener('click', () => pick('qorechain'));
$('connect-bitcoin').addEventListener('click', () => pick('bitcoin'));
$('connect-tron').addEventListener('click', () => pick('tron'));

// View by address: kept in this page only, never saved with the counted balances.
const viewStatus = $('view-status');
const previewResult = $('preview-result');

function clearPreview() {
  previewResult.replaceChildren();
  viewStatus.replaceChildren();
}

function signElsewhere(kind, address) {
  const form = $('manual-form');
  form.elements.kind.value = kind;
  form.elements.address.value = address;
  $('manual').open = true;
  form.requestSubmit();
  $('manual').scrollIntoView();
}

function showPreview({ preview, rates }) {
  const rule = load().rule;
  const currency = rule?.found && rule.currency !== 'USD' ? rule.currency : null;
  previewResult.replaceChildren(
    h('article', { class: 'card card-preview' },
      h('p', { class: 'badge badge-warn' }, 'Preview only: ownership not verified'),
      h('h3', {}, `Address ${preview.label}`),
      h('p', { class: 'muted' }, `Read ${moment(preview.checkedAt)}. Not counted in your result or report.`),
      assetsTable(preview, rates, currency),
      networkNotes(preview),
      h('p', { class: 'actions' },
        h('button', { type: 'button', class: 'button', onclick: () => { pick(preview.kind, preview.address); choices.scrollIntoView({ block: 'center' }); } }, 'Verify ownership'),
        h('button', { type: 'button', class: 'button button-second', onclick: () => signElsewhere(preview.kind, preview.address) }, 'Sign somewhere else'),
        h('button', { type: 'button', class: 'button button-second', onclick: clearPreview }, 'Remove'),
      ),
    ),
  );
}

$('view-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  previewResult.replaceChildren();
  loading(viewStatus, 'Reading balances…');
  try {
    const data = await api('preview', Object.fromEntries(new FormData(form)));
    viewStatus.replaceChildren();
    showPreview(data);
  } catch (error) {
    fail(viewStatus, error.message);
  } finally {
    button.disabled = false;
  }
});

$('manual-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  run(form.querySelector('button'), async () => {
    pending = await api('challenge', Object.fromEntries(new FormData(form)));
    $('challenge-text').value = pending.message;
    $('signature-form').hidden = false;
    walletStatus.replaceChildren();
  });
});

$('copy-message').addEventListener('click', async (event) => {
  const target = event.currentTarget;
  try {
    await navigator.clipboard.writeText($('challenge-text').value);
    target.textContent = 'Copied';
  } catch {
    $('challenge-text').select();
  }
});

$('signature-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const signature = form.elements.signature.value.trim();
  if (!pending || !signature) return fail(walletStatus, 'Paste the signature first.');
  run(form.querySelector('button[type=submit]'), () => finish(pending.challenge, signature));
});

// Exchanges
const exchangeForm = $('exchange-form');
const select = $('exchange-select');
let exchanges = [];
const COMMON = ['binance', 'coinbase', 'kraken', 'bybit', 'okx', 'kucoin'];

async function loadExchanges() {
  try {
    ({ exchanges } = await api('exchange'));
    const option = (e) => h('option', { value: e.id }, e.name);
    const common = exchanges.filter((e) => COMMON.includes(e.id));
    select.replaceChildren(
      h('option', { value: '' }, 'Choose an exchange'),
      common.length ? h('optgroup', { label: 'Common' }, common.map(option)) : '',
      h('optgroup', { label: 'All' }, exchanges.map(option)),
    );
    select.disabled = false;
  } catch (error) {
    select.replaceChildren(h('option', { value: '' }, 'Exchanges unavailable'));
    exchangeStatus.replaceChildren(h('p', { class: 'notice notice-error' }, error.message), h('button', { type: 'button', class: 'button button-second', onclick: () => { exchangeStatus.replaceChildren(); loadExchanges(); } }, 'Try again'));
  }
}

select.addEventListener('change', () => {
  const chosen = exchanges.find((e) => e.id === select.value);
  $('exchange-fields').replaceChildren(
    ...(chosen?.fields || []).map((f) => h('label', {}, f.name, h('input', { type: 'password', 'data-key': f.key, autocomplete: 'off', spellcheck: 'false', required: true }))),
  );
});

exchangeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const inputs = [...$('exchange-fields').querySelectorAll('input')];
  if (!select.value || inputs.some((i) => !i.value)) return fail(exchangeStatus, 'Choose an exchange and fill in every key field.');
  if (!exchangeForm.elements.consent.checked) return fail(exchangeStatus, 'Tick the consent box before connecting an exchange.');
  const button = exchangeForm.querySelector('button');
  button.disabled = true;
  loading(exchangeStatus, 'Reading balances. A first sync can take a little while.');
  try {
    const fields = Object.fromEntries(inputs.map((i) => [i.dataset.key, i.value]));
    add(await api('exchange', { connectionId: select.value, consent: true, fields }));
    exchangeStatus.replaceChildren(h('p', { class: 'notice notice-ok' }, 'Exchange added. You can now delete the API key at your exchange.'));
  } catch (error) {
    fail(exchangeStatus, error.message);
  } finally {
    inputs.forEach((i) => (i.value = ''));
    button.disabled = false;
  }
});

// Result
$('result-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = $('result-status');
  const { rule, ruleToken, sources = [] } = load();
  if (!ruleToken) return fail(status, 'Run the Readiness Check first, so there is a rule to compare with.');
  if (!sources.length) return fail(status, 'Connect a wallet or exchange first.');
  if (form.elements.bank.validity.badInput || Number(form.elements.bank.value) < 0) return fail(status, 'Enter the bank balance as a positive number, or leave it empty.');
  const bankCurrency = rule?.currency || form.elements.bankCurrency.value;
  if (form.elements.bank.value !== '' && !bankCurrency) return fail(status, 'Choose the currency of your bank balance.');
  const button = form.querySelector('button');
  button.disabled = true;
  loading(status, 'Working out your result…');
  try {
    const { report } = await api('readiness', { ruleToken, balanceTokens: sources.map((s) => s.token), bank: form.elements.bank.value, bankCurrency });
    save({ report });
    location.assign('/report');
  } catch (error) {
    fail(status, error.message);
    button.disabled = false;
  }
});

renderCase();
refreshSaved().then(renderCase);
renderBalances();
loadExchanges();
