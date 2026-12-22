import { readFileSync } from 'node:fs';

/** Load .env for local runs. On Vercel the variables are already set. */
export function loadDotEnv(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const value = match[2].trim().replace(/^(["'])(.*)\1$/, '$2');
    if (value && !process.env[match[1]]) process.env[match[1]] = value;
  }
}

export class ConfigError extends Error {}

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new ConfigError(`The server is missing the ${name} setting.`);
  return value;
}

export function publicUrl() {
  return (process.env.PUBLIC_URL || 'http://localhost:3200').replace(/\/+$/, '');
}
