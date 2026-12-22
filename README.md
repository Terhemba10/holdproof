<img src="public/logo.svg" alt="HoldProof" height="40">

# HoldProof

[![Built with CoinStats API](https://img.shields.io/badge/Built%20with-CoinStats%20API-146DFF)](https://coinstats.app/api-docs)

**Am I ready to apply with my money, and what is missing?**

For people relocating for study, work, rent or sponsorship whose savings are partly in crypto.

1. Choose nationality, residence, destination, purpose and application date.
2. HoldProof finds the money rule on official government pages, with links and exact quotes.
3. Prove control of a wallet (EVM or Solana) or connect an exchange with a read-only key.
4. See the gap, how much must be in a bank and the date to convert by.
5. Download a report with a QR code that anyone can verify.

Reports are **supporting evidence, not an official proof of funds**, and are not endorsed by any government.

## Setup

Needs Node 20 or newer.

```powershell
npm install
```

Copy `.env.example` to `.env` and fill it in yourself. Never commit `.env`.

| Variable | What it is |
|---|---|
| `REPORT_SECRET` | 32+ random characters that sign tokens and reports |
| `COINSTATS_API_KEY` | From openapi.coinstats.app |
| `TAVILY_API_KEY` | From tavily.com |
| `GEMINI_API_KEY` | From Google AI Studio |
| `PUBLIC_URL` | Address of the site, used in the QR code and the signing message |
| `GEMINI_MODEL` | Optional, default `gemini-3.8-flash` |
| `IP_SALT` | 32+ random characters that scramble addresses for the daily limit (needed on Vercel) |
| `DAILY_AI_CAP` | Optional, site-wide AI rule searches per day, default 12 |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Added by the Upstash Redis integration (needed on Vercel) |

```powershell
npm run dev
```

Open http://localhost:3200.

| Command | Does |
|---|---|
| `npm test` | Unit tests and a full journey through the API, with outside services faked |
| `npm run check:live` | Calls the real services with public data, using your `.env` |
| `npm run pages` | Rebuilds the HTML after editing `scripts/pages.js` or `scripts/build-pages.js` |

## Deploy to Vercel

1. Import the repository. No framework or build command is needed (`vercel.json` covers it).
2. Add the variables above in **Settings → Environment Variables**. Set `PUBLIC_URL` to the live address.
3. Deploy, then run a report and scan its QR code.

## How it is built

- Plain JavaScript (ES modules), static pages in `public/`, serverless functions in `api/`, shared code in `lib/`. No database; Redis holds only daily counters and cached rules.
- CoinStats API: wallet balances, exchange balances, coin data and currency rates.
- Tavily: web search and page text. Google Gemini (Interactions API, `store: false`): reading the pages. If the main model is overloaded, `gemini-3.6-flash` and then `gemini-3.5-flash-lite` are tried.
- For Australian study visas the amount is set in law, so legislation.gov.au is searched too and read in full.
- A monthly or yearly figure is replaced if another official page states a somewhat higher one for the same requirement.
- Currency rates come from CoinStats; QAR, OMR and JOD use their official US dollar pegs.
- HMAC-SHA256 signed tokens carry the rule, balances and report between steps, so the browser cannot change them.

## Daily limits

3 new rule searches per visitor and 12 for the whole site per UTC day. Cached routes (24 hours) do not count. Counters live in Upstash Redis; on your computer they are in memory. Without storage or `IP_SALT`, the live site refuses new searches rather than run them uncounted.

A search whose AI call fails is not counted. The Redis database may be shared: every key starts with `holdproof:` and expires (counters after 26 hours, cached rules after 24), and only GET, MGET, SET and INCRBY are used.

## Known limits

- The free Redis allowance (500,000 commands a month) may be shared with another project.
- Changing network and clearing cookies gives a visitor extra searches.
- A daily cap of 10 can be used up by a few visitors.
- Google's free quota resets at around 11:00 AM GMT+3 (08:00 UTC), not at midnight, so one Google day can see more searches than the cap.
- Failed searches are not counted, but they may still have used Google's quota.
- A cached rule ignores the application date for up to 24 hours.

## How AI is used

Gemini does one job: read the official pages and propose the amount, currency, holding period and crypto stance, each with a quote. Code then decides what to believe:

- The page must be an official government site **of the destination country**.
- Each quote must appear on that page, and an amount quote must contain the amount.
- The currency must be supported by the quote or page.
- A month multiplier or holding period must be stated in a quote.
- "Crypto is accepted" needs a quote about crypto with no refusal in it.
- No free text from the AI is shown to users.
- All money and date arithmetic is done in code.

If nothing passes, HoldProof says no official page supports an answer.

## Security

- Exchange keys are used for one request chain and never stored or logged.
- Balances are read by the server only. Reports expire after 7 days and any edit breaks the signature.
- Signing messages expire after 10 minutes.
- Input validation, request size limit, per-visitor rate limits and a strict Content Security Policy.

## Limits

- Not an official proof of funds. It shows balances at one moment, not their source or how long they were held.
- A wallet signature shows control of a key, not a legal name. Smart contract wallets are not supported.
- A verified quote shows the page says it. It cannot prove the AI picked the right visa category, so read the linked page. Amounts assume one adult without dependants.
- Official pages can disagree or be out of date. The AI is told to take the higher figure, but code cannot enforce that: read the linked page.
- Some government sites block search tools or publish amounts only in PDFs or tables. Those cases return "no supported amount".
- The list of official domains is maintained by hand in `lib/official.js`; a country may be missing its immigration site.
- Balances are read one at a time: money moved between your own wallets within an hour could be counted twice. One account per exchange.
- Money already in a bank is typed by the user and marked as not verified.
- A signed message can be reused within its 10 minutes, because there is no database to record it.
- The short request rate limit is kept per server instance; only the daily limits are shared.
- The QR code carries the key figures. Compare them with the printed page.
- Wallet chains: Ethereum, BNB Smart Chain, Base, Polygon, Arbitrum, Solana.
- We cannot check that an exchange key is really read-only. Create it that way and delete it afterwards.

## Credits

Inter font (SIL Open Font License).
