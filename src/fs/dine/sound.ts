"use client";
/* Dine sound, Netflix style.
   - The preference lives in localStorage ("five.dine.sound") and defaults to ON: Jesse wants to hear the video until she taps the speaker to X.
   - Browsers only allow sound after the person has touched the page, so every video starts muted and the first tap, click, key or touch
     anywhere on the page "unlocks" sound; from then on the playing video is heard. The speaker button shows the X while nothing is audible.
   - Only one video is heard at a time: components that want sound claim it (useSoundOwner); the most recent claimant that still wants
     it owns the audio, everyone else stays muted. When it lets go, sound falls back to the previous one (e.g. the hero). */
import { useCallback, useEffect, useState } from "react";

const KEY = "five.dine.sound";
let pref = true, unlocked = false, loaded = false;
let stack: string[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function unlock(ev: Event) {
  const t = ev.target as Element | null;
  if (t && typeof t.closest === "function" && t.closest("[data-sound-toggle]")) return; // the speaker button decides for itself
  if (unlocked) return;
  unlocked = true; detach(); emit();
}
const EVTS = ["pointerdown", "touchstart", "keydown", "click"] as const;
function detach() { for (const e of EVTS) window.removeEventListener(e, unlock, true); }
function load() {
  if (loaded || typeof window === "undefined") return; loaded = true;
  try { const v = localStorage.getItem(KEY); pref = v === null ? true : v === "1"; } catch {}
  for (const e of EVTS) window.addEventListener(e, unlock, { capture: true, passive: true });
}

/** Effective sound: the person wants it and has touched the page. */
const audible = () => pref && unlocked;

export function setSound(v: boolean) {
  load(); pref = v; unlocked = true; detach();
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch {}
  emit();
}

function useTick() {
  const [, set] = useState(0);
  useEffect(() => { load(); const f = () => set((n) => n + 1); subs.add(f); f(); return () => { subs.delete(f); }; }, []);
}

/** [sound audible now, toggle]. The toggle turns sound on when it is off (or still locked) and off when it is on. */
export function useSound(): [boolean, () => void] {
  useTick();
  const on = loaded && audible();
  const toggle = useCallback(() => setSound(!audible()), []);
  return [on, toggle];
}

/** True when this component should play with sound: sound is audible and it is the newest component that wants it. */
export function useSoundOwner(key: string, want: boolean): boolean {
  useTick();
  useEffect(() => {
    if (!want) return;
    stack = stack.filter((k) => k !== key).concat(key); emit();
    return () => { stack = stack.filter((k) => k !== key); emit(); };
  }, [key, want]);
  return loaded && want && audible() && stack[stack.length - 1] === key;
}
