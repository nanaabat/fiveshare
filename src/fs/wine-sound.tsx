"use client";
/* One global sound state for every Wine video and trailer (v11): defaults to ON, saved in localStorage "five.wine.sound" ("0" = off). Browsers refuse unmuted autoplay
   before the first user gesture, so playback starts muted and the first tap / touch / key anywhere on the page unlocks sound; from then on every video plays with sound
   (unless the person switched sound off with the speaker button). Only one video plays at a time (the autoplay registry below), so only one is ever audible. */
import { useEffect, useSyncExternalStore } from "react";

const KEY = "five.wine.sound";
let on = true; let unlocked = false; let inited = false; let snap = { on: true, muted: true };
const subs = new Set<() => void>();
const emit = () => { snap = { on, muted: !(on && unlocked) }; subs.forEach((f) => f()); };
function init() {
  if (inited || typeof window === "undefined") return; inited = true;
  try { on = localStorage.getItem(KEY) !== "0"; } catch { /* default on */ }
  const evs = ["pointerdown", "touchstart", "keydown", "click"] as const;
  const un = () => { if (unlocked) return; unlocked = true; emit(); evs.forEach((e) => window.removeEventListener(e, un, true)); };
  evs.forEach((e) => window.addEventListener(e, un, { capture: true, passive: true }));
  emit();
}
const sub = (f: () => void) => { init(); subs.add(f); return () => { subs.delete(f); }; };
const get = () => snap; const getServer = () => ({ on: true, muted: true });
/** { on: the person's preference (shown on the speaker button), muted: what the media element should actually do right now } */
export const useWineSound = () => useSyncExternalStore(sub, get, getServer);
export function toggleSound() { init(); unlocked = true; on = !on; try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* private mode */ } emit(); }

/* ---- autoplay registry: one playing video at a time ---- */
let current: { id: string; pause: () => void } | null = null;
export function claimPlayback(id: string, pause: () => void) { if (current && current.id !== id) current.pause(); current = { id, pause }; }
export function releasePlayback(id: string) { if (current && current.id === id) { current = null; freeSubs.forEach((f) => f()); } }
/** True when nothing owns playback (e.g. the full-screen viewer just closed). */
export const playbackFree = () => current === null;
const freeSubs = new Set<() => void>();
/** Calls cb (on the next frame) whenever playback is released, so a feed player that is still on screen can take it back. */
export function useOnPlaybackFree(cb: () => void, deps: unknown[]) {
  useEffect(() => { const f = () => requestAnimationFrame(() => { if (current === null) cb(); }); freeSubs.add(f); return () => { freeSubs.delete(f); }; }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Calls enter() when at least 60% of el is on screen and leave() when it is not. enter() should claimPlayback. */
export function useInView60(ref: React.RefObject<HTMLElement | null>, enter: () => void, leave: () => void, deps: unknown[]) {
  useEffect(() => {
    const el = ref.current; if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => { if (e.intersectionRatio >= 0.6) enter(); else leave(); }, { threshold: [0, 0.6, 1] });
    io.observe(el); return () => io.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
export const SpeakerIcon = ({ on }: { on: boolean }) => on
  ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 9.5v5h3.6L12.5 19V5L7.6 9.5H4Z" fill="currentColor" /><path d="M16 9a4.2 4.2 0 0 1 0 6M18.4 6.6a7.6 7.6 0 0 1 0 10.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
  : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 9.5v5h3.6L12.5 19V5L7.6 9.5H4Z" fill="currentColor" /><path d="m16.2 9.6 5 5M21.2 9.6l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;

/* ---- v12 global player controller (Instagram-style), shared by main-feed videos, trailers, Shorts and music previews ----
   One media plays at a time anywhere in Wine (claimPlayback above). Page hidden / app backgrounded = every player pauses (like IG); back in view = the one that was playing resumes.
   Positions are remembered per media id so a feed video resumes where it left off when you scroll back (IG feed behaviour). */
let hidden = false; const hiddenSubs = new Set<(h: boolean) => void>();
if (typeof document !== "undefined") {
  const upd = () => { const h = document.visibilityState === "hidden"; if (h !== hidden) { hidden = h; hiddenSubs.forEach((f) => f(h)); } };
  document.addEventListener("visibilitychange", upd);
  window.addEventListener("pagehide", () => { if (!hidden) { hidden = true; hiddenSubs.forEach((f) => f(true)); } });
  window.addEventListener("pageshow", () => { if (hidden && document.visibilityState !== "hidden") { hidden = false; hiddenSubs.forEach((f) => f(false)); } });
}
export const isPageHidden = () => hidden;
export function usePageHidden() { return useSyncExternalStore((f) => { hiddenSubs.add(f); return () => { hiddenSubs.delete(f); }; }, () => hidden, () => false); }

const positions = new Map<string, number>();
export const savePosition = (id: string, t: number) => { if (t > 0.5) positions.set(id, t); };
export const loadPosition = (id: string) => positions.get(id) || 0;
export const clearPosition = (id: string) => { positions.delete(id); };

/** Fade an audio/video element's volume down over ms, then pause (IG fades audio out quickly when you scroll away). Returns a cancel function. */
export function fadeOutThenPause(el: HTMLMediaElement, ms = 200, done?: () => void) {
  const start = el.volume; const t0 = performance.now(); let raf = 0; let cancelled = false;
  const step = (t: number) => { if (cancelled) return; const k = Math.min(1, (t - t0) / ms); el.volume = Math.max(0, start * (1 - k)); if (k < 1) raf = requestAnimationFrame(step); else { el.pause(); el.volume = start; done?.(); } };
  raf = requestAnimationFrame(step);
  return () => { cancelled = true; cancelAnimationFrame(raf); el.volume = start; };
}
export function fadeIn(el: HTMLMediaElement, ms = 180) {
  const t0 = performance.now(); el.volume = 0;
  const step = (t: number) => { const k = Math.min(1, (t - t0) / ms); el.volume = k; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
