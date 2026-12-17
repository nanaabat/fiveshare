"use client";
/* Pull up / Tap in plans for Dine, saved on the server (fiveshare-api /api/dine/*, D1 tables from migration 0007) and tied to the signed-in account.
   - go: something you physically go to (a movie in theaters, a festival, a game at a venue) -> "Pull up"
   - watch: something you watch where it airs (a streamer/TV drop, an award show, a game on TV) -> "Tap in"
   Chains are the Line's server event chains (/api/event-chains, event id "dine:<item>").
   The who's-going row is real: counts and faces of people with saved plans, people you follow or who follow you first.
   Reminders are sent by the Worker cron as Web Push and always land in the in-app reminders inbox. Signed out -> the sign-up prompt. */
import { useEffect, useState } from "react";
import type { DEv } from "./curate";
import type { Pick } from "./curate";

export type PlanMode = "go" | "watch";
export type Party = "place" | "online";
export type ServerPlan = { itemId: string; mode: PlanMode; slot: string | null; slotAt: string | null; venue: string | null; party: Party | null; partyPlace: string | null; chainId: string | null; createdAt: string; updatedAt: string };
export type Plan = { id: string; mode: PlanMode; slot: string; slotT: number | null; where: string; venue: string | null; party?: Party; partyPlace: string | null; chainId: string | null; at: number };
export type Reminder = { id: string; itemId: string; mode: PlanMode; title: string; body: string; cta: string; url: string; eventAt: string | null; fireAt: string; status: "pending" | "sending" | "sent" | "failed"; delivered: "push" | "inbox" | null; sentAt: string | null; seen: boolean; text?: string };
export type Face = { id: string; name: string; username: string | null; avatarUrl: string | null; known: boolean };
export type MeFace = { id: string; name: string; username: string | null; avatarUrl: string | null };
export type Going = { count: number; mine: boolean; faces: Face[]; friends: number; me?: MeFace | null };

type Fetcher = <T>(path: string, init?: RequestInit & { token?: string | null }) => Promise<T>;
const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/+$/, "");
const plainFetch: Fetcher = async <T,>(path: string, init: RequestInit & { token?: string | null } = {}) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = "Bearer " + init.token;
  const res = await fetch(API_BASE + path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong (" + res.status + ")"), { status: res.status });
  return data as T;
};

const WATCH_PLACE = /netflix|hbo|^max$|paramount\+|disney\+|hulu|prime video|apple tv|peacock|\bcbs\b|\bnbc\b|\babc\b|\bfox\b|espn|youtube|\btv\b|stream|online|twitch/i;
export function planMode(p: Pick): PlanMode {
  const m = (p.ev as DEv & { mode?: PlanMode | null }).mode;
  if (m === "go" || m === "watch") return m;
  return WATCH_PLACE.test((p.venue || "").trim()) ? "watch" : "go";
}
export const mainLabel = (mode: PlanMode) => (mode === "go" ? "Pull up" : "Tap in");
export const chainEventId = (id: string) => "dine:" + id;

const TZ = "America/New_York";
const fmtDay = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(t));
const fmtTime = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(t)).replace(":00", "");
export const fmtWhen = (iso: string | null) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? fmtDay(t) + " · " + fmtTime(t) + " ET" : ""; };
const dayPlus = (t: number, d: number) => t + d * 864e5;

export type Slot = { label: string; t: number | null };
/* Real choices only: the item's own date (and start time when it has one), plus the next days of its run for date-only items.
   Exact showtimes come from the ticket link, so none are invented here. The server checks the day is inside the run. */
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
export const inviteUrl = (p: Pick) => "https://five.omanano.com/?dine=d&plan=" + encodeURIComponent(p.ev.id);

/* ---------------------------------------------------------------- store (module level, shared by every sheet and row) */
type Cfg = { api: Fetcher; token: string | null; signIn: (note?: string) => void; flash: (m: string) => void };
let cfg: Cfg = { api: plainFetch, token: null, signIn: () => {}, flash: () => {} };
type Store = { plans: Record<string, Plan>; rems: Record<string, Reminder>; going: Record<string, Going>; unseen: number; pushDevices: number; loaded: boolean };
let st: Store = { plans: {}, rems: {}, going: {}, unseen: 0, pushDevices: 0, loaded: false };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (patch: Partial<Store>) => { st = { ...st, ...patch }; emit(); };

export function toPlan(s: ServerPlan, airs?: string | null): Plan {
  const where = s.mode === "go" ? s.venue || "Near you" : s.party === "online" ? "Online watch party · " + (s.venue || airs || "") : (s.partyPlace ? s.partyPlace + " · " : "") + "on " + (s.venue || airs || "");
  const t = Date.parse(s.slotAt || "");
  return { id: s.itemId, mode: s.mode, slot: s.slot || "", slotT: Number.isFinite(t) ? t : null, where, venue: s.venue, party: s.party || undefined, partyPlace: s.partyPlace, chainId: s.chainId, at: Date.parse(s.updatedAt) || Date.now() };
}

