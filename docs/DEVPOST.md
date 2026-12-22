# Devpost: SLAY HACKS 2026

Check every claim against the live site before submitting.

## Name and tagline
**HoldProof**: Am I ready to apply with my money, and what is missing?

## Inspiration
Moving abroad usually means showing money. If part of your savings is in crypto, it is hard to know whether it counts, how much has to sit in a bank, and by when.

## What it does
You pick your nationality, residence, destination, purpose and date. HoldProof finds the money rule on official government pages and shows the exact quotes. You sign a free message with your wallet, or connect an exchange with a read-only key. It shows your balances in dollars and in the rule's currency, the gap, the amount that must be in a bank and the date to convert by. The report has a QR code anyone can check.

## How we built it
Plain JavaScript, static pages and small serverless functions on Vercel, no database. CoinStats API for wallet and exchange balances, coin data and currency rates. Tavily to search and read government pages. Google Gemini to extract the rule. HMAC-signed tokens so balances and reports cannot be edited in the browser.

## How AI is used
Gemini reads the pages and proposes an amount with quotes. It is not trusted: code checks that the page is an official government site of the destination, that each quote really appears there and contains the amount, and that the currency fits. Code does every calculation. If nothing passes, the user is told there is no supported answer.

## Challenges
- "Never guess" means rejecting answers that look right but cannot be proven.
- Government domains differ widely between countries.
- Spam tokens: filtered by market rank, trading volume and value.

## Accomplishments
A report that states its own limits, and a check that catches edited figures.

## What we learned
An AI answer becomes useful when code can test it against its source.

## What's next
More official domains and visa categories, dependants, reading PDF guidance, more chains.

## Built with
javascript, node.js, vercel, coinstats-api, tavily, google-gemini, html, css

## Screenshots to take (live site, real data)
1. Home page. 2. A money rule with quotes. 3. Balances. 4. Readiness result. 5. Printed report with QR code. 6. Verify page. 7. The same on a phone.

## Demo video script (about 3 minutes)

Use a wallet you are happy to show publicly. Never show an API key or `.env` on screen.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | Home page | "Moving abroad often means proving you have money. If your savings are in crypto, will it count? HoldProof answers one question: am I ready to apply, and what is missing?" |
| 0:20–1:05 | Readiness Check, fill the form, rule appears | "I pick my case. HoldProof searches official government pages only. Here is the amount, the exact sentence it comes from and the link. The AI proposes; code checks the quote is really on the page. If nothing supports an answer, it says so." |
| 1:05–1:45 | My Holdings, connect wallet, sign | "I prove I control this wallet by signing a free message that expires in ten minutes. It is not a transaction. The server reads balances through the CoinStats API and leaves out spam tokens." |
| 1:45–2:20 | Result | "This is the answer: what is required, whether crypto counts, the gap, how much must be in a bank and the date to convert by, with a margin and a buffer." |
| 2:20–2:45 | Download PDF, scan QR with a phone | "The report carries a signed QR code. Anyone can scan it and compare the figures. Change one character and it fails." |
| 2:45–3:00 | What it does not prove | "It is supporting evidence, not an official proof of funds, and a signature is not a legal name. HoldProof, built with the CoinStats API." |
