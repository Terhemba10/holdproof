// A cost estimate from web search for one city, purpose and length of stay.
import { endpoint, UserError } from '../lib/http.js';
import { validateEstimate, research, summarise, explain, fold, planFor, CACHE_SECONDS } from '../lib/estimate.js';
import { getStore, PREFIX } from '../lib/store.js';
import { reserveEstimate, refundEstimate, UNAVAILABLE } from '../lib/quota.js';
import { sign } from '../lib/tokens.js';
import { referenceFor } from '../lib/reference.js';
import { KNOWN, PARENT_CHARGES as PARENTS, visaStatus, feeApplies } from '../lib/charges.js';
import { PARENT_CHARGES as AU_PARENTS } from '../public/js/au-figures.js';
import { countryName } from '../public/js/countries.js';

/** A source with its logo. The signature lets the logo address fetch only sites we listed. */
function source(url, title) {
  const host = new URL(url).hostname;
  return { url, host, title, logo: `/api/logo?site=${host}&t=${sign('logo', { host }, CACHE_SECONDS)}` };
}

/** Only charges that are this person's. Otherwise the answer is to check the official site. */
function charges(input, data) {
  const { destination, purpose, nationality } = input;
  if (!planFor(destination, purpose).fee) return { list: [], note: null };
  const status = visaStatus(nationality, destination, purpose);
  if (status === 'none') return { list: [], note: `A citizen of ${countryName(nationality)} should not need a visa for ${countryName(destination)}. Check the official site.` };
  const all = KNOWN[destination] ? (KNOWN[destination][purpose] || []) : data.fees.filter((f) => feeApplies(f, input));
  // The same fee read from two pages is shown once. The hand-read lists are left as they are.
  const once = KNOWN[destination] ? all : all.filter((f, i) => all.findIndex((g) => g.amount === f.amount && g.currency === f.currency) === i);
  const list = status === 'applies' ? once : [];
  return {
    list: list.map((f) => ({ label: f.label, amount: f.amount, high: f.high || null, per: f.per || null, currency: f.currency, quote: f.quote || null, source: source(f.url, f.title || f.label) })),
    note: list.length ? null : `We cannot confirm which visa fee applies to a citizen of ${countryName(nationality)} living in ${countryName(input.residence)}. Check the official site.`,
  };
}

export default endpoint({
  name: 'estimate',
  limit: { max: Number(process.env.ESTIMATE_RATE) || 10, windowMs: 600000, globalMax: Number(process.env.ESTIMATE_RATE) || 60 },
  async handler(body, req, res) {
    const input = validateEstimate(body);
    // Researched cities answer at once: no AI, no search, no daily limit, the same result every time.
    const saved = referenceFor(input.destination, input.city, planFor(input.destination, input.purpose).searches.flatMap(([c]) => c));
    const store = saved ? null : getStore();
    if (!saved && !store) throw new UserError(UNAVAILABLE, 503);
    const key = `${PREFIX}estimate:v2:${input.destination}:${input.purpose}:${input.start.slice(0, 4)}:${fold(input.city).replace(/ /g, '-')}`;
    const stored = saved ? null : await store.get(key).catch(() => null);
    let data = saved || (stored ? JSON.parse(stored) : null);
    const cached = Boolean(data);
    let keys = null;
    if (!data) {
      keys = await reserveEstimate(req, res);
      try {
        data = await research(input);
      } catch (error) {
        await refundEstimate(keys);
        throw error;
      }
      // An empty or half-finished search is not kept, so it can be tried again.
      if (data.figures.length && !data.failed) await store.set(key, JSON.stringify(data), CACHE_SECONDS).catch(() => {});
    }
    const summary = summarise(data, input);
    // A check that gives no amount is not counted.
    if (keys && !summary.total) await refundEstimate(keys);
    const government = charges(input, data);
    const parents = ['sponsorship', 'residence'].includes(input.purpose);
    return {
      case: input,
      cached,
      saved: Boolean(saved),
      checkedAt: data.checkedAt,
      incomplete: Boolean(data.failed),
      currency: summary.currency,
      total: summary.total,
      noHousing: summary.noHousing,
      why: saved || (summary.total && !summary.missing.length) ? null : explain(data),
      missing: summary.missing,
      thin: summary.thin,
      wide: summary.wide,
      lowConfidence: summary.lowConfidence,
      rows: summary.rows.map(({ found, ...r }) => ({
        ...r,
        sources: found.map((f) => ({ ...source(f.url, f.title), quote: f.quote })),
      })),
      charges: government.list,
      chargeNote: government.note,
      // Bringing or joining parents can cost far more than the first fee shows.
      parentWarning: parents,
      parentCharges: parents ? (input.destination === 'AU' ? AU_PARENTS : PARENTS[input.destination] || []) : [],
    };
  },
});
