"use client";
/* Shared bits for the Dine directions: icons, engagement row (icon only), reserve state, poster image. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { posterUrl, type DEv } from "./curate";
import type { LineEnv } from "../nana-line";

export type DineCtx = {
  now: number;
  feed: { events: DEv[]; schools: { id: string; short: string; city: boolean }[] };
  going: Set<string>; saved: Set<string>;
  toggleSave: (e: never) => void; tapIn?: (e: never) => void; share?: (e: never) => void; openLine?: (e: never) => void;
};
export type DineApi = { ctx: DineCtx; signedIn: boolean; flash: (m: string) => void; token?: string | null; lineEnv?: LineEnv | null; signIn?: (note?: string) => void };

const SAVE_KEY = "five.dine.saved";
const synth = (e: DEv) => Boolean(e.tags?.includes("synthetic"));
const LIKE_KEY = "five.dine.liked", IN_KEY = "five.dine.reserved", REM_KEY = "five.dine.reminded", REP_KEY = "five.dine.reposted", CALL_KEY = "five.dine.calls";
const loadObj = (k: string): Record<string, string> => { try { return JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch { return {}; } };
const etDate = (t: number) => { const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t)); return p.replace(/-/g, ""); };
const utc = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/* Add-to-calendar: a tiny .ics generated on the device. Date-only items become all-day events. */
function downloadIcs(e: DEv) {
  try {
    const t = Date.parse(e.start); const day = e.dateonly;
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//five//dine//EN", "BEGIN:VEVENT", "UID:" + e.id + "@five", "DTSTAMP:" + utc(Date.now()),
      day ? "DTSTART;VALUE=DATE:" + etDate(t) : "DTSTART:" + utc(t), day ? "DTEND;VALUE=DATE:" + etDate(t + 864e5) : "DTEND:" + utc(t + 2 * 36e5),
      "SUMMARY:" + e.title.replace(/[,;]/g, " "), "LOCATION:" + (e.location || "").replace(/[,;]/g, " "), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e.title.replace(/[,;]/g, " "), day ? "TRIGGER:PT9H" : "TRIGGER:-PT1H", "END:VALARM", "END:VEVENT", "END:VCALENDAR"];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
    const a = document.createElement("a"); a.href = url; a.download = e.id + ".ics"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch {}
}
const load = (k: string) => { try { return new Set<string>(JSON.parse(localStorage.getItem(k) || "[]")); } catch { return new Set<string>(); } };
const store = (k: string, s: Set<string>) => { try { localStorage.setItem(k, JSON.stringify([...s])); } catch {} };

/* Reserve = Tap In. One tap confirms on this device straight away. When signed in it is also recorded through the app's existing RSVP (ctx.tapIn); signed out it stays local so nothing interrupts the tap.
   Like is local to this device (no event-like API exists). Save uses the app's saved events (ctx.toggleSave). Share and comment use the app's share sheet and Drop-a-Line sheet. */
export function useDine({ ctx, signedIn, flash }: DineApi) {
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [reserved, setReserved] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  const [reposted, setReposted] = useState<Set<string>>(new Set());
  const [calls, setCalls] = useState<Record<string, string>>({});
  const [tallies, setTallies] = useState<Record<string, string>>({});
  useEffect(() => { setLiked(load(LIKE_KEY)); setReserved(load(IN_KEY)); setSaved(load(SAVE_KEY)); setReminded(load(REM_KEY)); setReposted(load(REP_KEY)); setCalls(loadObj(CALL_KEY)); setTallies(loadObj(CALL_KEY + ".n")); }, []);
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
  const isReminded = useCallback((e: DEv) => reminded.has(e.id), [reminded]);
  const remind = useCallback((e: DEv) => {
    const on = !reminded.has(e.id);
    setReminded((s) => { const n = new Set(s); if (on) n.add(e.id); else n.delete(e.id); store(REM_KEY, n); return n; });
    if (on) { downloadIcs(e); flash("Reminder set. Added to your calendar."); } else flash("Reminder removed");
  }, [reminded, flash]);
  /* Repost is a local stub for now: it only records the repost on this device. It will need a hook on the Line / Wine side to show it to friends. */
  const isReposted = useCallback((e: DEv) => reposted.has(e.id), [reposted]);
  const repost = useCallback((e: DEv) => {
    const on = !reposted.has(e.id);
    setReposted((s) => { const n = new Set(s); if (on) n.add(e.id); else n.delete(e.id); store(REP_KEY, n); return n; });
    try { navigator.vibrate?.(10); } catch {} flash(on ? "Reposted. Friends can join from your Line." : "Repost removed");
  }, [reposted, flash]);
  /* Call it: a just-for-fun pick, no money. Stored on this device only (the pick and a local tap count per side). */
  const callOf = useCallback((e: DEv) => calls[e.id] || null, [calls]);
  const call = useCallback((e: DEv, side: string) => {
    if (calls[e.id]) return;
    const nc = { ...calls, [e.id]: side }; setCalls(nc); try { localStorage.setItem(CALL_KEY, JSON.stringify(nc)); } catch {}
    const key = e.id + "|" + side; const nt = { ...tallies, [key]: String(Number(tallies[key] || 0) + 1) }; setTallies(nt); try { localStorage.setItem(CALL_KEY + ".n", JSON.stringify(nt)); } catch {}
    try { navigator.vibrate?.(12); } catch {}
  }, [calls, tallies]);
  const tallyText = useCallback((e: DEv) => (e.pick ? "On this device: " + e.pick.map((s) => s + " " + Number(tallies[e.id + "|" + s] || 0)).join(" \u00b7 ") : ""), [tallies]);
  return { isIn, reserve, unreserve, isLiked, like, isSaved, save, share, comment, isReminded, remind, isReposted, repost, callOf, call, tallyText };
}
export type DineState = ReturnType<typeof useDine>;

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const Ic = {
  heart: (on: boolean) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M12 20.4s-7.6-4.5-7.6-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.2-7.6 10.2Z" {...S} fill={on ? "currentColor" : "none"} /></svg>,
  comment: <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M20.5 11.7a8.2 8.2 0 0 1-11.9 7.3L3.5 20.5l1.5-4.6A8.2 8.2 0 1 1 20.5 11.7Z" {...S} /></svg>,
  share: <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M21 3.5 10.2 14M21 3.5l-6.6 17-4.2-6.5L3.5 9.9 21 3.5Z" {...S} /></svg>,
  save: (on: boolean) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M6.2 3.8h11.6v16.4L12 16.1l-5.8 4.1V3.8Z" {...S} fill={on ? "currentColor" : "none"} /></svg>,
  repost: <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden><path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7H18m0 0-3-3m3 3-3 3M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6m0 0 3 3m-3-3 3-3" {...S} /></svg>,
  bell: (on: boolean) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5ZM10 20.5a2 2 0 0 0 4 0" {...S} fill={on ? "currentColor" : "none"} /></svg>,
  out: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M8 16 16 8m0 0H9m7 0v7" {...S} strokeWidth={2.2} /></svg>,
  sound: <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4v-5Z" fill="currentColor" /><path d="M16 9a4.2 4.2 0 0 1 0 6M18.4 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  muted: <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4v-5Z" fill="currentColor" /><path d="m16 9.5 4.5 5m0-5-4.5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" /></svg>,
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
      {src && !bad ? <img src={src} alt="" decoding="async" loading={size === "p" ? "lazy" : undefined} onError={() => (size === "h" && !small ? setSmall(true) : setBad(true))} /> : <span className="dn-ph" aria-hidden>{ev.title.slice(0, 1)}</span>}
      {children}
    </div>
  );
}
