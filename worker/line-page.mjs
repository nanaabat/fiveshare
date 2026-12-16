/**
 * Ladder pages: GET /api/line?scope=all&limit=20&cursor=<offset>&seed=<n>.
 * The ranked Ladder is one fixed order for a given seed, deduped by id, so pages never repeat a post.
 * Pull-to-refresh sends a new seed: pinned posts stay on top, the rest is shuffled inside windows of 12,
 * so quality order holds but each refresh is a fresh mix.
 */
export const PAGE_SIZE = 20;
export const PAGE_MAX = 100;

/** Deterministic 32-bit PRNG (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** items: [{ line: { id, featured? } }]. No seed = the ranked order as is. */
export function mixWithSeed(items, seed, windowSize = 12) {
  if (!seed) return items;
  const rnd = rng(seed);
  const pinned = items.filter((it) => it.line.featured), rest = items.filter((it) => !it.line.featured);
  for (let w = 0; w < rest.length; w += windowSize) {
    for (let i = Math.min(rest.length, w + windowSize) - 1; i > w; i -= 1) { const j = w + Math.floor(rnd() * (i - w + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  }
  return [...pinned, ...rest];
}

/** Read cursor / limit / seed from the query, clamped. */
export function pageParams(searchParams) {
  const n = (k) => Number(searchParams.get(k));
  const limit = Math.min(Math.max(Math.floor(n("limit")) || 40, 1), PAGE_MAX);
  const cursor = Math.max(0, Math.min(Math.floor(n("cursor")) || 0, 100000));
  const seed = Math.floor(Math.abs(n("seed"))) % 4294967296 || 0;
  return { limit, cursor, seed };
}

/** One page of the ordered Ladder: dedupes by id first, then slices. */
export function pageOf(items, { cursor = 0, limit = PAGE_SIZE, seed = 0 } = {}) {
  const seen = new Set();
  const order = mixWithSeed(items.filter((it) => { const id = it?.line?.id; if (!id || seen.has(id)) return false; seen.add(id); return true; }), seed);
  const page = order.slice(cursor, cursor + limit);
  return { page, nextCursor: cursor + limit < order.length ? cursor + limit : null, total: order.length };
}
