// A site-wide budget for CoinStats credits, so the free plan (20,000 a month) is not used up.
// Only totals are stored, never whose balance was read.
import { getStore, PREFIX } from './store.js';
import { UserError } from './http.js';

/** What CoinStats charged for one network when this was measured. */
export const CREDITS_PER_NETWORK = 40;
const DAILY = 2000;
const MONTHLY = 18000;

const setting = (value, fallback) => (value && Number.isInteger(Number(value)) && Number(value) >= 0 ? Number(value) : fallback);

export async function spendCredits(amount, now = new Date()) {
  if (!(amount > 0)) return;
  const day = now.toISOString().slice(0, 10);
  const store = getStore();
  const unavailable = () => new UserError('Balance reading is temporarily unavailable. Please try again later.', 503);
  if (!store) throw unavailable();
  const dayKey = `${PREFIX}credits:day:${day}`;
  const monthKey = `${PREFIX}credits:month:${day.slice(0, 7)}`;
  let today;
  let month;
  try {
    [today] = await store.addMany([dayKey], amount, 26 * 3600);
    [month] = await store.addMany([monthKey], amount, 32 * 24 * 3600);
  } catch {
    // Without the counter the allowance cannot be protected.
    console.error('[credits] storage unavailable');
    throw unavailable();
  }
  const overMonth = month > setting(process.env.WALLET_MONTHLY_CREDITS, MONTHLY);
  if (!overMonth && today <= setting(process.env.WALLET_DAILY_CREDITS, DAILY)) return;
  await store.addMany([dayKey], -amount, 26 * 3600).catch(() => {});
  await store.addMany([monthKey], -amount, 32 * 24 * 3600).catch(() => {});
  throw new UserError(
    overMonth ? "This month's balance-reading allowance for the whole site is used up." : "Today's balance-reading allowance for the whole site is used up. It resets at 00:00 UTC.",
    429,
  );
}
