"use client";
/* Pull up / Tap in plans for Dine. Stored on this device (localStorage) because there is no plan backend yet.
   - go: something you physically go to (a movie in theaters, a festival, a game at a venue) -> "Pull up"
   - watch: something you watch where it airs (a streamer/TV drop, an award show, a game on TV) -> "Tap in"
   Chains made here are local plans with an invite link; they are not the Line's server event chains yet. */
import { useCallback, useEffect, useState } from "react";
import type { DEv } from "./curate";
import type { Pick } from "./curate";

export type PlanMode = "go" | "watch";
export type Party = "place" | "online";
export type Plan = { id: string; mode: PlanMode; slot: string; slotT: number | null; where: string; party?: Party; chain?: { name: string; code: string; joined: boolean } | null; at: number };
export type Reminder = { id: string; title: string; mode: PlanMode; eventT: number; fireT: number; text: string; cta: string };

const PLAN_KEY = "five.dine.plans", REM_KEY2 = "five.dine.reminders2";
const loadJ = <T,>(k: string, f: T): T => { try { const v = JSON.parse(localStorage.getItem(k) || ""); return v ?? f; } catch { return f; } };
const saveJ = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

const WATCH_PLACE = /netflix|hbo|^max$|paramount\+|disney\+|hulu|prime video|apple tv|peacock|\bcbs\b|\bnbc\b|\babc\b|\bfox\b|espn|youtube|\btv\b|stream|online|twitch/i;
export function planMode(p: Pick): PlanMode {
  const m = (p.ev as DEv & { mode?: PlanMode | null }).mode;
  if (m === "go" || m === "watch") return m;
  return WATCH_PLACE.test((p.venue || "").trim()) ? "watch" : "go";
}
export const mainLabel = (mode: PlanMode) => (mode === "go" ? "Pull up" : "Tap in");

const TZ = "America/New_York";
const fmtDay = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(t));
const fmtTime = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(t)).replace(":00", "");
const dayPlus = (t: number, d: number) => t + d * 864e5;

export type Slot = { label: string; t: number | null };
/* Real choices only: the item's own date (and start time when it has one), plus the next days of its run for date-only items.
   Exact showtimes come from the ticket link, so none are invented here. */
export function slotsFor(p: Pick, mode: PlanMode): Slot[] {
  if (p.nodate || !p.ev.start) return [{ label: p.ev.when || "Any day", t: null }];
  const t = p.t;
  if (!p.ev.dateonly) return [{ label: fmtDay(t) + " · " + fmtTime(t) + " ET", t }];
  const n = mode === "go" && p.kind === "film" ? 4 : 3;
  const out: Slot[] = [];
  for (let d = 0; d < n; d++) out.push({ label: (d === 0 && mode === "go" && p.kind === "film" ? "Opening " : "") + fmtDay(dayPlus(t, d)), t: dayPlus(t, d) });
  return out;
}

export const ticketLink = (p: Pick) => p.ev.tix || ("https://www.google.com/search?q=" + encodeURIComponent(p.title + " tickets showtimes near me"));
export const airsOf = (p: Pick) => (p.ev as DEv & { airs?: string | null }).airs || p.venue || p.host;

export function countdown(t: number, now: number) {
  const ms = t - now; if (ms <= 0) return "Started";
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return d > 0 ? d + "d " + h + "h" : h > 0 ? h + "h " + m + "m" : m + "m";
}

const code = () => Math.random().toString(36).slice(2, 8);
export const inviteUrl = (p: Pick, c?: string | null) => "https://five.omanano.com/?dine=d&plan=" + encodeURIComponent(p.ev.id) + (c ? "&chain=" + c : "");
export const newChainCode = code;

type Store = { plans: Record<string, Plan>; rems: Record<string, Reminder> };
const subs = new Set<() => void>();
let cache: Store | null = null;
const get = (): Store => (cache ??= { plans: loadJ(PLAN_KEY, {}), rems: loadJ(REM_KEY2, {}) });
const emit = () => subs.forEach((f) => f());

export function usePlans() {
  const [, bump] = useState(0);
  useEffect(() => { cache = null; const f = () => bump((n) => n + 1); subs.add(f); f(); return () => { subs.delete(f); }; }, []);
  const s = typeof window === "undefined" ? { plans: {}, rems: {} } : get();
  const savePlan = useCallback((pl: Plan) => { const st = get(); st.plans[pl.id] = pl; saveJ(PLAN_KEY, st.plans); emit(); }, []);
  const leavePlan = useCallback((id: string) => { const st = get(); delete st.plans[id]; saveJ(PLAN_KEY, st.plans); emit(); }, []);
  const setReminder = useCallback((r: Reminder) => { const st = get(); st.rems[r.id] = r; saveJ(REM_KEY2, st.rems); emit(); }, []);
  const clearReminder = useCallback((id: string) => { const st = get(); delete st.rems[id]; saveJ(REM_KEY2, st.rems); emit(); }, []);
  return { plans: s.plans, rems: s.rems, savePlan, leavePlan, setReminder, clearReminder };
}

/* Every reminder carries an action: what happens next, and a CTA to join the plan. */
export function reminderFor(p: Pick, mode: PlanMode, now: number): Reminder {
  const t = p.nodate ? now + 864e5 : p.t;
  let fireT = t - 36e5;
  const dateOnly = Boolean(p.ev.dateonly || p.nodate);
  if (dateOnly) fireT = t + 15 * 36e5; // date-only items are stored at midnight ET: ping at 11 AM ET that day
  if (fireT < now + 6e4) fireT = Math.max(now + 6e4, t);
  const text = mode === "go" ? "We’ll ping you 1h before with seats near you" : "We’ll ping you 1h before with the watch party";
  return { id: p.ev.id, title: p.title, mode, eventT: t, fireT, text: dateOnly ? text.replace("1h before", "that morning") : text, cta: mode === "go" ? "Pull up" : "Join the watch party" };
}
