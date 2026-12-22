// Checks that an AI-provided quote really is on the page and contains the amount.

/** Flatten markdown and typography differences so real quotes still match. */
export function normalise(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[*_#`>|\\]/g, ' ')
    .replace(/[\u200B-\u200D\u00AD]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:!?)])/g, '$1')
    .replace(/\( /g, '(')
    .trim()
    .toLowerCase();
}

export function quoteOnPage(quote, pageText) {
  const needle = normalise(quote);
  if (needle.length < 12) return false;
  return normalise(pageText).includes(needle);
}

/** Every number written in the text, reading 1,023 / 11.208,00 / 11 208 / 1'500 alike. */
export function numbersIn(text) {
  const found = [];
  const pattern = /\d{1,3}(?:[ ,.'\u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?(?!\d)|\d+(?:[.,]\d+)?/g;
  for (const [raw] of String(text).matchAll(pattern)) {
    const grouped = /^(\d{1,3}(?:[ ,.'\u00a0\u202f]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(raw);
    if (grouped) found.push(Number(`${grouped[1].replace(/\D/g, '')}.${grouped[2] || 0}`));
    else found.push(Number(raw.replace(',', '.')));
  }
  return found;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export function containsNumber(quote, value) {
  if (numbersIn(quote).some((n) => Math.abs(n - value) < 0.005)) return true;
  const word = WORDS[value];
  return Boolean(word) && new RegExp(`\\b${word}\\b`, 'i').test(quote);
}

/** Amounts must appear as digits; number words are only accepted for durations. */
export function containsAmount(quote, value) {
  return numbersIn(quote).some((n) => Math.abs(n - value) < 0.005);
}

// Countries whose own currency is also written "$" (or "dollar").
const LOCAL_DOLLAR = { AU: 'AUD', CA: 'CAD', NZ: 'NZD', SG: 'SGD', HK: 'HKD', TW: 'TWD', BB: 'BBD', BS: 'BSD', BZ: 'BZD', FJ: 'FJD', GY: 'GYD', JM: 'JMD', NA: 'NAD', SR: 'SRD', TT: 'TTD', BN: 'BND', SB: 'SBD', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', UY: 'UYU', DO: 'DOP' };
const SYMBOLS = { '£': ['GBP', 'EGP', 'SHP', 'GIP', 'FKP'], '€': ['EUR'], '¥': ['JPY', 'CNY'], '₹': ['INR'], '₩': ['KRW'], '₺': ['TRY'], '₦': ['NGN'], '₱': ['PHP'], '₫': ['VND'], '฿': ['THB'] };
const displayNames = new Intl.DisplayNames(['en'], { type: 'currency' });

/**
 * Is the currency the AI named supported by the page? A conflicting symbol in the
 * quote rejects it; otherwise the quote or page must show the code, name or symbol.
 */
export function currencyMatches(currency, quote, pageText, destination) {
  for (const [symbol, codes] of Object.entries(SYMBOLS)) {
    if (quote.includes(symbol)) return codes.includes(currency);
  }
  const code = new RegExp(`(?<![A-Za-z])${currency}(?![A-Za-z])`);
  if (code.test(quote)) return true;
  const own = LOCAL_DOLLAR[destination];
  if (quote.includes('$')) {
    if (/US\s?\$|\bUSD\b|US dollar/i.test(quote)) return currency === 'USD';
    return own ? currency === own : currency === 'USD';
  }
  const name = (displayNames.of(currency) || '').split(' ').at(-1).toLowerCase();
  const narrow = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
    .formatToParts(1)
    .find((part) => part.type === 'currency').value;
  const shown = (text) =>
    code.test(text) ||
    (name.length > 2 && text.toLowerCase().includes(name)) ||
    (narrow !== '$' && narrow !== currency && new RegExp(`(?<![A-Za-z])${narrow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`).test(text));
  return shown(quote) || shown(pageText);
}

/** A quote can only support "crypto is accepted" if it contains no refusal. */
export function soundsNegative(quote) {
  return /\b(not|no|cannot|never|neither|nor|unacceptable|excluded?|ineligible|without)\b|n't\b/i.test(String(quote).replace(/[\u2019]/g, "'"));
}
