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

/** Windowed Fisher-Yates: items only move inside their window, so the ranking roughly holds. */
function shuffleWindows(list, size, rnd) {
  for (let w = 0; w < list.length; w += size) {
    for (let i = Math.min(list.length, w + size) - 1; i > w; i -= 1) { const j = w + Math.floor(rnd() * (i - w + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  }
  return list;
}

export const PINNED_FIXED = 3;
/**
 * items: [{ line: { id, featured? } }]. No seed = the ranked order as is.
 * With a seed: the first 3 pinned Ladder posts stay put, the other pinned posts mix in windows of 6 (still above everything else),
 * and the ranked rest mixes in windows of 12. So every refresh opens on the same top of the Ladder but a different first screen below it.
 */
export function mixWithSeed(items, seed, windowSize = 12) {
  if (!seed) return items;
  const rnd = rng(seed);
  const pinned = items.filter((it) => it.line.featured), rest = items.filter((it) => !it.line.featured);
  const top = pinned.slice(0, PINNED_FIXED), more = shuffleWindows(pinned.slice(PINNED_FIXED), 6, rnd);
  return [...top, ...more, ...shuffleWindows(rest, windowSize, rnd)];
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
