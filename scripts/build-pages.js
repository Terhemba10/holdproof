// Writes the HTML pages in public/ from one shared shell, so navigation, header
// and footer stay identical. Run after editing:  node scripts/build-pages.js
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pages } from './pages.js';

const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

const NAV = [
  ['/', 'Home'],
  ['/check', 'Readiness Check'],
  ['/holdings', 'My Holdings'],
  ['/report', 'Report'],
  ['/verify', 'Verify'],
  ['/how-it-works', 'How It Works'],
];

const brand = '<img src="/logo.svg" alt="HoldProof" class="brand-logo">';

const footer = `    <footer>
      <p><strong>Built with CoinStats API</strong></p>
      <p>HoldProof is not endorsed by any government. Its reports are supporting evidence, not an official proof of funds.</p>
      <p><a href="/how-it-works">How it works</a> <span aria-hidden="true">·</span> <a href="/verify">Verify a report</a></p>
    </footer>`;

const appBody = (nav, body) => `<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="side">
    <div class="side-top">
      <a class="brand" href="/">${brand}</a>
      <button type="button" class="menu-button" id="menu-button" aria-expanded="false" aria-controls="menu">Menu</button>
    </div>
    <nav id="menu" aria-label="Main"><ul>${nav}</ul></nav>
    <p class="side-note">Supporting evidence, not an official proof of funds.</p>
  </header>
  <div class="page">
    <main id="main">
${body}
    </main>
${footer}
  </div>
</body>`;

const splitBody = (split, body) => `<body class="home">
  <a class="skip" href="#main">Skip to content</a>
  <main id="main">
    <div class="split-home">
${split}
    </div>
    <div class="home-more">
${body}
    </div>
  </main>
${footer}
</body>`;

function shell({ path, title, description, body, script, split }) {
  const nav = NAV.map(([href, label]) => `<li><a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a></li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="color-scheme" content="light">
  <link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/img/favicon.png" type="image/png" sizes="64x64">
  <link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
  <link rel="stylesheet" href="/css/brand.css">
  <link rel="stylesheet" href="/css/app.css">
  ${split ? '' : '<script type="module" src="/js/nav.js"></script>'}
  ${script ? `<script type="module" src="/js/${script}.js"></script>` : ''}
</head>
${split ? splitBody(split, body) : appBody(nav, body)}
</html>
`;
}

for (const page of pages) {
  writeFileSync(out(page.file), shell(page));
}
console.log(`Wrote ${pages.length} pages.`);
