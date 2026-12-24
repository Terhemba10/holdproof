import { requireEnv } from './env.js';
import { UserError } from './http.js';
import { timed } from './timing.js';

const BASE = 'https://api.tavily.com';

async function call(path, body) {
  const key = requireEnv('TAVILY_API_KEY');
  let response;
  const started = Date.now();
  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    timed(`tavily ${path} no answer`, started);
    throw new UserError('The search service did not answer in time. Please try again.', 502);
  }
  timed(`tavily ${path} ${response.status}`, started);
  if (!response.ok) {
    if ([429, 432, 433].includes(response.status)) {
      throw new UserError('The search service has reached its usage limit. Please try again later.', 503);
    }
    console.error(`[tavily] HTTP ${response.status}`);
    throw Object.assign(new UserError('The search service returned an error. Please try again.', 502), { upstream: response.status });
  }
  return response.json();
}

/** The full text of several pages at once, by the address asked for. */
export async function extractMany(urls) {
  const data = await call('/extract', { urls, extract_depth: 'advanced', format: 'markdown' });
  const results = data.results || [];
  const plain = (url) => String(url).replace(/:443(?=\/)/, '').replace(/\/$/, '');
  return new Map(urls.map((url) => [url, (urls.length === 1 ? results[0] : results.find((r) => plain(r.url) === plain(url)))?.raw_content || '']));
}

/** The full text of one page, for results the search returned almost empty. */
export async function extract(url) {
  return (await extractMany([url])).get(url);
}

export async function search(query, includeDomains, { depth = 'advanced', results = 8 } = {}) {
  const request = { query, search_depth: depth, max_results: results, include_raw_content: 'markdown' };
  let data;
  try {
    data = await call('/search', includeDomains?.length ? { ...request, include_domains: includeDomains } : request);
  } catch (error) {
    // A domain list the service will not accept: search everywhere. Only official pages are kept anyway.
    if (error.upstream !== 400 || !includeDomains?.length) throw error;
    data = await call('/search', request);
  }
  return (data.results || []).map((r) => ({
    url: r.url,
    title: r.title || r.url,
    text: r.raw_content || r.content || '',
    score: r.score || 0,
  }));
}
