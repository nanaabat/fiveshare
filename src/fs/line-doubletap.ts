/* Double tap on a Ladder card = OMG (Jesse, Dec 16 2026), like Instagram's double-tap heart.
   A double tap only turns OMG on, never off. Taps on buttons, links, inputs and the engagement rail are left alone. */
export const DOUBLE_TAP_MS = 320;
export const DOUBLE_TAP_SLOP = 28;
export const INTERACTIVE = "button, a, input, textarea, select, label, summary, [role=button], [role=link], [role=menu], [role=dialog], .ii1-line-rail, .ii1-line-card__rail, .ii1-post__actions, .ii1-line-actions";

export type Tap = { t: number; x: number; y: number };

export function isInteractiveTarget(el: { closest?: (s: string) => unknown } | null | undefined): boolean {
  return Boolean(el && typeof el.closest === "function" && el.closest(INTERACTIVE));
}

/** Pure: given the previous tap and this one, is this a double tap? Returns the tap to remember next (null after a double tap). */
export function nextTap(prev: Tap | null, cur: Tap): { double: boolean; keep: Tap | null } {
  if (prev && cur.t - prev.t <= DOUBLE_TAP_MS && cur.t >= prev.t && Math.hypot(cur.x - prev.x, cur.y - prev.y) <= DOUBLE_TAP_SLOP) return { double: true, keep: null };
  return { double: false, keep: cur };
}

/** Double tap only turns OMG on. */
export function doubleTapTurnsOn(omgByMe: boolean): boolean { return !omgByMe; }
