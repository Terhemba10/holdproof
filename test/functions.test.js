import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';

test('the number of server functions fits the Vercel free plan', () => {
  const functions = readdirSync(new URL('../api/', import.meta.url)).filter((f) => f.endsWith('.js'));
  assert.ok(functions.length <= 12, `${functions.length} functions, and the plan allows 12`);
});
