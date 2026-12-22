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
| `VISITOR_DAILY_LIMIT` | Optional, new searches per visitor (cookie) per day, default 5 |
| `NETWORK_DAILY_LIMIT` | Optional, new searches per internet address per day, default 10 |
| `CRON_SECRET` | Optional, 16+ random characters. Without it the daily warm-up does not run |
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

- Plain JavaScript (ES modules), static pages in `public/`, serverless functions in `api/`, shared code in `lib/`. No database; Redis holds only daily counters and researched rules.
- CoinStats API: wallet balances, exchange balances, coin data and currency rates.
- Tavily: web search and page text. Google Gemini (Interactions API, `store: false`): reading the pages. Each model gets one try; if it is slow or overloaded, `gemini-3.6-flash` and then `gemini-3.5-flash-lite` are tried.
- For Australian study visas the amount is set in law, so legislation.gov.au is searched too and read in full.
- If other official pages give a different monthly or yearly figure for the same requirement, all are shown with sources and dates. The total uses the highest, unless a lower one has a newer "applies from" date. Older figures are marked superseded; figures starting after the application date are not used.
- A recently verified web page beats an undated PDF. A nationality or exemption sentence that is only about visas does not stop a rule being shared.
- A monthly figure whose number of months no page states is shown per month, with no total.
- Dates are read in English and French. France gets an extra search of service-public.gouv.fr and Campus France (the state agency for foreign students).
- Each figure shows the "last updated" or "applies from" date written on its page, or says there is none.
- Currency rates come from CoinStats; QAR, OMR and JOD use their official US dollar pegs.
- HMAC-SHA256 signed tokens carry the rule, balances and report between steps, so the browser cannot change them.

## Daily limits

5 new rule searches per visitor, told apart by a signed cookie (`VISITOR_DAILY_LIMIT`), 10 per internet address (`NETWORK_DAILY_LIMIT`) and `DAILY_AI_CAP` for the whole site per UTC day. A search whose AI call fails is not counted. One that ends with no amount is given back to the visitor and their address but still counts toward the site cap. Without storage or `IP_SALT`, the live site refuses new searches rather than run them uncounted.

## Shared and stored rules

A rule with a proven figure (or a quoted "no fixed amount") is stored under destination, purpose and application month, and the next person who needs it gets it free. It is kept for one nationality and residence instead when the sentence stating the amount, or a condition clearly attached to it, names a nationality, residence or group, when another sentence plainly says who must show the money or need not, or when the AI reader does not confirm that it applies to everyone. Words about visas or permits elsewhere on a page do not count.

- Stored for at most 24 hours, never past 31 December (UTC).
- After 6 hours the cited pages are read again with Tavily extract, without AI, and each quote must still be there. A vanished quote starts a fresh search, counted toward the site cap only. If the pages cannot be read, the stored answer is shown with a note and its date.
- The copy saved in the browser tab follows the same rules.
- "Check again now" is blocked for an hour after a search that gave an amount. After one that gave none it can be used at once.
- If the reader picks no amount but official pages carry money figures about living costs or required funds, those passages are read once more, within the same time budget. If there is still no amount, up to three of the sentences are shown word for word, with no total, and nothing is stored.

## Daily warm-up (currently off)

At 09:00 UTC, after Google's quota resets, `/api/warm` researches up to 6 popular study destinations (2 if searches take over 60 seconds) for applications a month ahead. It has its own budget of 6 a day, counts toward the site cap, never touches visitors' counts and only stores shared rules. A destination whose rule was person-specific is skipped for a week.

## The old 15 percent rule

The first version silently replaced a figure with one up to 15% higher from another official page. It was needed for one real case: UK student living costs in London, where two gov.uk pages gave different monthly amounts because one had not been updated. It was removed because it hid the disagreement. Now every figure is shown, with the one used marked.

## Redis

The database may be shared: every key starts with `holdproof:` and expires (counters 26 hours, rules up to 24 hours, warm-up skips 7 days), and only GET, MGET, SET and INCRBY are used.

| Action | Commands |
|---|---|
| New search | 9 |
| Stored answer | 1, or 2 when its quotes are re-read |
| Blocked visitor | 2 |
| Failed search | 14 |

## Known limits

- On the live site the site-wide cap is meant to be 12 new searches a day.
- The daily warm-up is off. To turn it on, set `CRON_SECRET` and add `"crons": [{ "path": "/api/warm", "schedule": "0 9 * * *" }]` to `vercel.json`.
- The free Redis allowance (500,000 commands a month) may be shared with another project.
- Clearing cookies gets a visitor more searches, up to the network limit; changing network too gets more still.
- The daily site cap can be used up by a few visitors, and the warm-up uses part of it.
- Google's free quota resets at around 11:00 AM GMT+3 (08:00 UTC), not at midnight, so one Google day can see more searches than the cap.
- Failed searches are not counted, but they may still have used Google's quota.
- A stored rule is reused for any application date in the same month, for up to 24 hours.
- A re-check confirms that the quotes are still on their pages. It cannot see a new figure published somewhere else, or added beside the old one.
- Re-reading pages uses Tavily credits.
- The person-specific check reads words, in English and French. A condition worded in a way it does not know could be shared by mistake.
- The warm-up only helps visitors applying in the month it searched for.
- Disagreements are found only for monthly and yearly living-cost or place-named figures between 40% below and 60% above the one first found. Totals and fees are not compared.
- Dates are recognised in English and French only, and a date is taken from the text near the figure, so check it on the page.
- The progress message is timed in the browser; the server does not report its steps.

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
- Official pages can disagree or be out of date, and not every disagreement is detected: read the linked page.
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
