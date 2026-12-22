// Dates that are written on an official page. Nothing here estimates or invents one:
// if the text has no date we recognise, there is no date.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const FRENCH = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const NAME = [...MONTHS, ...FRENCH].join('|');
const month = (name) => (MONTHS.includes(name) ? MONTHS : FRENCH).indexOf(name) + 1;
const DATE = `(\\d{1,2}(?:st|nd|rd|th|er)?\\s+(?:${NAME})\\s+\\d{4}|(?:${NAME})\\s+\\d{1,2},?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{2}/\\d{2}/\\d{4})`;
const UPDATED = new RegExp(`(?:last\\s+updated|page\\s+updated|updated\\s+on|date\\s+modified|last\\s+modified|last\\s+reviewed|mis\\s+à\\s+jour\\s+le|mise\\s+à\\s+jour\\s+le|vérifié\\s+le)\\W{0,12}${DATE}`, 'gi');
// A bare "from" counts only when it opens a sentence or line, so course dates and the like are not picked up.
const EFFECTIVE = new RegExp(`(?:on\\s+or\\s+after|effective(?:\\s+from)?|with\\s+effect\\s+from|appl(?:y|ies)\\s+from|as\\s+of|à\\s+compter\\s+du|depuis\\s+le|à\\s+partir\\s+du|(?<=(?:^|[.:\\n#])\\s{0,3})from)\\W{0,6}${DATE}`, 'gi');

export function toIso(text) {
  const t = String(text).toLowerCase().replace(/(\d)(st|nd|rd|th|er)(?=\s)/, '$1');
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  let parts = m ? [m[1], m[2], m[3]] : null;
  if (!parts) {
    // Day first, as French government pages write it.
    m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
    if (m) parts = [m[3], m[2], m[1]];
  }
  if (!parts) {
    m = new RegExp(`^(\\d{1,2})\\s+(${NAME})\\s+(\\d{4})$`).exec(t);
    if (m) parts = [m[3], month(m[2]), m[1]];
  }
  if (!parts) {
    m = new RegExp(`^(${NAME})\\s+(\\d{1,2}),?\\s+(\\d{4})$`).exec(t);
    if (m) parts = [m[3], month(m[1]), m[2]];
  }
  if (!parts) return null;
  const iso = `${parts[0]}-${String(parts[1]).padStart(2, '0')}-${String(parts[2]).padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

const all = (pattern, text) => [...String(text).normalize('NFC').replace(/[*_]/g, '').matchAll(pattern)].map((m) => toIso(m[1])).filter(Boolean);

/** The newest "last updated" date the page shows about itself. */
export const pageUpdated = (text) => all(UPDATED, text).sort().at(-1) || null;

/** The "applies from" date written in the quote or just before it on the page. */
export function effectiveDate(quote, pageText) {
  const start = String(quote).trim().slice(0, 40);
  const at = String(pageText).indexOf(start);
  const passage = at < 0 ? quote : `${pageText.slice(Math.max(0, at - 200), at)}${quote}`;
  return all(EFFECTIVE, passage).at(-1) || null;
}

/** Signs that the figure is about to change. */
export function changeExpected(text, today) {
  return /\b(will (?:change|increase|rise|be updated)|proposed (?:change|increase)|changes? (?:are )?(?:coming|expected|announced)|is due to (?:change|increase))\b/i.test(text) || all(EFFECTIVE, text).some((iso) => iso > today);
}
