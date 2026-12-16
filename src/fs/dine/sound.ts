"use client";
/* Dine sound: one tap on a speaker pill turns sound on, and it stays on for the session (hero, tiles and the swipe viewer), like Instagram / Netflix. */
import { useCallback, useEffect, useState } from "react";

const KEY = "five.dine.sound";
let on = false, loaded = false;
const subs = new Set<(v: boolean) => void>();
function load() { if (loaded) return; loaded = true; try { on = sessionStorage.getItem(KEY) === "1"; } catch {} }
export function setSound(v: boolean) { load(); on = v; try { sessionStorage.setItem(KEY, v ? "1" : "0"); } catch {} subs.forEach((f) => f(on)); }
export function useSound(): [boolean, () => void] {
  const [s, setS] = useState(false);
  useEffect(() => { load(); setS(on); subs.add(setS); return () => { subs.delete(setS); }; }, []);
  const toggle = useCallback(() => setSound(!on), []);
  return [s, toggle];
}