let loadSeq = 0;
export async function refreshMine() {
  const seq = ++loadSeq;
  if (!cfg.token) { set({ plans: {}, rems: {}, unseen: 0, pushDevices: 0, loaded: true }); return; }
  try {
    const [a, b] = await Promise.all([
      cfg.api<{ plans: ServerPlan[] }>("/api/dine/plans", { token: cfg.token }),
      cfg.api<{ reminders: Reminder[]; unseen: number; pushDevices: number }>("/api/dine/reminders", { token: cfg.token }),
    ]);
    if (seq !== loadSeq) return;
    set({ plans: Object.fromEntries(a.plans.map((x) => [x.itemId, toPlan(x)])), rems: Object.fromEntries(b.reminders.map((x) => [x.itemId, x])), unseen: b.unseen, pushDevices: b.pushDevices, loaded: true });
  } catch { if (seq === loadSeq) set({ loaded: true }); }
}
const goingWant = new Set<string>();
let goingTimer: number | null = null;
export function refreshGoing(ids: string[]) {
  ids.forEach((i) => goingWant.add(i));
  if (goingTimer != null) return;
  goingTimer = window.setTimeout(async () => {
    goingTimer = null;
    const all = [...goingWant];
    for (let i = 0; i < all.length; i += 40) {
      try { const r = await cfg.api<{ going: Record<string, Going> }>("/api/dine/going?items=" + all.slice(i, i + 40).map(encodeURIComponent).join(","), { token: cfg.token }); set({ going: { ...st.going, ...r.going } }); } catch {}
    }
  }, 30);
}

export function configurePlans(c: Partial<Cfg>) {
  const tokenChanged = c.token !== undefined && c.token !== cfg.token;
  cfg = { ...cfg, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) } as Cfg;
  if (c.token === null) cfg.token = null;
  if (tokenChanged || !st.loaded) { void refreshMine(); if (goingWant.size) refreshGoing([]); }
}
export const plansToken = () => cfg.token;
export const plansApi = () => cfg.api;
/* Signed out -> the app's sign-up sheet. Dine's own sheets close first so the sign-up sheet is on top. */
export const DINE_SIGNIN_EVENT = "five:dine-signin";
const signIn = (note: string) => { try { window.dispatchEvent(new Event(DINE_SIGNIN_EVENT)); } catch {} cfg.signIn(note); };
export const askSignIn = (note: string) => signIn(note);

class SignedOut extends Error {}
const need = (note: string) => { if (!cfg.token) { signIn(note); throw new SignedOut(note); } return cfg.token; };
export const isSignedOut = (e: unknown) => e instanceof SignedOut || (e as { status?: number })?.status === 401;

export type PlanBody = { slot?: string; slotAt?: string | null; venue?: string; party?: Party; partyPlace?: string; chainId?: string | null };
export async function savePlan(p: Pick, b: PlanBody): Promise<Plan> {
  const mode = planMode(p);
  const token = need(mode === "go" ? "Sign up to pull up with friends" : "Sign up to tap in with friends");
  const r = await cfg.api<{ plan: ServerPlan }>("/api/dine/plans/" + encodeURIComponent(p.ev.id), { method: "POST", token, body: JSON.stringify({ ...b, slotAt: b.slotAt ?? null }) });
  const pl = toPlan(r.plan, airsOf(p));
  set({ plans: { ...st.plans, [pl.id]: pl } });
  refreshGoing([p.ev.id]);
  if (st.rems[p.ev.id]?.status === "pending") void refreshMine();
  return pl;
}
export async function leavePlan(id: string) {
  const token = need("Sign up to make plans");
  await cfg.api("/api/dine/plans/" + encodeURIComponent(id), { method: "DELETE", token });
  const plans = { ...st.plans }; delete plans[id]; set({ plans }); refreshGoing([id]);
}
export async function setReminder(p: Pick): Promise<Reminder> {
  const token = need("Sign up to get reminders");
  const r = await cfg.api<{ reminder: Reminder }>("/api/dine/reminders/" + encodeURIComponent(p.ev.id), { method: "POST", token, body: "{}" });
  set({ rems: { ...st.rems, [p.ev.id]: r.reminder } });
  return r.reminder;
}
export async function clearReminder(id: string) {
  const token = need("Sign up to get reminders");
  await cfg.api("/api/dine/reminders/" + encodeURIComponent(id), { method: "DELETE", token });
  const rems = { ...st.rems }; delete rems[id]; set({ rems });
}
export async function markInboxSeen() {
  if (!cfg.token || !st.unseen) return;
  try { await cfg.api("/api/dine/reminders/seen", { method: "POST", token: cfg.token, body: "{}" }); set({ unseen: 0, rems: Object.fromEntries(Object.entries(st.rems).map(([k, v]) => [k, v.status === "sent" ? { ...v, seen: true } : v])) }); } catch {}
}
export const bumpPushDevices = () => set({ pushDevices: Math.max(1, st.pushDevices) });

export function usePlans() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  const s = st;
  return { plans: s.plans, rems: s.rems, going: s.going, unseen: s.unseen, pushDevices: s.pushDevices, loaded: s.loaded, signedIn: Boolean(cfg.token), savePlan, leavePlan, setReminder, clearReminder };
}
export function useGoing(ids: string[]) {
  const key = ids.join(",");
  useEffect(() => { if (key) refreshGoing(key.split(",")); }, [key]);
  return usePlans().going;
}
