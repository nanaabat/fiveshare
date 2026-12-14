"use client";
/* Candidate icons for the dock's Line tab (replacing the droplet). Theme: "Drop a Line". Same 24-unit box, round caps and joins, ~2.05 stroke as Dine and Wine; the active version is heavier or filled.
   Not the default yet: pass lineIcon="plumb" | "hook" | "fall" | "note" | "bend" | "nib" to PhoneTabs (or add ?lineicon=plumb to the URL while previewing). */
import type { ReactNode } from "react";

export type LineIconId = "plumb" | "hook" | "fall" | "note" | "bend" | "nib";
const W = 2.05, WA = 2.8;   // outline stroke / heavier active stroke
const base = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
const S = { stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;
const CUT = "var(--esi-accent, #111)";   // cut-out colour inside filled shapes = the ink circle the active icon sits on

export const LINE_ICONS: Record<LineIconId, { label: string; render: (active: boolean) => ReactNode }> = {
  /* 1 · a line dropping down from a short bar, ending in a dot (plumb line / falling note) */
  plumb: { label: "Plumb line", render: (a) => <svg {...base}><path d="M5.5 4.5h13M12 4.5v9.5" {...S} strokeWidth={a ? WA : W} /><circle cx="12" cy="18" r="3" {...S} strokeWidth={W} fill={a ? "currentColor" : "none"} /></svg> },
  /* 2 · fishing line with a small hook ("drop a line") */
  hook: { label: "Fishing line + hook", render: (a) => <svg {...base}><path d="M14.5 3v11.8a4.2 4.2 0 0 1-8.4 0v-1.2" {...S} strokeWidth={a ? WA : W} /><path d="M6.1 13.6 3.9 11.9" {...S} strokeWidth={a ? WA : W} /></svg> },
  /* 3 · a short line falling, with motion ticks */
  fall: { label: "Falling line", render: (a) => <svg {...base}><path d="M12 11v9.5" {...S} strokeWidth={a ? 3.4 : 2.6} /><path d="M12 3.5v.01M12 7v1.5M7.2 12.8v4.2M16.8 12.8v4.2" {...S} strokeWidth={a ? WA : W} /></svg> },
  /* 4 · a note / speech shape with a line dropping out of it */
  note: { label: "Note + dropped line", render: (a) => <svg {...base}><rect x="3.8" y="3.4" width="16.4" height="10.6" rx="4.2" {...S} strokeWidth={W} fill={a ? "currentColor" : "none"} /><path d="M8.6 8.7h6.8" stroke={a ? CUT : "currentColor"} strokeWidth={W - 0.3} strokeLinecap="round" /><path d="M12 14v6.6" {...S} strokeWidth={a ? WA : W} /></svg> },
  /* 5 · a line that bends downward and ends in a drop */
  bend: { label: "Line ending in a drop", render: (a) => <svg {...base}><path d="M3.8 5.5h6.4a3.8 3.8 0 0 1 3.8 3.8v3.2" {...S} strokeWidth={a ? WA : W} /><path d="M14 12.8s-3.3 3.6-3.3 6.1a3.3 3.3 0 0 0 6.6 0c0-2.5-3.3-6.1-3.3-6.1Z" {...S} strokeWidth={W} fill={a ? "currentColor" : "none"} /></svg> },
  /* 6 · a pen nib drawing a line downward */
  nib: { label: "Pen nib + line", render: (a) => <svg {...base}><path d="M12 13.4 7.4 8l1.3-4.6h6.6L16.6 8Z" {...S} strokeWidth={W} fill={a ? "currentColor" : "none"} /><path d="M12 13.4V8.9" stroke={a ? CUT : "currentColor"} strokeWidth={W - 0.3} strokeLinecap="round" /><circle cx="12" cy="7.2" r="1" fill={a ? CUT : "currentColor"} /><path d="M12 17v4" {...S} strokeWidth={a ? WA : W} /></svg> },
};
export const LINE_ICON_IDS = Object.keys(LINE_ICONS) as LineIconId[];
export function LineIcon({ id, active }: { id: LineIconId; active: boolean }) { return <>{LINE_ICONS[id].render(active)}</>; }
