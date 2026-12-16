/* Ladder paging on the client: about 20 posts a page, more as you scroll, pull down at the top for a fresh mix. */
export const LADDER_PAGE = 20;
/** Start loading the next page this far before the end of the list (about two cards). */
export const PREFETCH_MARGIN = "0px 0px 1600px 0px";
/** Pull this far (after damping) to refresh. */
export const PULL_TRIGGER = 64;
export const PULL_MAX = 96;

export type LadderPage<T> = { lines: T[]; nextCursor?: number | null; total?: number };

/** Ladder URL for one page. seed fixes the order so pages never repeat; a new seed is a new mix. */
export function ladderUrl({ cursor = 0, limit = LADDER_PAGE, seed, following = false }: { cursor?: number; limit?: number; seed: number; following?: boolean }) {
  return "/api/line?scope=all&limit=" + limit + "&cursor=" + cursor + "&seed=" + seed + (following ? "&tip=following" : "");
}

/** Append a page, keeping the first copy of any id (a post seen on page 1 never shows again on page 2). */
export function mergePage<T extends { id: string }>(have: T[], page: T[]): T[] {
  const seen = new Set(have.map((l) => l.id));
  const add: T[] = [];
  for (const l of page) { if (!l || seen.has(l.id)) continue; seen.add(l.id); add.push(l); }
  return add.length ? have.concat(add) : have;
}

/** A new 31-bit seed, never 0 (0 means unshuffled). */
export function newSeed(rand: () => number = Math.random) {
  return 1 + Math.floor(rand() * 0x7ffffffe);
}

/** Rubber-band damping for the pull, like iOS: follows the finger at first, then resists. */
export function pullDistance(dy: number) {
  if (dy <= 0) return 0;
  return Math.min(PULL_MAX, dy * 0.5 * (1 - Math.min(dy, 400) / 1200));
}
