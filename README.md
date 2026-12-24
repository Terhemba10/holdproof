[![Watch the HoldProof demo video](demo/HoldProof-thumbnail.png)](https://youtu.be/vzArkU_WJNk)

**Live app: https://holdproof-puce.vercel.app** · [Demo video](https://youtu.be/vzArkU_WJNk)

# HoldProof

[![Built with CoinStats API](https://img.shields.io/badge/Built%20with-CoinStats%20API-146DFF)](https://coinstats.app/api-docs)

**Am I ready to apply with my money, and what is missing?**

> HoldProof reports are **supporting evidence, not official proof of funds**. No government endorses them.

## The problem, who it is for, and what it does

Moving abroad often means showing that you have a certain amount of money. If part of your savings is in crypto, it is hard to know the amount, whether crypto counts, how much has to sit in a bank, and by when.

HoldProof is for people relocating for study, work, rent or sponsorship whose savings are partly in crypto. It:

1. takes your nationality, residence, destination, purpose and application date;
2. looks for the money rule on official government pages and shows the links and exact quotes;
3. reads your balances after you sign a wallet message or connect an exchange with a read-only key;
4. compares the two, and gives a report that anyone can check.

If it cannot prove a figure from an official page, it does not give one.

## Features

**Readiness Check** (`/check`)
- Searches, then keeps only official pages of the destination country.
- Shows each figure with its quote, link and the date written on the page. Differing figures are all shown, with the one used marked.
- A monthly figure with no confirmed number of months is shown per month, with no total.
- Where no fixed amount is given, it says so and quotes the page.
- If no figure can be confirmed but official pages carry money figures, it shows up to three of those sentences.
- A failed or refused search keeps your previous result and says which case it belongs to.

**My Holdings** (`/holdings`)
- EVM wallets, Solana, Bitcoin, Tron and QoreChain (QoreX), proven by a free signed message. You can also sign elsewhere and paste the signature (not for QoreChain).
- EVM wallets are read on Ethereum, BNB Smart Chain, Base, Polygon, Arbitrum, Avalanche, Optimism and the wallet's own network, with more on request. Each network read or failed is listed.
- Exchanges with a read-only API key, from the list CoinStats supports.
- Balances in US dollars, and in the rule's currency when the rule has a confirmed total.
- Money already in your bank, typed by you and marked as not verified. If the rule has no currency, you choose it.

**Report** (`/report`)
- Verdict: ready, convert crypto to bank money, short, not enough time, or no result.
- The gap, the amount that must be in a bank and the date to convert by (3-day buffer, 5% margin).
- The rule with its quotes, your holdings and a QR code. Save it as a PDF from the print window.

**Verify** (`/verify`)
- Paste a report link or code, or open the QR link. It shows the signed figures, or says the code was changed or has expired (7 days).

**How It Works** (`/how-it-works`)
- Plain explanation of the checks, limits and what is kept.

## Screenshots

![Home page](demo/screenshots/1-home.jpg)
*Home: what HoldProof checks, and the way in.*

<img src="demo/screenshots/2-money-rule-france.jpg" alt="Money rule for study in France" width="360">

*Money rule for study in France: the figure used, older figures marked superseded, each with its quote and official link.*

![Readiness report with QR code](demo/screenshots/4-report.jpg)
*Report: no confirmed total for this case, so no verdict. The bank money is marked as not verified.*

![Verify page showing a genuine report](demo/screenshots/5-verify.jpg)
*Verify: the signed figures, shown as genuine and unchanged.*

## Tech stack and architecture

| Part | What is used |
|---|---|
| Pages | Static HTML, CSS and plain JavaScript (ES modules) in `public/` |
| Server | Vercel serverless functions in `api/`, shared code in `lib/` |
| Storage | Upstash Redis (daily counters and researched rules). No user database and no login |
| Official pages | Tavily search and extract |
| Reading pages | Google Gemini Interactions API, `store: false`. Models in order: `gemini-3.8-flash` (or `GEMINI_MODEL`), `gemini-3.6-flash`, `gemini-3.5-flash-lite` |
| Balances and rates | CoinStats API. QAR, OMR and JOD use their official US dollar pegs |
| Signing | `@noble/curves`, `@noble/hashes`, `@scure/base` for wallet signatures; HMAC-SHA256 for tokens |
| QR code | `qrcode` |

```mermaid
flowchart TD
  C[Your case] --> K{Stored answer?}
  K -- yes, under 6 hours --> R[Money rule]
  K -- yes, older --> X[Re-read cited pages, no AI] --> R
  K -- no --> S[Tavily search] --> O[Keep official pages of the destination]
  O --> G[Gemini proposes figures with quotes]
  G --> V[Code checks every quote] --> R

  W[Wallet signature or exchange key] --> B[CoinStats balances] --> F[Count what could be sold, list the rest] --> T[Signed balance token]

  R --> M[All sums done in code]
  T --> M
  M --> P[Signed report and QR] --> Y[Verify page checks the signature]
```

### How a money rule is found

1. **Search** (`lib/rules.js`, `findSources`). Two Tavily searches, one of them restricted to the destination's official domains. Study cases for France, the United States and Australia get one more.
2. **Official pages only** (`lib/official.js`). Government domain patterns of the destination country plus a hand-kept list. At most six pages.
3. **Read** (`lib/gemini.js`). Long pages are cut to the passages about money. Gemini returns amounts, holding period and crypto stance, each with a quote. It is told to treat page text as untrusted data.
4. **Check** (`checkExtraction`). Each quote must be on that official page, an amount quote must contain the amount, and the currency must be supported. Months and holding periods must be stated. "Crypto is accepted" needs a crypto quote with no refusal in it. Totals are computed in code.
5. **Second read.** If no amount comes back but official pages carry money figures about living costs or required funds, only those passages are read once more, within the same 85-second AI budget.
6. **Store.** Only answers with a confirmed figure or a quoted "no fixed amount" are kept.

### How balances are read

For wallets, the server issues a message that expires in 10 minutes. You sign it, and the server checks the signature (`lib/signatures.js`) before reading balances from CoinStats, or from `api.qore.host` for QOR. For exchanges, your key is passed to CoinStats. `lib/holdings.js` counts a token if it has a price and what you hold is at most 10% of its 24-hour trading (large well-known coins always), and lists the rest as not counted. The result is returned with a signed token, valid for one hour, so the browser cannot edit the figures that go into a report.

### How a report is signed and verified

`api/readiness.js` accepts only signed rule and balance tokens. `lib/report.js` signs a small summary with `REPORT_SECRET`, valid 7 days, and puts it in a link after `#t=`. The QR code holds that link. The Verify page sends the code to `api/verify.js`, which recomputes the signature. Any change breaks it. The code is **signed, not encrypted**: anyone who has the link can read the figures.

## How we built it

This follows the git history. All 16 commits before this README are dated 22 December 2026. The first one already holds a working app, so earlier work is not recorded step by step.

| Commit | What was added | Why |
|---|---|---|
| `76eee44` | The first version: the pages, rule search, wallet and exchange balances, readiness calculation, signed report, Verify page, tests | A complete journey to test and improve |
| `3044296` | Vercel ignore rules | Keep `.env`, docs and tests out of the deployment |
| `370d5dc` | Removed duplicate ignore lines | Tidy up |
| `778edbf` | Daily limits and a 24-hour route cache in Upstash Redis | The free AI allowance is small, and counts must survive between requests |
| `9adfd51` | `holdproof:` prefix and expiry on every key; failed searches given back | The Redis database is shared with another project |
| `2b2dffe` | Rules shared between visitors, page dates, disagreeing figures shown, limit of 5, optional daily warm-up, faster AI fallback. Removed the old 15% rule | Reuse answers, cut waiting, and stop hiding disagreements between pages |
| `089a869` | Newest dated figure used, monthly figures shown without a month count, reason shown for per-person rules | Live tests of France and the Netherlands gave wrong or confusing results |
| `c62d7ac` | README note | A small commit to make Vercel redeploy with new settings |
| `f85e2bb` | Warm-up cron removed from `vercel.json` | The daily job was not wanted yet |
| `12631a2` | Separate visitor and network limits, better figure comparison, visa wording ignored | See errors below |
| `4499236` | US search fix, re-check of stored answers, 24-hour cap, narrower per-person rule, saved official pages as tests | See errors below |
| `4a2d14f` | "No fixed amount" when a page only says what money must cover | The US page gives no figure |
| `a916255` | Second read, candidate sentences, no-amount checks not charged to the visitor | A Netherlands search missed a figure that was in its sources |
| `c902656`, `48a9232` | Temporary wallet logging (counts, then token rows without addresses) | To find why empty wallets showed 59 spam tokens |
| `75ce3de` | Three wallet fixes; temporary logging removed | See errors below |

**The old 15 percent rule.** The first version silently replaced a figure with one up to 15% higher from another official page, because two gov.uk pages gave different London amounts. It was removed because it hid the disagreement.

## Errors and fixes

"Tests" means automated tests with outside services faked. "Live" means seen on the deployed site.

### Daily limit showed as used up for other people
- **Saw:** checks showed as used up on other devices and networks.
- **Cause:** the code compared the larger of the cookie count and the internet-address count with the one-person limit of 5. Devices behind one address shared those 5, and the message said "You have used".
- **Not confirmed:** this explains devices sharing an address (including some mobile carriers). No log was kept that explains a report from a truly different network. The separate site-wide limit, shared by everyone, is one possibility.
- **Fix:** 5 per visitor (cookie), 10 per address, and separate messages. `12631a2`
- **Checked:** tests (`test/quota.test.js`). Not re-tested live with several devices.

### Stale results
- **Saw:** an outdated figure could keep being shown from storage or from the browser's saved copy.
- **Cause:** stored answers lived up to 72 hours and were never re-checked.
- **Fix:** storage keys are versioned so old answers are dropped when the logic changes (`12631a2`). Answers now last 24 hours at most, never past 31 December, and after 6 hours each quote is looked for again on its page; the browser follows the same rules (`4499236`).
- **Checked:** tests (`test/fresh.test.js`, `test/cache.test.js`). After the `12631a2` deploy, the live site no longer served the old France and Netherlands answers. The 6-hour re-check has not been watched live.

### France: no amount, then an outdated one
- **Saw:** no amount at first, then EUR 877.50 although the national page said EUR 891.80.
- **Cause:** Campus France was not on the official list, and figures were compared only when the quoted sentence itself mentioned living costs. A monthly figure without a month count also produced a "no amount" message.
- **Fix:** `089a869`, then `12631a2` (also reads the text around a quote, prefers a recently verified page over an undated PDF, and reads Service-Public's PDF link as the web page).
- **Checked:** tests (`test/figures.test.js`). The demo video shows EUR 891.80 used and older figures marked superseded.

### Netherlands: a warning that contradicted the figure
- **Saw:** the correct monthly figure next to a message saying no amount was supported.
- **Cause:** a figure with an unknown number of months was treated as no result.
- **Fix:** shown as a monthly figure with a months warning and no total. `089a869`
- **Checked:** tests.

### Rules kept per person because of stray words
- **Saw:** rules not shared because a page said "exemption", "visa-exempt" or "national" somewhere.
- **Cause:** any such word on a cited page counted.
- **Fix:** visa wording ignored (`12631a2`); then only the amount's sentence, attached conditions and sentences plainly about who must show money count (`4499236`).
- **Checked:** every country code as nationality and as residence against saved French and Dutch pages (`test/countries.test.js`).

### United States: "The search service returned an error"
- **Saw:** that error on a US study search.
- **Cause:** Vercel logs showed HTTP 400 from Tavily: the bare ending `gov` was sent as a domain filter.
- **Fix:** specific US domains, a retry without the filter on HTTP 400, and one failed search no longer fails the check. `4499236`. Then "no fixed amount" wording, because the official page gives no figure. `4a2d14f`
- **Checked:** tests, plus one live search after `4499236` (error gone). The demo video shows the "no fixed amount" message in a report.

### Netherlands: "No official page supports an amount" when one did
- **Saw:** that message although an IND page in the sources stated EUR 1,130.77. The same search had found it earlier that day.
- **Cause:** logs showed both larger Gemini models returning 503. The smallest model answered and picked no amount, and the app did not try again.
- **Fix:** a second read of the money passages; if still unclear, the sentences are shown instead of saying no page supports one; no visitor check is used. `a916255`
- **Checked:** tests with the saved IND page and a mock reader (`test/retry.test.js`). **Not re-searched live.**

### Wallet bug 1: bank balance missing from the report
- **Saw:** a typed bank balance (500) was absent from the report and Verify page.
- **Cause:** `readiness()` returned early when the rule had no confirmed total.
- **Fix:** kept, marked not verified, in the rule's currency or one you choose. `75ce3de`
- **Checked:** tests (`test/holdings.test.js`). The demo video shows QAR 500 on a report.

### Wallet bug 2: "59 spam or illiquid tokens ignored" on a new address
- **Saw:** 59 ignored tokens on an address with no transactions.
- **Cause:** CoinStats returned 58 rows on BNB Smart Chain and 1 on Base, all worth under one dollar, labelled with the correct address. Two different new addresses got the same list. These are **probably** tokens that report a balance for every address; that part is an inference.
- **Fix:** only rows priced at one dollar or more count as ignored; rows for another address are dropped. `75ce3de`
- **Checked:** tests, and a new address on the live site showed 0 ignored.

### Wallet bug 3: a failed search lost the previous result
- **Saw:** a new search that failed or was refused left no previous result for My Holdings and Report.
- **Cause:** changing the form deleted the saved rule and report before a new search had succeeded.
- **Fix:** the previous result is kept and labelled with its case. `75ce3de`
- **Checked:** tests, and on the live page with a faked refusal.

### Smaller ones
- **Slow searches** (53 to 87 seconds, cause not confirmed): one try per AI model within 65 seconds. `2b2dffe`
- **Problems fixed before the first commit** have no commit of their own. Code comments still record some: CoinStats needs its `/many` endpoint to read several chains, and some currencies are missing or listed under other codes.

## Code guide

```
api/         one serverless function per route
lib/         server logic
public/      pages, styles, fonts, browser scripts (public/js)
scripts/     page builder, local server, live checks
test/        tests and saved official pages (test/fixtures)
demo/        demo video, thumbnails and screenshots
docs/        Devpost draft and logo images
vercel.json  function limits and security headers
```

| File | Does |
|---|---|
| `api/rule.js` | Stored answers, re-check, limits, new search |
| `api/challenge.js`, `api/wallet.js` | Signing message, then balances |
| `api/exchanges.js`, `api/exchange.js` | Exchange list, then balances |
| `api/readiness.js`, `api/verify.js` | Build a signed report, check one |
| `api/warm.js`, `lib/warm.js` | Optional daily pre-research (off) |
| `lib/rules.js` | Search, AI reading, quote checks, which figure is used, sharing |
| `lib/candidates.js` | Money sentences for the second read |
| `lib/quotes.js`, `lib/dates.js` | Quote and currency checks, dates written on pages |
| `lib/official.js` | What counts as an official page |
| `lib/recheck.js`, `lib/cache.js` | Re-check and storage of rules |
| `lib/quota.js`, `lib/visitor.js`, `lib/store.js` | Daily limits, scrambled identifiers, Redis |
| `lib/coinstats.js`, `lib/holdings.js` | Balances and filtering |
| `lib/calc.js` | Money and date arithmetic for the result |
| `lib/tokens.js`, `lib/report.js` | Signing and the report |
| `lib/http.js`, `lib/validate.js` | Request checks and safe errors |
| `public/js/expiry.js` | How long an answer may be used (server and browser) |
| `scripts/pages.js`, `scripts/build-pages.js` | Source of the HTML pages |

### A quote must really be on the page (`lib/quotes.js`)

```js
export function quoteOnPage(quote, pageText) {
  const needle = normalise(quote);
  if (needle.length < 12) return false;
  return normalise(pageText).includes(needle);
}
```

### An amount that cannot be proven is rejected (`lib/rules.js`)

```js
if (!(amount > 0 && amount < 1e10) || !proven(part.sourceIndex, quote) || !containsAmount(quote, amount)) {
  complete = false;
  result.problems.push('An amount could not be matched to an exact quote on an official page, so it was rejected.');
  continue;
}
```

### Crypto counts only if an official page says so (`lib/calc.js`)

```js
const counted = round(bank + (cryptoCounts ? crypto : 0));
const gap = round(Math.max(0, required - counted));
```

### How long an answer lives (`public/js/expiry.js`)

```js
export function expiryOf(rule) {
  const checked = Date.parse(rule.checkedAt);
  if (Number.isNaN(checked)) return 0;
  return Math.min(checked + STORED_MS, Date.UTC(new Date(checked).getUTCFullYear() + 1, 0, 1));
}
```

### Signed tokens (`lib/tokens.js`)

```js
const head = `HP1.${kind}.${deflateRawSync(json).toString('base64url')}`;
return `${head}.${mac(head)}`;
```

## Run it locally and run the tests

Needs Node 20 or newer.

```powershell
npm install
```

Copy `.env.example` to `.env` and fill it in yourself. Never commit `.env`.

| Variable | Purpose |
|---|---|
| `REPORT_SECRET` | Signs tokens and reports (32+ characters) |
| `COINSTATS_API_KEY` | Balances and rates |
| `TAVILY_API_KEY` | Search and page text |
| `GEMINI_API_KEY` | Reading pages |
| `PUBLIC_URL` | Site address, used in the QR code and signing message |
| `IP_SALT` | Scrambles addresses for the daily limit (needed on Vercel) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Redis (needed on Vercel; `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` also work) |
| `DAILY_AI_CAP`, `VISITOR_DAILY_LIMIT`, `NETWORK_DAILY_LIMIT` | Optional limits, defaults 12, 5, 10 |
| `WALLET_DAILY_CREDITS`, `WALLET_MONTHLY_CREDITS` | Optional CoinStats credit limits for the whole site, defaults 2000 and 18000. One network costs 40 |
| `CRON_SECRET` | Optional, for the warm-up |
| `GEMINI_MODEL`, `COINSTATS_BASE_URL`, `PORT` | Optional |

```powershell
npm run dev
```

Open http://localhost:3200.

```powershell
npm test
```

140 tests passed when this was written. They fake the outside services and need no keys.

| Command | Does |
|---|---|
| `npm run check:live` | Calls the real services with your `.env`; uses their free allowances |
| `npm run pages` | Rebuilds the HTML after editing `scripts/pages.js` or `scripts/build-pages.js` |

To deploy, import the repository into Vercel, add the variables and set `PUBLIC_URL`. No build command is needed.

To turn the warm-up on, set `CRON_SECRET` and add `"crons": [{ "path": "/api/warm", "schedule": "0 9 * * *" }]` to `vercel.json`.

## Daily limits, caching, privacy and limitations

### Daily limits (per UTC day)
- 5 new searches per visitor, 10 per internet address, 12 for the whole site by default.
- Stored answers are free. A failed search is not counted.
- A search with no amount is not charged to the visitor but counts toward the site total, so one person repeating such searches could use it up.
- Without storage or `IP_SALT`, the live site refuses new searches.
- Clearing cookies gets more searches, up to the address limit.
- Google's own free quota resets at a different time from ours.
- A short request rate limit is kept per server instance only.

### Caching
- Rules are stored by destination, purpose and application month, and also by nationality and residence when a condition may apply to some people only.
- At most 24 hours, never past 31 December (UTC). Re-read after 6 hours.
- "Check again now" is blocked for an hour after a search that gave an amount.
- Every Redis key starts with `holdproof:` and expires. Only GET, MGET, SET and INCRBY are used.

### Privacy
- No login and no user database.
- Exchange keys are passed to CoinStats and are not stored or logged by HoldProof.
- Wallet balances are held in server memory for up to a few minutes to save credits.
- To count searches, one cookie and a one-way code made from your address are used; counts expire after about a day.
- Tavily gets your destination, purpose, nationality and application year. Gemini gets your case and the page text. CoinStats gets wallet addresses and exchange keys. If you ask for a web estimate, Tavily and Gemini also get the city, and Tavily's results are kept for 7 days without anything about you. Vercel keeps hosting logs.
- Your case and results stay in your browser tab's session storage.
- **A report link contains the figures. Share it only with people who should see them.**

### Limitations
- **Supporting evidence, not official proof of funds.** It shows balances at one moment, not where money came from or how long it was held.
- A wallet signature shows control of a key, not a legal name. Smart contract wallets are not supported.
- A verified quote shows the page says it, not that the right visa category was chosen. Amounts assume one adult without dependants.
- Official pages can disagree or be out of date, and not every disagreement is found. Read the linked page.
- A re-check confirms quotes are still there; it cannot see a new figure published elsewhere.
- The check for person-specific conditions and dates reads English and French only.
- The list of official domains is kept by hand and may miss a site. Some sites block search tools.
- One account per exchange. Money moved between your own wallets between readings could be counted twice.
- We cannot check that an exchange key is read-only. Create it that way and delete it afterwards.

## Not yet tested live

- A wallet holding real money
- Exchange connection
- PDF download
- Scanning the QR code with a phone
- A "Ready" or "Short" result
- Work and Visit searches
- The Netherlands search again after its fix (`a916255`)

Also not seen live: a real run of the daily warm-up, the 6-hour re-check, and the site-wide limit message.

## Credits

Inter font (SIL Open Font License). Balances and rates by the CoinStats API.

## Saved rules and sources

- `data/rules.js` holds rules read by hand from official pages. One is shown as "Verified saved rule" only when its status is `approved`, its quote was seen in the last 3 weeks and it is not flagged. See `docs/SAVED-RULES.md`.
- `api/recheck.js` runs weekly (Vercel Cron) and needs `CRON_SECRET`. Without it nothing is rechecked, and saved rules stop being shown 3 weeks after their last check.
- Every other result is searched live and marked "Not yet verified".
- Sources show the site's own icon, fetched by `api/logo.js` from official sites only, or a building icon with the site name.
- The AI reader tries the main model, two others, then the main one again, within 85 seconds.
- My Holdings finds installed wallets (EIP-6963, Solana Wallet Standard, TronLink, Unisat, Xverse, Leather, OKX, QoreX). "View by address" is a preview only: it returns no signed token, so it cannot reach a total or a report. Limits: 5 a day per visitor, 10 per network, 30 for the site (`PREVIEW_DAILY_CAP`).

## Budget estimate (Australia)

Where no official money rule is found, the check page shows a "Budget estimate (not an official requirement)". It is never compared with a balance, and it is not part of a report.

- Rents: the server reads the NSW, Victorian, Queensland and South Australian spreadsheets in memory (`lib/rents.js`) and stores only the figures, period, links and date checked (`holdproof:rent:` keys). They are refreshed weekly (`/api/rents`, daily cron). A failed refresh keeps the last figures; figures whose period ended more than a year ago are hidden.
- Bond rules, visa fees and salary thresholds: `public/js/au-figures.js`, each with its official page and the date checked. These do not refresh by themselves.

## Estimate from web search (every country, all six purposes)

Below the official rule, "Estimate from web search, not an official requirement" gives one range for a city, start date and length of stay. It is not a money rule and nothing passes or fails against it.

1. Up to four Tavily searches run side by side (`lib/estimate.js`). One is limited to official government sites, for visa fees. UK and Australian charges were read by hand from their government pages (`lib/charges.js`), so they are not searched for.
2. Gemini's light model copies figures with the words around them, four pages at a time (given them all at once it often returned nothing). It does no sums.
3. Code keeps a figure only if the quote is on the retrieved page, holds the amount, and the city, currency and period match. The range runs from the middle budget price to the middle mid-range price, in one currency. Without a housing price there is no total. Videos, forums, out-of-date pages and government charges quoted by non-government sites are turned down.
4. A visa fee is shown only if it applies to the nationality and residence given; otherwise the page says to check the official site. A missing item, a single source or sources far apart are shown as "Low confidence".
5. Figures are kept for 7 days per city, purpose and start year. Limits for new estimates: 6 a day per visitor, 12 per network, 8 for the whole site (`ESTIMATE_DAILY_CAP`); a check with no amount is not counted. The local server raises these for testing.

The free Gemini allowance is the real limit: 500 requests a day for the light model, and one estimate uses 3 to 5.

The checks confirm that a page says a figure, not that the page is right. Results can differ from one new search to the next. Google Search grounding was tried first: the free key was refused (429), and `gemini-2.5-flash` is closed to new users (404).
