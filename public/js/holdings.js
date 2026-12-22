import { h, api, load, save, loading, fail, empty, money, inCurrency, moment, caseText, refreshSaved } from './common.js';

const $ = (id) => document.getElementById(id);
const walletStatus = $('wallet-status');
const exchangeStatus = $('exchange-status');

function renderCase() {
  const { case: input, rule } = load();
  $('case-summary').replaceChildren(
    input && rule
      ? h('p', { class: 'notice' }, `${caseText(input)} ${rule.found ? `Required: ${money(rule.amount, rule.currency)}.` : rule.perMonth ? `Monthly figure: ${money(rule.perMonth, rule.currency)}. Number of months not confirmed.` : 'No total could be confirmed.'} `, h('a', { href: '/check' }, 'Change'))
      : h('p', { class: 'notice notice-warn' }, 'You have not checked a money rule yet. ', h('a', { href: '/check' }, 'Start with the Readiness Check'), ' so we can compare your balances with it.'),
  );
  $('bank-label').textContent = rule?.currency ? `Money already in your bank, in ${rule.currency} (optional)` : 'Money already in your bank (optional)';
  // A rule with no confirmed figure has no currency, so the user names theirs.
  $('bank-currency').hidden = !rule || Boolean(rule.currency);
}

function renderBalances() {
  const { sources = [], rule } = load();
  const target = $('balances');
  if (!sources.length) return target.replaceChildren(empty('Nothing connected yet', 'Connect a wallet or exchange above to see your balances.'));
  const currency = rule?.found && rule.currency !== 'USD' ? rule.currency : null;
  const value = (usd, rates) => [h('td', { class: 'num' }, money(usd, 'USD')), currency ? h('td', { class: 'num' }, money(inCurrency(usd, currency, rates), currency)) : null];
  target.replaceChildren(
    ...sources.map(({ source, rates }) =>
      h('article', { class: 'card' },
        h('div', { class: 'row' },
          h('div', {}, h('h3', {}, `${source.type === 'wallet' ? 'Wallet' : 'Exchange'} ${source.label}`), h('p', { class: 'muted' }, `Read ${moment(source.checkedAt)}. ${source.ignored} spam or illiquid token${source.ignored === 1 ? '' : 's'} ignored.`)),
          h('button', { type: 'button', class: 'button button-second', onclick: () => remove(source.id) }, 'Remove'),
        ),
        source.assets.length
          ? h('div', { class: 'table-wrap' }, h('table', {},
              h('thead', {}, h('tr', {}, h('th', {}, 'Asset'), h('th', { class: 'num' }, 'Amount'), h('th', { class: 'num' }, 'USD'), currency ? h('th', { class: 'num' }, currency) : null)),
              h('tbody', {}, source.assets.map((a) =>
                h('tr', {},
                  h('td', {}, h('strong', {}, a.symbol), h('span', { class: 'muted block' }, [a.name, a.chain.replace('-wallet', '')].filter(Boolean).join(' · '))),
                  h('td', { class: 'num' }, a.amount ? a.amount.toLocaleString('en', { maximumFractionDigits: 6 }) : ''),
                  value(a.usd, rates),
                ),
              )),
              h('tfoot', {}, h('tr', {}, h('th', { colspan: '2' }, 'Total'), value(source.totalUsd, rates))),
            ))
          : h('p', {}, 'No countable balances were found here.'),
      ),
    ),
  );
}

function add({ source, rates, token }) {
  const sources = (load().sources || []).filter((s) => s.source.id !== source.id);
  save({ sources: [...sources, { source, rates, token }].slice(-6), report: null });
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

async function finish(challenge, signature) {
  loading(walletStatus, 'Signature received. Reading balances…');
  add(await api('wallet', { challenge, signature }));
  walletStatus.replaceChildren(h('p', { class: 'notice notice-ok' }, 'Wallet added. See your balances below.'));
}

async function run(buttonEl, work) {
  buttonEl.disabled = true;
  try {
    await work();
  } catch (error) {
    fail(walletStatus, error?.code === 4001 ? 'You cancelled the request in your wallet.' : error.message || 'The wallet did not respond.');
  } finally {
    buttonEl.disabled = false;
  }
}

$('connect-evm').addEventListener('click', (event) =>
  run(event.currentTarget, async () => {
    const provider = window.ethereum;
    if (!provider) return fail(walletStatus, 'No EVM wallet was found in this browser. Open this page in your wallet app’s browser, or use the paste option below.');
    loading(walletStatus, 'Waiting for your wallet…');
    const [address] = await provider.request({ method: 'eth_requestAccounts' });
    const { message, challenge } = await api('challenge', { kind: 'evm', address });
    const hex = `0x${Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    await finish(challenge, await provider.request({ method: 'personal_sign', params: [hex, address] }));
  }),
);

$('connect-solana').addEventListener('click', (event) =>
  run(event.currentTarget, async () => {
    const provider = window.phantom?.solana || window.solflare || window.solana;
    if (!provider) return fail(walletStatus, 'No Solana wallet was found in this browser. Open this page in your wallet app’s browser, or use the paste option below.');
    loading(walletStatus, 'Waiting for your wallet…');
    const connected = await provider.connect();
    const address = String(connected?.publicKey || provider.publicKey);
    const { message, challenge } = await api('challenge', { kind: 'solana', address });
    const signed = await provider.signMessage(new TextEncoder().encode(message), 'utf8');
    const bytes = signed.signature || signed;
    await finish(challenge, btoa(String.fromCharCode(...bytes)));
  }),
);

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
    ({ exchanges } = await api('exchanges'));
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
