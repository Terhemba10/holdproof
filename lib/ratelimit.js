// In-memory limits. Each serverless instance keeps its own counts, so this slows
// abuse down but is not a hard global cap. A shared store would be needed for that.
const hits = new Map();

export function allow(name, key, { max, windowMs, globalMax }, now = Date.now()) {
  if (hits.size > 5000) hits.clear();
  const take = (id, limit) => {
    const recent = (hits.get(id) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(id, recent);
      return false;
    }
    recent.push(now);
    hits.set(id, recent);
    return true;
  };
  if (!take(`${name}:${key}`, max)) return false;
  return globalMax ? take(`${name}:*`, globalMax) : true;
}

export function resetLimits() {
  hits.clear();
}
