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
    throw new UserError('The search service returned an error. Please try again.', 502);
  }
  return response.json();
}

/** The full text of one page, for results the search returned almost empty. */
export async function extract(url) {
  const data = await call('/extract', { urls: [url], extract_depth: 'advanced', format: 'markdown' });
  return data.results?.[0]?.raw_content || '';
}

export async function search(query, includeDomains) {
  const data = await call('/search', {
    query,
    search_depth: 'advanced',
    max_results: 8,
    include_raw_content: 'markdown',
    ...(includeDomains?.length ? { include_domains: includeDomains } : {}),
  });
  return (data.results || []).map((r) => ({
    url: r.url,
    title: r.title || r.url,
    text: r.raw_content || r.content || '',
    score: r.score || 0,
  }));
}
