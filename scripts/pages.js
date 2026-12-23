const head = (title, intro) => `<div class="page-head"><h1>${title}</h1><p class="lead">${intro}</p></div>`;
const noscript = '<noscript><p class="notice notice-error">This page needs JavaScript.</p></noscript>';

export const pages = [
  {
    file: 'index.html',
    path: '/',
    title: 'HoldProof: is your money ready for your application?',
    description: 'Check the official money rule for your move, prove your crypto holdings and see what is missing.',
    split: `
<section class="home-light">
  <img src="/logo.svg" alt="HoldProof, Proof of Funds" class="brand-logo">
  <h1>Know if your money is ready to apply</h1>
  <p class="lead">HoldProof checks the official money rule for your move, reads your crypto balances and shows what is still missing.</p>
  <p><a class="button" href="/check">Check my readiness</a></p>
  <nav class="home-links" aria-label="More pages"><a href="/holdings">My Holdings</a><a href="/report">Report</a><a href="/verify">Verify a report</a><a href="/how-it-works">How It Works</a></nav>
  <p class="home-note">Supporting evidence, not an official proof of funds.</p>
</section>
<section class="home-dark" aria-labelledby="features-title">
  <h2 id="features-title">From crypto savings to a clear answer</h2>
  <p>For people moving to study, work or rent who have to show money.</p>
  <ul class="features">
      <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/></svg><div><h3>Official money rules</h3><p>Searched live on government pages of your destination, with links and exact quotes.</p></div></li>
      <li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12.5h2M6 6l9-3 1 3"/></svg><div><h3>Your wallet, proven</h3><p>Sign a free message with your wallet, or connect an exchange with a read-only key.</p></div></li>
      <li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/></svg><div><h3>The gap and the date</h3><p>See what must be in a bank, what is missing and when to convert by.</p></div></li>
      <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 17v3h-3"/></svg><div><h3>A report anyone can check</h3><p>A QR code carries the signed figures and works for 7 days.</p></div></li>
  </ul>
  <p><a href="/how-it-works">See how it works &rarr;</a></p>
</section>`,
    body: `
<section aria-labelledby="steps-title">
  <h2 id="steps-title">How it works</h2>
  <ol class="steps">
    <li><h3>Tell us your move</h3><p>Choose your nationality, where you live, where you are going, why, and when you plan to apply. We search official government pages for the money rule and show the exact quotes.</p></li>
    <li><h3>Show what you hold</h3><p>Sign a free message with your wallet, or connect an exchange with a read-only key. Balances are read by our server, not typed in by you.</p></li>
    <li><h3>See what is missing</h3><p>Get the gap, how much needs to be in a bank and the date to convert by. Download a report that anyone can check.</p></li>
  </ol>
</section>

<section aria-labelledby="report-title" class="split">
  <div>
    <h2 id="report-title">What the report contains</h2>
    <ul class="ticks">
      <li>Your case: countries, purpose and application date</li>
      <li>The money rule, with official links and exact quotes</li>
      <li>Balances in US dollars and in the rule's currency, with the time they were read</li>
      <li>Your readiness result, the gap and the date to convert by</li>
      <li>A QR code that opens the signed figures on our Verify page for 7 days</li>
    </ul>
  </div>
  <div class="card card-quiet">
    <h2>What it does not prove</h2>
    <ul class="plain">
      <li>It is not an official proof of funds and no government endorses it.</li>
      <li>A wallet signature shows control of a key, not the owner's legal name.</li>
      <li>It shows balances at one moment, not where the money came from or how long you held it.</li>
      <li>It does not replace a bank statement or legal advice. Always check the official page before you apply.</li>
    </ul>
  </div>
</section>`,
  },
  {
    file: 'check.html',
    path: '/check',
    title: 'Readiness Check | HoldProof',
    description: 'Find the official money rule for your case.',
    script: 'check',
    body: `
${head('Readiness Check', 'Tell us about your move. We search official government pages for the money rule that applies.')}
${noscript}
<form id="case-form" class="card" novalidate>
  <div class="fields">
    <label>Nationality<select name="nationality" required></select></label>
    <label>Country of residence<select name="residence" required></select></label>
    <label>Destination<select name="destination" required></select></label>
    <label>Purpose<select name="purpose" required></select></label>
    <label>Application date<input type="date" name="applicationDate" required></label>
  </div>
  <p class="actions"><button type="submit" class="button">Find the money rule</button></p>
  <p class="muted">5 free new checks per day per visitor. Results someone already researched are free and instant.</p>
</form>
<div id="rule" aria-live="polite"></div>`,
  },
  {
    file: 'holdings.html',
    path: '/holdings',
    title: 'My Holdings | HoldProof',
    description: 'Connect a wallet or exchange to read your balances.',
    script: 'holdings',
    body: `
${head('My Holdings', 'Add the wallets and exchange accounts you want to count. Every token is listed, and only those that could be sold are counted.')}
${noscript}
<div id="case-summary"></div>
<div class="grid-2">
  <section class="card" aria-labelledby="wallet-title">
    <h2 id="wallet-title">Wallet</h2>
    <p>Sign a free message to show you control the wallet. It is not a transaction. The message expires in 10 minutes.</p>
    <p class="actions">
      <button type="button" class="button" id="connect-evm">Connect EVM wallet</button>
      <button type="button" class="button button-second" id="connect-solana">Connect Solana wallet</button>
      <button type="button" class="button button-second" id="connect-bitcoin">Connect Bitcoin wallet</button>
      <button type="button" class="button button-second" id="connect-tron">Connect Tron wallet</button>
      <button type="button" class="button button-second" id="connect-qorechain">Connect QoreChain wallet (QoreX)</button>
    </p>
    <div id="wallet-choices"></div>
    <div id="wallet-status" aria-live="polite"></div>
    <details id="view">
      <summary>View by address</summary>
      <p class="hint">Look at a public address without signing. It is never counted in your result or report.</p>
      <form id="view-form" novalidate>
        <label>Wallet type<select name="kind"><option value="evm">EVM</option><option value="solana">Solana</option></select></label>
        <label>Public address<input name="address" autocomplete="off" spellcheck="false" required></label>
        <p class="actions"><button type="submit" class="button button-second">View balances</button></p>
      </form>
      <div id="view-status" aria-live="polite"></div>
      <div id="preview-result"></div>
    </details>
    <details id="manual">
      <summary>Sign somewhere else and paste the signature</summary>
      <form id="manual-form" novalidate>
        <label>Wallet type<select name="kind"><option value="evm">EVM</option><option value="solana">Solana</option><option value="bitcoin">Bitcoin</option><option value="tron">Tron</option></select></label>
        <label>Wallet address<input name="address" autocomplete="off" spellcheck="false" required></label>
        <p class="actions"><button type="submit" class="button button-second">Create message</button></p>
      </form>
      <form id="signature-form" hidden novalidate>
        <label>Sign exactly this message<textarea id="challenge-text" rows="9" readonly></textarea></label>
        <p class="actions"><button type="button" class="button button-second" id="copy-message">Copy message</button></p>
        <label>Signature<textarea name="signature" rows="3" autocomplete="off" spellcheck="false" required></textarea></label>
        <p class="actions"><button type="submit" class="button">Check signature</button></p>
      </form>
    </details>
  </section>
  <section class="card" aria-labelledby="exchange-title">
    <h2 id="exchange-title">Exchange</h2>
    <p>One account per exchange. Use a <strong>read-only</strong> API key. Turn off trading and withdrawals when you create it, and delete it afterwards.</p>
    <details>
      <summary>How to make a read-only API key</summary>
      <ol>
        <li>Sign in to your exchange on its own website or app.</li>
        <li>Find <strong>API keys</strong> or <strong>API management</strong>, usually under your account or security settings.</li>
        <li>Create a new key and give it a name such as HoldProof.</li>
        <li>Allow <strong>reading only</strong>. Leave trading, withdrawals and transfers off.</li>
        <li>Copy the key and secret (and passphrase, if the exchange gives one) into the form below.</li>
        <li>When your balances appear, delete the key at the exchange.</li>
      </ol>
      <p class="hint">HoldProof never asks for your exchange password or a wallet recovery phrase. Do not type them anywhere here.</p>
    </details>
    <form id="exchange-form" autocomplete="off" novalidate>
      <label>Exchange<select name="connectionId" id="exchange-select" disabled><option value="">Loading exchanges…</option></select></label>
      <div id="exchange-fields"></div>
      <label class="check"><input type="checkbox" name="consent"> <span>I agree to send this read-only key to HoldProof's server, which passes it to CoinStats once to read my balances. HoldProof does not store it.</span></label>
      <p class="actions"><button type="submit" class="button">Connect exchange</button></p>
    </form>
    <div id="exchange-status" aria-live="polite"></div>
  </section>
</div>
<section aria-labelledby="balances-title">
  <h2 id="balances-title">Balances</h2>
  <div id="balances" aria-live="polite"></div>
</section>
<section class="card" aria-labelledby="result-title">
  <h2 id="result-title">Your readiness result</h2>
  <form id="result-form" novalidate>
    <label><span id="bank-label">Money already in your bank (optional)</span><input type="number" name="bank" min="0" step="0.01" inputmode="decimal"></label>
    <label id="bank-currency" hidden><span>Currency of that money</span><select name="bankCurrency"></select></label>
    <p class="hint">You type this yourself, so the report marks it as not verified.</p>
    <p class="actions"><button type="submit" class="button">Get my result and report</button></p>
  </form>
  <div id="result-status" aria-live="polite"></div>
</section>`,
  },
  {
    file: 'report.html',
    path: '/report',
    title: 'Report | HoldProof',
    description: 'Your readiness result and report.',
    script: 'report',
    body: `
${noscript}
<div id="report" aria-live="polite"></div>`,
  },
  {
    file: 'verify.html',
    path: '/verify',
    title: 'Verify a report | HoldProof',
    description: 'Check that a HoldProof report is genuine and unchanged.',
    script: 'verify',
    body: `
${head('Verify a report', 'Scan the QR code on a report, or paste its link or code here. Then compare the figures below with the document you were given.')}
${noscript}
<form id="verify-form" class="card" novalidate>
  <label>Report link or code<textarea name="token" rows="3" autocomplete="off" spellcheck="false" required></textarea></label>
  <p class="actions"><button type="submit" class="button">Verify</button></p>
</form>
<div id="verify-result" aria-live="polite"></div>`,
  },
  {
    file: 'how-it-works.html',
    path: '/how-it-works',
    title: 'How it works | HoldProof',
    description: 'How HoldProof finds rules, reads balances, uses AI and signs reports.',
    body: `
${head('How It Works', 'What happens to your information, and where the limits are.')}
<div class="prose">
<h2>Saved rules</h2>
<p>A few common cases have a rule read by hand from an official page. It is shown as "Verified saved rule" only after the site owner approves it and only while its quote was seen on the page in the last 3 weeks. A weekly job rechecks every quote and flags any that changed. Every other result is searched live and marked "Not yet verified".</p>
<h2>Finding the money rule</h2>
<p>Tavily searches the web. Our code then keeps only official government pages for your destination. Google Gemini reads those pages and proposes an amount with a quote. Code checks that each quote appears word for word on the page and contains the amount. Anything that fails is dropped. If nothing passes, we tell you that no official page supported an answer.</p>
<h2>Reading your balances</h2>
<p>A wallet signature shows you control the key for an address. It does not show your legal name. For exchanges you give a read-only API key after consenting. It is used once to ask CoinStats for balances and is never stored or logged. Balances come from the CoinStats API. You can also paste a public address to preview its balances without signing. A preview is never counted, never appears in a report and is limited to a few a day.</p>
<h2>Daily limit and what we keep</h2>
<p>Each visitor can run 5 new rule searches a day. People behind one internet address, such as a shared Wi-Fi, hotspot or mobile carrier, can run 10 between them. The whole site also has a daily total, because the free AI allowance is small. A search that fails, or ends with no amount, does not use up one of your checks; one that ends with no amount still counts toward the site total. To count searches we set one cookie and keep a scrambled, one-way code made from your internet address, never the address itself. The counts are deleted after about a day.</p>
<p>If the reader picks no amount but official pages carry money figures about living costs or required funds, we read those passages once more. If it is still unclear we show up to three of the sentences, give no total and store nothing.</p>
<p>A researched rule is kept by destination, purpose and application month and given to the next person who needs it, free and at once. If the official pages mention conditions for some nationalities, residents or groups, it is kept for that nationality and residence only. It is kept for at most 24 hours and never past 31 December. After 6 hours we read its official pages again, without AI, and confirm each quote is still there; if one is gone we search again. The copy saved in your tab follows the same rules. You can ask for a new search an hour after the last one.</p>
<h2>Dates and disagreements</h2>
<p>Each figure shows the dates written on its official page. "No date on the page" means we found none in the text we read. When official pages give different figures we show them all. We use the highest, unless a lower one has a newer "applies from" date, and we mark older ones as superseded. Where the amount differs by place, we show each place and never add them together.</p>
<p>Each purpose has its own search, and a figure is shown only if its page wrote it for that purpose. A student figure never answers a renting, work, visit, sponsorship or residence question. If we find no official money rule for your purpose, we say so.</p>
<p>For study we use only figures for an adult student, not for children, dependants, researchers, job seekers or workers.</p>
<p>A balance is counted only after a signature proves you control the address. Balances come from CoinStats, and QOR from QoreChain's own public service, never from an address your wallet or you supply. A network that could not be read is named as failed, not shown as zero. Tokens that also appear on an empty address are removed.</p>
<p>Every token with a balance is listed. It is counted if it has a market price and what you hold is worth no more than 10% of its trading over 24 hours. Large well-known coins and stablecoins are always counted when priced. A counted token with under USD 100,000 of daily trading is labelled "Thinly traded". The rest are listed under "Not counted" with the reason: no market price, too little trading, or a name containing a link or "claim". They are never added to the total.</p>
<h2>The calculations</h2>
<ul>
<li>Crypto counts towards the requirement only if an official page says so. Otherwise the whole amount must be in a bank.</li>
<li>When crypto must be converted, we add a 5% margin for price moves and fees.</li>
<li>The date to convert by is your application date, minus any confirmed holding period, minus 3 days.</li>
</ul>
<p>No AI does any money or date arithmetic.</p>
<h2>Reports and verification</h2>
<p>The server signs each report. The QR code carries the key figures and the signature, so any change to them is detected. It expires after 7 days. We keep no database of reports. The code checks the figures in the signed data, not the printed page, so compare the two.</p>
<h2>What HoldProof cannot do</h2>
<ul>
<li>It is not an official proof of funds and is not endorsed by any government.</li>
<li>It cannot show where money came from or how long you have held it.</li>
<li>Official pages can change or be incomplete. Visa officers decide, not HoldProof.</li>
<li>Smart contract wallets cannot sign in the way we check.</li>
<li>Balances are read one at a time, so money moved between your own wallets within the hour could be counted twice.</li>
<li>A quote proves the page says it, not that the AI picked the right visa category. Read the linked page.</li>
<li>Exchange rates come from CoinStats. The Qatari riyal, Omani rial and Jordanian dinar are not listed there, so their official US dollar pegs are used.</li>
<li>An EVM wallet is read on Ethereum, BNB Smart Chain, Base, Polygon, Arbitrum, Avalanche, Optimism and the network it is on. You can ask for other networks. Solana, Bitcoin, Tron and QoreChain are read for their own wallets.</li>
<li>A Bitcoin wallet often uses several addresses. Only the address you sign with is read, so sign each one that holds money.</li>
<li>Only spendable QOR is counted. Staked or locked QOR is left out.</li>
<li>Each day the whole site can read a limited number of balances.</li>
</ul>
<p class="actions"><a class="button" href="/check">Check my readiness</a></p>
</div>`,
  },
  {
    file: '404.html',
    path: '',
    title: 'Page not found | HoldProof',
    description: 'This page does not exist.',
    body: `${head('Page not found', 'The page you asked for does not exist.')}<p class="actions"><a class="button" href="/">Go to the home page</a></p>`,
  },
];
