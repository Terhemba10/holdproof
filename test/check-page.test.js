// The Check page run against a stand-in for the browser. No server, AI or search is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';

class Node_ {
  constructor(tag) { Object.assign(this, { tag, children: [], attrs: {}, on: {}, value: '' }); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, f) { this.on[k] = f; }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  replaceWith() {}
  get text() { return this.children.map((c) => (typeof c === 'string' ? c : c.text)).join(' '); }
}

test('a failed rule search still offers the price range for the case in the form', async () => {
  const form = new Node_('form');
  const output = new Node_('div');
  const button = new Node_('button');
  const names = ['nationality', 'residence', 'destination', 'purpose', 'applicationDate'];
  form.elements = Object.fromEntries(names.map((n) => [n, new Node_('select')]));
  form.querySelector = () => button;
  const older = { case: { nationality: 'NG', residence: 'QA', destination: 'FR', purpose: 'study', applicationDate: '2027-01-01' }, rule: { purpose: 'study', crypto: { stance: 'not_stated' }, holding: { days: 0 }, expiresAt: '2999-01-01T00:00:00Z', checkedAt: '2026-12-25T00:00:00Z' } };
  const store = new Map([['holdproof', JSON.stringify(older)]]);
  globalThis.document = { getElementById: (id) => (id === 'case-form' ? form : output), createElement: (t) => new Node_(t), createElementNS: (_, t) => new Node_(t) };
  globalThis.sessionStorage = { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) };
  const values = { nationality: 'NG', residence: 'QA', destination: 'GB', purpose: 'rent', applicationDate: '2027-03-01' };
  globalThis.FormData = class { *[Symbol.iterator]() { yield* Object.entries(values); } };
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return url === '/api/rule' && calls.length ? { ok: false, status: 503, json: async () => ({ error: 'The AI allowance is used up.' }) } : { ok: false, status: 404, json: async () => ({ error: 'none' }) };
  };
  // The older rule must not be re-checked here, so the page is loaded with it already fresh.
  older.rule.verifiedAt = new Date().toISOString();
  store.set('holdproof', JSON.stringify(older));

  await import('../public/js/check.js');
  await form.on.submit({ preventDefault() {} });

  assert.match(output.text, /Live money-rule search is unavailable right now\. Saved price ranges still work for London, Boston, Paris, Dubai and Doha\./);
  assert.match(output.text, /Estimate from web search/);
  assert.match(output.text, /Renting a home in United Kingdom/);
  assert.doesNotMatch(output.text, /The money rule/, 'the older rule for another case is not shown');

  values.destination = 'US';
  form.on.change();
  assert.match(output.text, /in United States/);
  delete globalThis.document;
});
