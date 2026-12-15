"use client";
/* Shared bits for the Dine directions: icons, engagement row (icon only), reserve state, poster image. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { posterUrl, type DEv } from "./curate";

export type DineCtx = {
  now: number;
  feed: { events: DEv[]; schools: { id: string; short: string; city: boolean }[] };
  going: Set<string>; saved: Set<string>;
  toggleSave: (e: never) => void; tapIn?: (e: never) => void; share?: (e: never) => void; openLine?: (e: never) => void;
};
export type DineApi = { ctx: DineCtx; signedIn: boolean; flash: (m: string) => void };

const SAVE_KEY = "five.dine.saved";
const synth = (e: DEv) => Boolean(e.tags?.includes("synthetic"));
const LIKE_KEY = "five.dine.liked", IN_KEY = "five.dine.reserved";
const load = (k: string) => { try { return new Set<string>(JSON.parse(localStorage.getItem(k) || "[]")); } catch { return new Set<string>(); } };
const store = (k: string, s: Set<string>) => { try { localStorage.setItem(k, JSON.stringify([...s])); } catch {} };

/* Reserve = Tap In. One tap confirms on this device straight away. When signed in it is also recorded through the app's existing RSVP (ctx.tapIn); signed out it stays local so nothing interrupts the tap.
   Like is local to this device (no event-like API exists). Save uses the app's saved events (ctx.toggleSave). Share and comment use the app's share sheet and Drop-a-Line sheet. */
export function useDine({ ctx, signedIn, flash }: DineApi) {
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [reserved, setReserved] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  useEffect(() => { setLiked(load(LIKE_KEY)); setReserved(load(IN_KEY)); setSaved(load(SAVE_KEY)); }, []);
  const isIn = useCallback((e: DEv) => reserved.has(e.id) || ctx.going.has(e.id), [reserved, ctx.going]);
  const reserve = useCallback((e: DEv) => {
    if (isIn(e)) return;
    setReserved((s) => { const n = new Set(s); n.add(e.id); store(IN_KEY, n); return n; });
    try { navigator.vibrate?.(14); } catch {}
    if (signedIn && !synth(e)) ctx.tapIn?.(e as never);
  }, [isIn, signedIn, ctx]);
  const unreserve = useCallback((e: DEv) => { setReserved((s) => { const n = new Set(s); n.delete(e.id); store(IN_KEY, n); return n; }); }, []);
  const isLiked = useCallback((e: DEv) => liked.has(e.id), [liked]);
  const like = useCallback((e: DEv) => { setLiked((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); store(LIKE_KEY, n); return n; }); try { navigator.vibrate?.(8); } catch {} }, []);
  const isSaved = useCallback((e: DEv) => ctx.saved.has(e.id) || saved.has(e.id), [ctx.saved, saved]);
  const save = useCallback((e: DEv) => { if (!synth(e)) return ctx.toggleSave(e as never); setSaved((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); store(SAVE_KEY, n); return n; }); }, [ctx]);
  const share = useCallback((e: DEv) => { if (!synth(e)) return ctx.share?.(e as never); try { if (navigator.share) navigator.share({ title: e.title, url: e.url || window.location.href }).catch(() => {}); else flash("Link copied"); } catch {} }, [ctx, flash]);
  const comment = useCallback((e: DEv) => { if (!synth(e)) ctx.openLine?.(e as never); }, [ctx]);
  return { isIn, reserve, unreserve, isLiked, like, isSaved, save, share, comment };
}
export type DineState = ReturnType<typeof useDine>;

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const Ic = {
  heart: (on: boolean) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M12 20.4s-7.6-4.5-7.6-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.2-7.6 10.2Z" {...S} fill={on ? "currentColor" : "none"} /></svg>,
  comment: <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M20.5 11.7a8.2 8.2 0 0 1-11.9 7.3L3.5 20.5l1.5-4.6A8.2 8.2 0 1 1 20.5 11.7Z" {...S} /></svg>,
  share: <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M21 3.5 10.2 14M21 3.5l-6.6 17-4.2-6.5L3.5 9.9 21 3.5Z" {...S} /></svg>,
  save: (on: boolean) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M6.2 3.8h11.6v16.4L12 16.1l-5.8 4.1V3.8Z" {...S} fill={on ? "currentColor" : "none"} /></svg>,
  check: <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden className="dn-check"><path d="m5 12.8 4.4 4.4L19 7.4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

/* Icon-only engagement row, Instagram style: like, comment (drops it on the Line), share, save. No counts, no names. */
export function Actions({ ev, d, className = "" }: { ev: DEv; d: DineState; className?: string }) {
  const liked = d.isLiked(ev), saved = d.isSaved(ev);
  return (
    <div className={"dn-acts " + className} role="group" aria-label="Engage">
      <button type="button" className={"dn-act" + (liked ? " on like" : "")} aria-label={liked ? "Unlike" : "Like"} aria-pressed={liked} onClick={() => d.like(ev)}>{Ic.heart(liked)}</button>
      <button type="button" className="dn-act" aria-label="Comment on the Line" onClick={() => d.comment(ev)}>{Ic.comment}</button>
      <button type="button" className="dn-act" aria-label="Share" onClick={() => d.share(ev)}>{Ic.share}</button>
      <button type="button" className={"dn-act save" + (saved ? " on" : "")} aria-label={saved ? "Unsave" : "Save"} aria-pressed={saved} onClick={() => d.save(ev)}>{Ic.save(saved)}</button>
    </div>
  );
}

/* Poster at its true ratio (or deliberately cropped by the parent); neutral tile when the image is missing. */
export function Poster({ ev, size = "h", className = "", children }: { ev: DEv; size?: "p" | "h"; className?: string; children?: ReactNode }) {
  const [bad, setBad] = useState(false);
  const [small, setSmall] = useState(false); // full-size file missing: fall back to the small one
  const src = posterUrl(ev, small ? "p" : size);
  return (
    <div className={"dn-poster " + className}>
      {src && !bad ? <img src={src} alt="" decoding="async" onError={() => (size === "h" && !small ? setSmall(true) : setBad(true))} /> : <span className="dn-ph" aria-hidden>{ev.title.slice(0, 1)}</span>}
      {children}
    </div>
  );
}
