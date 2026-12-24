// Local server that mimics Vercel: serves public/ (with clean URLs), runs api/*.js
// and applies the headers from vercel.json.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadDotEnv } from '../lib/env.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const publicDir = join(root, 'public');
const headers = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers[0].headers;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

export function createApp() {
  return createServer(async (req, res) => {
    for (const { key, value } of headers) if (key !== 'Strict-Transport-Security') res.setHeader(key, value);
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname.startsWith('/api/')) {
        const name = pathname.slice(5);
        const file = join(root, 'api', `${name}.js`);
        if (/^[a-z]+$/.test(name) && existsSync(file)) {
          const { default: handler } = await import(pathToFileURL(file));
          return await handler(req, res);
        }
      } else {
        let path = normalize(join(publicDir, decodeURIComponent(pathname)));
        if (path === publicDir || path === publicDir + sep) path = join(publicDir, 'index.html');
        if (path.startsWith(publicDir + sep)) {
          if (!extname(path)) path += '.html';
          if (existsSync(path)) {
            res.setHeader('Content-Type', TYPES[extname(path)] || 'application/octet-stream');
            return res.end(await readFile(path));
          }
        }
      }
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(await readFile(join(publicDir, '404.html')));
    } catch {
      res.statusCode = 500;
      res.end('Server error');
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Only here, so that tests never read your keys.
  loadDotEnv(join(root, '.env'));
  // Higher estimate limits for testing on this computer. The live site never runs this file.
  for (const name of ['ESTIMATE_DAILY_CAP', 'ESTIMATE_VISITOR_LIMIT', 'ESTIMATE_NETWORK_LIMIT', 'ESTIMATE_RATE']) process.env[name] ||= '500';
  const port = Number(process.env.PORT) || 3200;
  createApp().listen(port, '127.0.0.1', () => console.log(`HoldProof on http://localhost:${port}`));
}
