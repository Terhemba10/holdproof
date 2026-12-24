import { requireEnv } from './env.js';
import { UserError } from './http.js';
import { timed } from './timing.js';

// Gemini Interactions API. https://ai.google.dev/api/interactions-api
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const SLOW = 'We could not finish this check just now. Please try again in a few minutes.';
// One try per model, so a slow or overloaded model is left quickly, then the main model once more.
export const BUDGET_MS = 85000;
const FALLBACK_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];
const TIMEOUTS_MS = [35000, 25000, 20000, 25000];
// The wait before going back to the main model, as a multiple of the usual pause.
const LAST_PAUSE = 4;

export async function generateJson({ system, input, schema, deadline = Date.now() + BUDGET_MS }, { pause = 500, models, timeouts = TIMEOUTS_MS } = {}) {
  const key = requireEnv('GEMINI_API_KEY');
  const main = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const plan = models || [main, ...FALLBACK_MODELS, main];
  let failure;
  let outOfQuota = true;
  // The deadline stops in time for the request to finish and the visitor's count to be given back.
  for (const [attempt, model] of plan.entries()) {
    if (attempt && deadline - Date.now() < 5000) break;
    if (attempt) await new Promise((r) => setTimeout(r, attempt === plan.length - 1 ? pause * LAST_PAUSE : pause));
    const started = Date.now();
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
        signal: AbortSignal.timeout(Math.min(timeouts[attempt], deadline - Date.now())),
      });
    } catch {
      timed(`gemini ${model} no answer`, started);
      failure = new UserError(SLOW, 502);
      failure.reason = `${model} gave no answer in time`;
      outOfQuota = false;
      continue;
    }
    timed(`gemini ${model} ${response.status}`, started);
    if (response.ok) {
      try {
        return parseInteraction(await response.json());
      } catch (error) {
        console.error(`[gemini] ${model} unreadable answer`);
        failure = error instanceof UserError ? error : new UserError(SLOW, 502);
        outOfQuota = false;
        continue;
      }
    }
    console.error(`[gemini] ${model} HTTP ${response.status}`);
    outOfQuota &&= response.status === 429;
    failure = new UserError(SLOW, 503);
    failure.reason = `Google returned ${response.status === 429 ? '429, free quota used up' : response.status === 503 ? '503, model overloaded' : response.status}`;
    if (![404, 429, 500, 502, 503, 504].includes(response.status)) break;
  }
  // Google's own daily reset is not at 00:00 UTC, so no time is promised here.
  if (outOfQuota) throw Object.assign(new UserError('The free AI allowance is used up for now. Please try again later.', 503), { reason: 'Google returned 429, free quota used up' });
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
