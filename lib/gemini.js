import { requireEnv } from './env.js';
import { UserError } from './http.js';

// Gemini Interactions API. https://ai.google.dev/api/interactions-api
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';

// Used when the main model is overloaded or slow.
const SLOW = 'We could not finish this check just now. Please try again in a few minutes.';
const BUDGET_MS = 90000;
const FALLBACK_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];

export async function generateJson({ system, input, schema }, { pause = 2000 } = {}) {
  const key = requireEnv('GEMINI_API_KEY');
  const main = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const plan = [main, main, ...FALLBACK_MODELS];
  let failure;
  let outOfQuota = true;
  // Stop in time for the request to finish and the visitor's count to be given back.
  const deadline = Date.now() + BUDGET_MS;
  for (const [attempt, model] of plan.entries()) {
    if (attempt && deadline - Date.now() < 5000) break;
    if (attempt) await new Promise((r) => setTimeout(r, pause));
    let response;
    try {
      response = await fetch(URL_, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, 'Api-Revision': '2026-05-20' },
        body: JSON.stringify({
          model,
          system_instruction: system,
          input,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: { type: 'text', mime_type: 'application/json', schema },
        }),
        signal: AbortSignal.timeout(Math.min(35000, deadline - Date.now())),
      });
    } catch {
      failure = new UserError(SLOW, 502);
      outOfQuota = false;
      continue;
    }
    if (response.ok) return parseInteraction(await response.json());
    console.error(`[gemini] ${model} HTTP ${response.status}`);
    // A used-up daily quota will not clear in seconds, so go straight to the next model.
    if (response.status === 429) while (plan[attempt + 1] === model) plan.splice(attempt + 1, 1);
    outOfQuota &&= response.status === 429;
    failure = new UserError(SLOW, 503);
    if (![429, 500, 502, 503, 504].includes(response.status)) break;
  }
  // Google's own daily reset is not at 00:00 UTC, so no time is promised here.
  if (outOfQuota) throw new UserError('The free AI allowance is used up for now. Please try again later.', 503);
  throw failure;
}

export function parseInteraction(data) {
  const text = (data?.steps || [])
    .filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content || [])
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('');
  if (data?.status !== 'completed' || !text) {
    throw new UserError('The AI service could not finish reading the pages. Please try again.', 502);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new UserError('The AI service sent an unreadable answer. Please try again.', 502);
  }
}
