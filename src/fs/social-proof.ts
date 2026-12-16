/* Social proof (Jesse, Dec 16 2026): never show fabricated likers. Only real people (real users' taps/likes from D1, or real people the
   source itself names) may appear in a liker / going stack. No real likers means no faces: the row shows just the count, or nothing.
   The same placeholder people must never repeat across posts. */

export type Face = { id?: string | number | null; avatarUrl?: string | null; name?: string | null };

/** Ids and images that mark a seeded, example or mock person rather than a real one. */
const FAKE_ID = /^(seed|src|example|mock|demo|fake|placeholder)[-_:]/i;
const FAKE_SRC = /\/(wine-example\/avatar|example|mock|placeholder)[/-]/i;

export function isFakeFace(f: Face | null | undefined): boolean {
  if (!f || f.id === null || f.id === undefined || String(f.id).trim() === "") return true;
  if (FAKE_ID.test(String(f.id))) return true;
  return Boolean(f.avatarUrl && FAKE_SRC.test(f.avatarUrl));
}

/** Real faces only, deduped by id, in their original order. */
export function realFaces<T extends Face>(list: readonly T[] | null | undefined): T[] {
  const seen = new Set<string>(); const out: T[] = [];
  for (const f of list || []) { if (isFakeFace(f)) continue; const k = String(f.id); if (seen.has(k)) continue; seen.add(k); out.push(f); }
  return out;
}

/** The liker set a card shows, as a stable key ("" = no faces). */
export const likerKey = (faces: readonly Face[]) => faces.map((f) => String(f.id)).sort().join(",");

/** True when no two adjacent cards show the same non-empty liker set. */
export function adjacentDistinct(sets: readonly (readonly Face[])[]): boolean {
  for (let i = 1; i < sets.length; i++) { const a = likerKey(sets[i - 1]), b = likerKey(sets[i]); if (a && a === b) return false; }
  return true;
}
