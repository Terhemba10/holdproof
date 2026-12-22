// How long each outside call took. Only names, statuses and times: never addresses, keys or text.
export function timed(label, started) {
  if (!process.env.NODE_TEST_CONTEXT) console.log(`[timing] ${label} ${Date.now() - started}ms`);
}
