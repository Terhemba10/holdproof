import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceFor, REFERENCE_CITIES } from '../lib/reference.js';
import { planFor, summarise, codeFigures, research, PLANS } from '../lib/estimate.js';

test('every researched city gives a total in one currency for every purpose', () => {
  for (const { destination, city } of REFERENCE_CITIES) {
    for (const purpose of Object.keys(PLANS)) {
      const wanted = planFor(destination, purpose).searches.flatMap(([c]) => c);
      const data = referenceFor(destination, city, wanted);
      const summary = summarise(data, { destination, purpose, length: purpose === 'visit' ? 7 : 12 });
      assert.ok(summary.total && summary.total.low > 0 && summary.total.high >= summary.total.low, `${city} ${purpose}`);
      for (const f of data.figures) assert.ok(f.url.startsWith('https://') && f.quote, `${city} source`);
    }
  }
});

test('a city name is matched whatever its case, and others are searched live', () => {
  assert.ok(referenceFor('GB', ' LONDON ', ['rent']));
  assert.equal(referenceFor('US', 'London', ['rent']), null);
  assert.equal(referenceFor('GB', 'Leeds', ['rent']), null);
});

const page = (host, price) => ({ url: `https://${host}/leeds-rent`, title: 'Rent in Leeds 2026', text: `Average rent for a 1 bedroom apartment in Leeds: £${price} per month` });

test('when the AI cannot be reached, code reads the price, but only if two sites give it', async () => {
  const generate = async () => { throw Object.assign(new Error('limit'), { reason: 'quota' }); };
  const run = (pages) => research({ destination: 'GB', purpose: 'rent', city: 'Leeds', start: '2026-12-24' }, { generate, search: async (q) => (/1 bedroom/.test(q) ? pages : []), now: new Date('2026-12-24') });
  const two = await run([page('one.co.uk', '950'), page('two.co.uk', '1,100')]);
  assert.equal(two.figures.filter((f) => f.category === 'rent').length, 2);
  assert.equal(two.seen.error, undefined);
  const one = await run([page('one.co.uk', '950')]);
  assert.equal(one.figures.length, 0);
  assert.ok(one.seen.error);
  assert.equal(codeFigures([{ ...page('one.co.uk', '950'), lines: 'no price here', wanted: { categories: ['rent'] } }], 'GB').length, 0);
});
