import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { sign } from './tokens.js';
import { publicUrl } from './env.js';
import { noResultReason } from '../public/js/reason.js';

export const REPORT_SECONDS = 7 * 24 * 3600;

export const DISCLAIMERS = [
  'This report is supporting evidence. It is not an official proof of funds.',
  'It is not endorsed by any government.',
  "A wallet signature shows control of a key. It does not show the owner's legal name.",
];

export const shortAddress = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export async function buildReport({ input, rule, sources, result, now = new Date() }) {
  const id = randomBytes(6).toString('hex').toUpperCase();
  const holdings = sources.map((s) => ({
    type: s.type,
    label: s.label,
    kind: s.kind,
    checkedAt: s.checkedAt,
    totalUsd: s.totalUsd,
    assets: s.assets,
    checked: s.checked || [],
    failed: s.failed || [],
    removed: s.removed || 0,
    unsupported: s.unsupported,
    notCounted: s.notCounted || [],
    unlisted: s.unlisted || 0,
  }));
  const reason = noResultReason({ rule, result, totalUsd: holdings.reduce((sum, h) => sum + h.totalUsd, 0) });
  // The signed summary is what the QR code carries, so it must stay small.
  const summary = {
    id,
    case: input,
    rule: {
      amount: rule.amount,
      perMonth: rule.perMonth,
      currency: rule.currency,
      // Both places, as [name, total or monthly figure].
      places: rule.places?.map((p) => [p.place, p.total ?? p.amount, p.total === null ? 'month' : 'total']),
      verified: Boolean(rule.saved),
      crypto: rule.crypto.stance,
      holdingDays: rule.holding.days,
      checked: (rule.verifiedAt || rule.checkedAt)?.slice(0, 16),
      urls: [...new Set(rule.components.map((c) => c.url))].slice(0, 2),
    },
    // The lists are too long for a QR code, so only how many there are is signed here.
    sources: holdings.map((h) => ({ type: h.type, label: h.label, usd: h.totalUsd, at: h.checkedAt.slice(0, 16), n: h.assets.length, x: h.notCounted.length + h.unlisted, ...(h.failed.length ? { f: h.failed } : {}) })),
    result: {
      verdict: result.verdict,
      crypto: result.crypto ?? null,
      bank: result.bank ?? null,
      bankCurrency: result.bankCurrency ?? null,
      gap: result.gap ?? null,
      shortfall: result.shortfall ?? null,
      convertBy: result.convertBy ?? null,
      ...(reason ? { reason } : {}),
    },
  };
  const token = sign('report', summary, REPORT_SECONDS, now.getTime());
  const verifyUrl = `${publicUrl()}/verify#t=${token}`;
  const qr = await QRCode.toString(verifyUrl, { type: 'svg', errorCorrectionLevel: 'L', margin: 2 });
  return {
    id,
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + REPORT_SECONDS * 1000).toISOString(),
    case: input,
    rule,
    holdings,
    result,
    reason,
    disclaimers: DISCLAIMERS,
    token,
    verifyUrl,
    qr,
  };
}
