import { ConfigError } from './env.js';
import { allow } from './ratelimit.js';
import { fingerprint, network } from './visitor.js';

/** An error whose message is safe to show to the person using the site. */
export class UserError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const MAX_BODY = 32 * 1024;

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

async function readBody(req, max) {
  // Vercel parses JSON bodies before the handler runs; the local server does not.
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > max) throw new UserError('That request is too large.', 413);
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (raw.length > max) throw new UserError('That request is too large.', 413);
    try {
      raw = JSON.parse(raw || '{}');
    } catch {
      throw new UserError('The request was not valid JSON.');
    }
  } else if (JSON.stringify(raw ?? {}).length > max) {
    throw new UserError('That request is too large.', 413);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new UserError('The request body must be a JSON object.');
  }
  return raw;
}

export function clientIp(req) {
  // x-real-ip is set by Vercel itself. x-forwarded-for is only a local fallback.
  return (
    req.headers['x-real-ip'] ||
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

/**
 * Wrap an API handler: method check, content type, rate limit and safe errors.
 * Request bodies and error details are never logged, so exchange keys cannot leak.
 */
export function endpoint({ method = 'POST', name, limit, maxBody = MAX_BODY, handler }) {
  return async function (req, res) {
    try {
      if (req.method !== method) {
        res.setHeader('Allow', method);
        return send(res, 405, { error: 'Method not allowed.' });
      }
      if (method === 'POST' && !String(req.headers['content-type'] || '').startsWith('application/json')) {
        return send(res, 415, { error: 'Send JSON with Content-Type: application/json.' });
      }
      if (limit && !allow(name, fingerprint(network(clientIp(req))), limit)) {
        res.setHeader('Retry-After', String(Math.ceil(limit.windowMs / 1000)));
        return send(res, 429, { error: 'Too many requests. Please wait a few minutes and try again.' });
      }
      const body = method === 'POST' ? await readBody(req, maxBody) : {};
      return send(res, 200, await handler(body, req, res));
    } catch (error) {
      if (error instanceof UserError) return send(res, error.status, { error: error.message, ...error.extra });
      if (error instanceof ConfigError) return send(res, 503, { error: error.message });
      console.error(`[${name}] ${error?.name || 'Error'}`);
      return send(res, 500, { error: 'Something went wrong on our side. Please try again.' });
    }
  };
}
