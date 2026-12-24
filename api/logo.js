// The logo of an official website, served from here so the page's security policy can stay
// "images from this site only" and the visitor's browser never contacts another site for it.
import { logoFor, officialSite, publicSite } from '../lib/logo.js';
import { verify } from '../lib/tokens.js';

export default async function handler(req, res) {
  const query = new URL(req.url, 'http://localhost').searchParams;
  const site = (query.get('site') || '').toLowerCase();
  // A signed address is one an estimate listed. Its site need not be a government one.
  const listed = query.has('t') && verify('logo', query.get('t')).data?.host === site;
  const allowed = listed ? (host) => officialSite(host) || publicSite(host) : officialSite;
  const logo = req.method === 'GET' ? await logoFor(site, allowed).catch(() => null) : null;
  res.statusCode = logo ? 200 : 404;
  res.setHeader('Cache-Control', logo ? 'public, max-age=604800, s-maxage=2592000' : 'public, max-age=3600, s-maxage=86400');
  if (logo) res.setHeader('Content-Type', logo.type);
  res.end(logo?.body);
}
