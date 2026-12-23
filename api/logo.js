// The logo of an official website, served from here so the page's security policy can stay
// "images from this site only" and the visitor's browser never contacts another site for it.
import { logoFor } from '../lib/logo.js';

export default async function handler(req, res) {
  const site = new URL(req.url, 'http://localhost').searchParams.get('site') || '';
  const logo = req.method === 'GET' ? await logoFor(site).catch(() => null) : null;
  res.statusCode = logo ? 200 : 404;
  res.setHeader('Cache-Control', logo ? 'public, max-age=604800, s-maxage=2592000' : 'public, max-age=3600, s-maxage=86400');
  if (logo) res.setHeader('Content-Type', logo.type);
  res.end(logo?.body);
}
