import { UserError } from './http.js';
import { countryName, PURPOSES } from '../public/js/countries.js';

export function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

export function validateCase(body, now = new Date()) {
  const out = {};
  for (const field of ['nationality', 'residence', 'destination']) {
    const code = body?.[field];
    if (typeof code !== 'string' || !countryName(code)) throw new UserError(`Choose a ${field === 'residence' ? 'country of residence' : field} from the list.`);
    out[field] = code;
  }
  if (!Object.hasOwn(PURPOSES, String(body.purpose))) throw new UserError('Choose a purpose from the list.');
  out.purpose = body.purpose;
  const date = String(body.applicationDate || '');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || isoDate(parsed) !== date) {
    throw new UserError('Enter the application date.');
  }
  if (date < isoDate(now)) throw new UserError('The application date cannot be in the past.');
  if (parsed.getTime() - now.getTime() > 3 * 366 * 864e5) throw new UserError('Choose a date within the next three years.');
  out.applicationDate = date;
  return out;
}

export function requireString(value, label, max = 200) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new UserError(`${label} is missing or not valid.`);
  return value.trim();
}
