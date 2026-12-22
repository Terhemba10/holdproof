# Devpost: SLAY HACKS 2026

Check every claim against the live site before submitting.

## Links
- Live app: https://holdproof-puce.vercel.app
- GitHub: https://github.com/Terhemba10/holdproof
- Demo video (2:04): https://youtu.be/vzArkU_WJNk

## Name and tagline
**HoldProof**: Am I ready to apply with my money, and what is missing?

## Inspiration
Moving abroad usually means showing money. If part of your savings is in crypto, it is hard to know whether it counts, how much has to sit in a bank, and by when.

## What it does
You pick your nationality, residence, destination, purpose and date. HoldProof looks for the money rule on official government pages and shows the links and exact quotes. You sign a free message with an EVM or Solana wallet, or connect an exchange with a read-only key. Where the rule has a confirmed total, it shows the gap, the amount that must be in a bank and the date to convert by. The report has a signed QR code that works for 7 days, and anyone can check it on the Verify page.

If a figure cannot be proven from an official page, HoldProof does not give one. A monthly figure with no confirmed number of months is shown per month, with no total and no verdict.

## How we built it
Plain JavaScript, static pages and serverless functions on Vercel. Upstash Redis holds the daily search counters and researched rules; there is no user database and no login. CoinStats API for wallet and exchange balances, coin data and currency rates. Tavily to search and read government pages. Google Gemini to read the pages and propose the rule. HMAC-signed tokens so balances and reports cannot be edited in the browser.

To save the free AI allowance, rules are shared between visitors where no personal condition applies, stored for at most 24 hours and re-checked after 6. Each visitor gets 5 new searches a day, with limits for each internet address and for the whole site.

## How AI is used
The AI proposes, code checks. Gemini reads the pages and proposes an amount with quotes. Code checks that the page is an official government site of the destination, that each quote really appears there and contains the amount, and that the currency fits. Code does every calculation.

## Challenges
- "Never guess" means rejecting answers that look right but cannot be proven.
- Official pages disagree: older figures stay online next to newer ones.
- Busy AI models sometimes missed a figure that was on the page, so a second read looks only at the money passages.
- Some wallet chains return tokens even for a brand new address.
- The free AI and data allowances are small.

## Accomplishments
A report that states its own limits, and a check that rejects a report code with one character changed.

## What we learned
An AI answer becomes useful when code can test it against its source.

## Limitations
Supporting evidence, not an official proof of funds, and not endorsed by any government. A wallet signature shows control of a key, not a legal name.

Not yet tested live: a wallet holding real money, an exchange connection, PDF download, scanning the QR code with a phone, a "Ready" or "Short" result, and Work and Visit searches.

## What's next
More official domains and visa categories, dependants, more chains.

## Built with
javascript, node.js, vercel, upstash-redis, coinstats-api, tavily, google-gemini, html, css

## Screenshots
In `demo/screenshots`: `1-home.jpg`, `2-money-rule-france.jpg`, `4-report.jpg`, `5-verify.jpg`.

## Demo video (2:04)

| From about | Shows |
|---|---|
| 0:00 | The problem and the home page |
| 0:08 | Readiness Check: study in France, then the Netherlands |
| 0:48 | How the AI works: search, read, check, calculate |
| 1:13 | My Holdings: adding a wallet by signing a message, and bank money |
| 1:30 | The signed report with its QR code, for study in the United States |
| 1:40 | Verify: a genuine report, then a changed code rejected |
| 1:50 | How It Works and the limits |
