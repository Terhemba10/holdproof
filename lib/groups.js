// A study case is one adult student. A figure written for anyone else is not theirs.
import { numbersIn, normalise } from './quotes.js';

const OTHER = /\bchild(?:ren)?\b|\bunder[- ](?:the age of )?1[68]\b|\b1[0-7] (?:or|and|to) 1[0-7][- ]year[- ]olds?\b|\bminors?\b|\bdependa?[e]?nts?\b|\bfamily members?\b|\bspouse\b|\bpartners?\b(?! (?:university|institution|organi[sz]ation))|\bresearch(?:er)?s?\b|\bjob[- ]?seek\w*|\bseeking (?:a )?(?:job|work|employment)|\borientation year\b|\bworkers?\b|\bemployees?\b|\bskilled migrants?\b|\bguardians?\b|\benfants?\b|\bmineurs?\b|\bchercheurs?\b/i;
// The word for the person. "Studying in London" says where, not who.
const STUDENT = /\bstudents?\b|étudiante?s?/i;

const flat = (s) => normalise(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The sentence of the quote that carries the amount. */
export function amountSentence(quote, amount) {
  const parts = String(quote).split(/(?<=[.!?])\s+|\n+/);
  return parts.find((p) => numbersIn(p).some((n) => Math.abs(n - amount) < 0.005)) || String(quote);
}

/** The nearest heading above, and the line just above, where the quote starts on its page. */
export function above(pageText, sentence) {
  const lines = String(pageText).split('\n').map((l) => l.trim()).filter(Boolean);
  const needle = flat(sentence).slice(0, 60);
  const at = lines.findIndex((l, i) => flat(l).includes(needle) || flat(`${l} ${lines[i + 1] || ''}`).startsWith(needle));
  if (at < 0) return { line: '', heading: '' };
  return { line: lines[at - 1] || '', heading: lines.slice(0, at).reverse().find((l) => /^#{1,6}\s/.test(l)) || '' };
}

/**
 * True when the amount belongs to a child, dependant, researcher, job seeker or worker.
 * The amount's own sentence decides first; if it names no one, the line and heading above do.
 */
export function otherGroup(pageText, quote, amount) {
  const sentence = amountSentence(quote, amount);
  if (OTHER.test(sentence)) return true;
  if (STUDENT.test(sentence)) return false;
  const { line, heading } = above(pageText, sentence);
  // "Child student" and "student guardian" do not make a heading about adult students.
  const names = (text) => OTHER.test(text) && !STUDENT.test(text.replace(/child(?:ren)?[ -]students?|students? guardians?/gi, 'child'));
  // A nearer line that is about students outranks an older heading.
  return names(line) || (!STUDENT.test(line) && names(heading));
}
