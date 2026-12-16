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
export function releasePlayback(id: string) { if (current && current.id === id) current = null; }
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
