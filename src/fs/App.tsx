"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ types */
type School = { id: string; name: string; short: string; region: string; town: string; color: string; ivy: boolean; city: boolean; count: number; pool: string[] };
type Ev = {
  id: string; title: string; school: string; sub?: string; start: string; end: string | null; allDay: boolean;
  location: string | null; category: string | null; snippet: string; url: string | null; reg?: string; img: string | null; own: boolean; tags?: string[];
};
type Feed = { generatedAt: string; schools: School[]; harvardSchools: Record<string, number>; events: Ev[] };
type User = { id: string; email: string; name: string; school: string; username: string | null; avatarUrl: string | null; isAdmin: boolean; createdAt?: string };
type Person = { id?: string; userId?: string; name: string; school: string; username?: string | null; avatarUrl?: string | null };
type Msg = Person & { id: string; userId: string; body: string; createdAt: string };
type Social = { goingCount: number; attendees: Person[]; messages: Msg[]; isGoing: boolean };
type Line = {
  id: string; userId: string; world: string; eventId: string | null; body: string; imageUrl: string | null; createdAt: string; parentId: string | null; rootId: string | null;
  forkFromId: string | null; isAddon: boolean; expiresAt: string | null; name: string; username: string | null; school: string; avatarUrl: string | null;
  likes: number; seals: number; addons: number; forks: number; liked: boolean; saved: boolean; forkHandle: string | null; forkName: string | null;
};
type Tab = "home" | "line" | "search" | "my" | "account";
type Overlay = null | "schools" | "signin" | "admin" | "profile";
type DropCtx = { event?: Ev | null; parent?: Line | null; addon?: boolean; fork?: Line | null; world?: string };

const API = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/+$/, "");
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const SITE = "https://fiveshare.pages.dev";
const TZ = "America/New_York";
const TOKEN_KEY = "fs_token", SAVED_KEY = "fs_saved", FOLLOW_KEY = "fs_follows", MYSCHOOL_KEY = "fs_myschool";

/* ---------------------------------------------------------------- helpers */
const img = (key: string | null, size: "p" | "h" = "p") => (key ? BASE + "/media/fs/" + size + "/" + key + ".jpg" : "");
const decode = (s: string | null | undefined) =>
  (s || "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const fmtTime = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(d).replace(":00", "");
const fmtDay = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(d);
function badge(e: Ev): string {
  const s = new Date(e.start);
  const k = dayKey(s);
  const day = k === dayKey(new Date()) ? "Today" : k === dayKey(new Date(Date.now() + 864e5)) ? "Tomorrow" : fmtDay(s);
  if (e.allDay) return day;
  if (Date.parse(e.start) < Date.now() && e.end && Date.parse(e.end) > Date.now()) return "Happening now";
  return day + " · " + fmtTime(s);
}
function longWhen(e: Ev): string {
  const s = new Date(e.start);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(s);
  if (e.allDay) {
    if (e.end && dayKey(new Date(e.end)) !== dayKey(s)) return date + " – " + new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "long", day: "numeric" }).format(new Date(e.end)) + " · All day";
    return date + " · All day";
  }
  const end = e.end ? new Date(e.end) : null;
  const sameDay = end && dayKey(end) === dayKey(s);
  return date + " · " + fmtTime(s) + (end ? " – " + (sameDay ? "" : fmtDay(end) + " ") + fmtTime(end) : "") + " ET";
}
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "now" : m < 60 ? m + "m" : m < 1440 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d";
};
const text = (e: Ev) => (decode(e.category) + " " + e.title).toLowerCase();
const isBasketball = (e: Ev) => Boolean(e.tags?.includes("Basketball")) || /basketball/i.test(e.title);
const PARTY = /\bpart(y|ies)\b|mixer|\bsocial\b|nightlife|reception|dance night|\bdj\b|club night|\bgala\b|\bball\b|karaoke|happy hour|soir[eé]e|celebration|festival|block party|study break|game night|trivia|open mic|after ?party|holiday (party|celebration)|tree lighting/;
const WORKSHOP = /workshop|hackathon|maker|bootcamp|\blab\b|hands-on|masterclass|master class|clinic|training|tutorial|crash course|build night|studio session|info session|career/;
const isParty = (e: Ev) => PARTY.test(text(e)) && !/political party|third party/i.test(e.title);
const isWorkshop = (e: Ev) => WORKSHOP.test(text(e));
function genre(e: Ev): string {
  const c = text(e);
  if (isBasketball(e) || /athlet|hockey|soccer|swim|track|volleyball|wrestling|fencing|squash|lacrosse|\bvs\.? |\bvs\b/.test(c)) return "Sports";
  if (isParty(e)) return "Parties & Socials";
  if (isWorkshop(e)) return "Workshops & Hackathons";
  if (/concert|music|perform|theat|dance|recital|choir|orchestra|symphony|film|screening|comedy|a cappella|jazz|opera/.test(c)) return "Shows & Music";
  if (/exhibit|gallery|museum|art\b|arts/.test(c)) return "Art & Exhibits";
  if (/lecture|seminar|talk|colloquium|conference|panel|symposium|webinar|reading/.test(c)) return "Talks & Ideas";
  if (/community|cultural|food|market|volunteer|fitness|yoga|walk|tour|park/.test(c)) return "Community & Outdoors";
  return "More Events";
}
const DULL = /deadline|exams?\b|examination|no classes|classes end|reading period|closed|closure|holiday break|registration|application|grades due|last day|add\/drop|office hours|cancel/i;
function score(e: Ev): number {
  let s = 0;
  if (e.own) s += 4;
  if (e.snippet.length > 80) s += 1.5;
  if (!e.allDay) s += 1.5;
  if (e.location) s += 0.5;
  const g = genre(e);
  if (g === "Sports" || g === "Shows & Music" || g === "Parties & Socials") s += 2;
  if (g === "Art & Exhibits" || g === "Workshops & Hackathons") s += 1;
  if (DULL.test(e.title) || DULL.test(e.category || "")) s -= 8;
  const hours = (Date.parse(e.start) - Date.now()) / 36e5;
  if (hours > -3 && hours < 48) s += 2.5;
  else if (hours < 24 * 7) s += 1.2;
  else if (hours > 24 * 21) s -= 1;
  if (e.allDay && e.end && Date.parse(e.end) - Date.parse(e.start) > 3 * 864e5) s -= 2;
  return s;
}
function diverse(list: Ev[], n: number, perSchool = 2): Ev[] {
  const out: Ev[] = [];
  const seen = new Map<string, number>();
  const titles = new Set<string>();
  for (const e of list) {
    const t = e.title.toLowerCase().slice(0, 40);
    if (titles.has(t)) continue;
    const c = seen.get(e.school) ?? 0;
    if (c >= perSchool) continue;
    seen.set(e.school, c + 1); titles.add(t); out.push(e);
    if (out.length >= n) break;
  }
  if (out.length < n) for (const e of list) { if (out.length >= n) break; const t = e.title.toLowerCase().slice(0, 40); if (!out.includes(e) && !titles.has(t)) { out.push(e); titles.add(t); } }
  return out;
}
/** When an event is over. All-day events without an end run to the end of their local day. */
const endMs = (e: Ev) => {
  if (e.end) { const t = Date.parse(e.end); if (e.allDay && t === Date.parse(e.start)) { const d = new Date(t); d.setHours(23, 59, 59, 999); return d.getTime(); } return t; }
  if (e.allDay) { const d = new Date(Date.parse(e.start)); d.setHours(23, 59, 59, 999); return d.getTime(); }
  return Date.parse(e.start); // timed event with no end: over once it starts
};
const byScore = (l: Ev[]) => [...l].sort((a, b) => score(b) - score(a));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const hashN = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const venue = (e: Ev, s?: School) => [decode(e.location).split(" · ")[0], s?.city ? s.town : (s?.name ?? "") + ", " + (s?.town ?? "")].filter(Boolean).join(", ");

let colorMap: Record<string, string> = { other: "#555" };
const hue = (id: string) => colorMap[id] || "#FE9301";

async function api<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = "Bearer " + init.token;
  const res = await fetch(API + path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Request failed (" + res.status + ")");
  return data as T;
}
let telToken: string | null = null;
function tel(eventType: string, data: Record<string, string | undefined> = {}) {
  if (!API) return;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (telToken) headers.Authorization = "Bearer " + telToken;
  fetch(API + "/api/telemetry", { method: "POST", headers, body: JSON.stringify({ eventType, ...data }), keepalive: true }).catch(() => {});
}
/** Resize a picked photo to a small JPEG data URL under maxBytes. */
async function shrink(file: File, maxSide: number, maxBytes: number): Promise<string> {
  const url = URL.createObjectURL(file);
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  let side = maxSide;
  for (let attempt = 0; attempt < 6; attempt++) {
    const k = Math.min(1, side / Math.max(im.width, im.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
    cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
    for (const q of [0.82, 0.7, 0.58, 0.46]) { const d = cv.toDataURL("image/jpeg", q); if (d.length * 0.75 <= maxBytes) { URL.revokeObjectURL(url); return d; } }
    side = Math.round(side * 0.75);
  }
  URL.revokeObjectURL(url);
  throw new Error("That photo is too large");
}

/* ------------------------------------------------------------------ icons */
const I = {
  search: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.8" /></svg>,
  home: <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M12 3 2.5 10.6V21h7v-6h5v6h7V10.6z" /></svg>,
  my: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" strokeLinecap="round" /></svg>,
  user: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8.5" r="4" /><path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6" strokeLinecap="round" /></svg>,
  close: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  plus: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  check: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>,
  info: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" strokeLinecap="round" /></svg>,
  bookmark: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3.5h12v17l-6-4.2-6 4.2z" strokeLinejoin="round" /></svg>,
  bookmarkOn: <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 3.5h12v17l-6-4.2-6 4.2z" /></svg>,
  share: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" /><path d="M5 12v7.5h14V12" /></svg>,
  ext: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>,
  pin: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 1 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>,
  clock: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" strokeLinecap="round" /></svg>,
  tag: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z" strokeLinejoin="round" /><circle cx="8" cy="8.5" r="1.4" /></svg>,
  send: <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z" /></svg>,
  chev: <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>,
  heart: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"><path d="M12 20.3s-7.8-4.6-7.8-10.4A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.8 2.6c0 5.8-7.8 10.4-7.8 10.4z" /></svg>,
  heartOn: <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 20.3s-7.8-4.6-7.8-10.4A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.8 2.6c0 5.8-7.8 10.4-7.8 10.4z" /></svg>,
  drop: <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M12 3.2s6.4 7.1 6.4 11.2A6.4 6.4 0 0 1 12 20.8a6.4 6.4 0 0 1-6.4-6.4C5.6 10.3 12 3.2 12 3.2Z" /></svg>,
  line: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3.5s5 5.5 5 8.7a5 5 0 0 1-10 0c0-3.2 5-8.7 5-8.7z" /><path d="M4 21h16" /></svg>,
  seal: <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4.5 5.5h15v10h-8l-4.5 3.8V15.5H4.5z" /></svg>,
  fork: <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="6" cy="5" r="2" /><circle cx="18" cy="5" r="2" /><circle cx="12" cy="19" r="2" /><path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5" /></svg>,
  addon: <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 4v16M4 12h16" /><circle cx="12" cy="12" r="9.5" strokeOpacity=".35" /></svg>,
  map: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z" /><path d="M9 4v14M15 6v14" /></svg>,
  car: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M4 16v-4l2-5h12l2 5v4zM4 16v2.5M20 16v2.5" /><circle cx="7.5" cy="13.5" r=".6" fill="currentColor" /><circle cx="16.5" cy="13.5" r=".6" fill="currentColor" /></svg>,
  money: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="6" width="18" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.6" /></svg>,
  board: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3.5" y="3.5" width="7" height="10" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="6" rx="1.5" /><rect x="3.5" y="16.5" width="7" height="4" rx="1.5" /><rect x="13.5" y="12.5" width="7" height="8" rx="1.5" /></svg>,
  rows: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="6" rx="1.5" /><rect x="3" y="14" width="18" height="6" rx="1.5" /></svg>,
  shield: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z" /></svg>,
  chat: <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M4 5h16v11H9l-5 4z" /></svg>,
  download: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>,
  photo: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><circle cx="9" cy="10" r="1.7" /><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" /></svg>,
};

/* ---------------------------------------------------------------- filters */
const FILTERS: [string, string][] = [["all", "All"], ["following", "Following"], ["basketball", "Basketball"], ["parties", "Parties"], ["workshops", "Workshops"], ["nyc", "New York"], ["boston", "Boston"],
  ["valley", "Five Colleges"], ["ivy", "Ivy League"], ["midatl", "NYC & Mid-Atlantic"], ["newengland", "New England"], ["southeast", "Southeast"]];
const FILTER_NAMES: Record<string, string> = Object.fromEntries(FILTERS);
const REGION_GROUPS: [string, string][] = [["pioneer-valley", "Five Colleges · Pioneer Valley"], ["boston", "Boston"], ["new-england", "New England"], ["nyc", "New York City"], ["mid-atlantic", "Mid-Atlantic & DC"], ["southeast", "Southeast"], ["city", "City Events"]];
const HARVARD_ORDER = ["Harvard College", "HBS", "HLS", "HKS", "HMS", "SEAS", "GSD", "HSPH", "HGSE", "HDS", "Radcliffe", "Arts & Museums", "Harvard University"];
const HARVARD_NAMES: Record<string, string> = { "Harvard College": "Harvard College", HBS: "Harvard Business School", HLS: "Harvard Law School", HKS: "Harvard Kennedy School", HMS: "Harvard Medical School",
  SEAS: "Harvard SEAS", GSD: "Graduate School of Design", HSPH: "Harvard Chan School of Public Health", HGSE: "Harvard Graduate School of Education", HDS: "Harvard Divinity School",
  Radcliffe: "Harvard Radcliffe Institute", "Arts & Museums": "Harvard Arts & Museums", "Harvard University": "Harvard University-wide" };
type Follows = Set<string>;
function matches(f: string, e: Ev, sm: Map<string, School>, follows: Follows): boolean {
  const s = sm.get(e.school);
  switch (f) {
    case "all": return true;
    case "following": return follows.has("school:" + e.school) || (follows.has("basketball") && isBasketball(e)) || (follows.has("sports") && genre(e) === "Sports");
    case "basketball": return isBasketball(e);
    case "parties": return isParty(e);
    case "workshops": return isWorkshop(e);
    case "nyc": return e.school === "nyc-city" || s?.region === "nyc";
    case "boston": return e.school === "boston-city" || s?.region === "boston";
    case "valley": return s?.region === "pioneer-valley";
    case "ivy": return Boolean(s?.ivy);
    case "midatl": return s?.region === "nyc" || s?.region === "mid-atlantic";
    case "newengland": return s?.region === "new-england";
    case "southeast": return s?.region === "southeast";
    default: return e.school === f;
  }
}
const ROOMS = (my: string | null, sm: Map<string, School>): { id: string; name: string; sub: string }[] => [
  ...(my && sm.get(my) ? [{ id: "room:campus:" + my, name: "#" + sm.get(my)!.short, sub: "Your campus" }] : []),
  { id: "room:city:nyc", name: "#New York", sub: "City" }, { id: "room:city:boston", name: "#Boston", sub: "City" },
  { id: "room:topic:parties", name: "#Parties", sub: "Topic" }, { id: "room:topic:workshops", name: "#Workshops", sub: "Topic" }, { id: "room:topic:basketball", name: "#Basketball", sub: "Topic" },
];
const WORLD_LABEL = (w: string, sm: Map<string, School>) => (({ nyc: "New York", boston: "Boston", parties: "Parties", workshops: "Workshops", basketball: "Basketball", all: "All Worlds" } as Record<string, string>)[w] || sm.get(w)?.short || w);

/* -------------------------------------------------------------- the app */
export default function App() {
  const [rawFeed, setFeed] = useState<Feed | null>(null);
  // Live clock: ended events disappear, started events leave Trending, without a reload.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(t); }, []);
  const feed = useMemo<Feed | null>(() => {
    if (!rawFeed) return null;
    const events = rawFeed.events.filter((e) => endMs(e) > now);
    const n = new Map<string, number>();
    for (const e of events) n.set(e.school, (n.get(e.school) ?? 0) + 1);
    const hs: Record<string, number> = {};
    for (const e of events) if (e.school === "harvard" && e.sub) hs[e.sub] = (hs[e.sub] ?? 0) + 1;
    return { ...rawFeed, events, harvardSchools: hs, schools: rawFeed.schools.map((s) => ({ ...s, count: n.get(s.id) ?? 0 })).filter((s) => s.count > 0) };
  }, [rawFeed, now]);
  const [err, setErr] = useState("");
  const [filter, setFilterRaw] = useState<string>("all");
  const [board, setBoard] = useState(false);
  const [hsub, setHsub] = useState("all");
  const [tab, setTab] = useState<Tab>("home");
  const [open, setOpen] = useState<Ev | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [drop, setDrop] = useState<DropCtx | null>(null);
  const [chainRoot, setChainRoot] = useState<Line | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [going, setGoing] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [follows, setFollows] = useState<Follows>(new Set());
  const [mySchoolLocal, setMySchoolLocal] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const [lineTick, setLineTick] = useState(0);
  const afterSignIn = useRef<null | (() => void)>(null);
  telToken = token;

  useEffect(() => {
    fetch(BASE + "/data/v1/feed.json").then((r) => r.json()).then((f: Feed) => { colorMap = { other: "#555", ...Object.fromEntries(f.schools.map((s) => [s.id, s.color])) }; setFeed(f); }).catch(() => setErr("Couldn't load events. Pull to refresh."));
    try { setSaved(new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"))); } catch {}
    try { setFollows(new Set(JSON.parse(localStorage.getItem(FOLLOW_KEY) || "[]"))); } catch {}
    setMySchoolLocal(localStorage.getItem(MYSCHOOL_KEY));
    const t = localStorage.getItem(TOKEN_KEY);
    if (t && API) {
      setToken(t);
      api<{ user: User; going: string[] }>("/api/auth/me", { token: t }).then((d) => { setUser(d.user); setGoing(new Set(d.going)); }).catch(() => { localStorage.removeItem(TOKEN_KEY); setToken(null); });
    }
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!feed) return;
    const q = new URLSearchParams(window.location.search);
    const s = q.get("school"); if (s && feed.schools.some((x) => x.id === s)) setFilterRaw(s);
    const f = q.get("filter"); if (f && FILTER_NAMES[f]) setFilterRaw(f);
    const e = q.get("event") || q.get("e"); if (e) { const hit = feed.events.find((x) => x.id === e); if (hit) setOpen(hit); }
    if (q.get("signin")) setOverlay("signin");
    const t = q.get("tab"); if (t === "line" || t === "search" || t === "my" || t === "account") setTab(t);
    if (q.get("board")) setBoard(true);
  }, [feed]);

  useEffect(() => { document.body.style.overflow = open || overlay || drop || chainRoot ? "hidden" : ""; }, [open, overlay, drop, chainRoot]);

  const flash = useCallback((m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); }, []);
  const schoolMap = useMemo(() => new Map((feed?.schools ?? []).map((s) => [s.id, s])), [feed]);
  const mySchool = user?.school && user.school !== "other" ? user.school : mySchoolLocal;
  const setFilter = useCallback((f: string) => { setFilterRaw(f); setHsub("all"); window.scrollTo({ top: 0, behavior: "smooth" }); if (f !== "all") tel("filter", { filter: f }); }, []);

  const toggleFollow = useCallback((key: string, label?: string) => {
    setFollows((cur) => {
      const n = new Set(cur);
      const on = !n.has(key);
      if (on) n.add(key); else n.delete(key);
      localStorage.setItem(FOLLOW_KEY, JSON.stringify([...n]));
      flash(on ? "Following " + (label || key) : "Unfollowed " + (label || key));
      tel("follow", { value: (on ? "+" : "-") + key });
      return n;
    });
  }, [flash]);

  const signedIn = useCallback((t: string, u: User, g: string[] = []) => {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t); setUser(u); setGoing(new Set(g)); setOverlay(null);
    if (u.school && u.school !== "other") {
      localStorage.setItem(MYSCHOOL_KEY, u.school); setMySchoolLocal(u.school);
      setFollows((cur) => { if (cur.has("school:" + u.school)) return cur; const n = new Set(cur); n.add("school:" + u.school); localStorage.setItem(FOLLOW_KEY, JSON.stringify([...n])); return n; });
    }
    flash("Welcome, " + u.name.split(" ")[0] + "!");
    const next = afterSignIn.current; afterSignIn.current = null;
    if (next) window.setTimeout(next, 50);
  }, [flash]);
  const signOut = useCallback(async () => {
    if (token) await api("/api/auth/logout", { method: "POST", token }).catch(() => {});
    localStorage.removeItem(TOKEN_KEY); setToken(null); setUser(null); setGoing(new Set()); flash("Signed out");
  }, [token, flash]);
  const requireSignIn = useCallback((then?: () => void) => { afterSignIn.current = then ?? null; setOverlay("signin"); }, []);

  const toggleGoing = useCallback(async (e: Ev): Promise<Social | null> => {
    if (!token) { requireSignIn(() => toggleGoingRef.current?.(e)); return null; }
    const want = !going.has(e.id);
    setGoing((g) => { const n = new Set(g); if (want) n.add(e.id); else n.delete(e.id); return n; });
    try {
      const s = await api<Social>("/api/events/" + e.id + "/rsvp", { method: "POST", token, body: JSON.stringify({ going: want, title: e.title }) });
      flash(want ? "You're going! 🎉" : "Removed from My Events");
      return s;
    } catch (x) {
      setGoing((g) => { const n = new Set(g); if (want) n.delete(e.id); else n.add(e.id); return n; });
      flash((x as Error).message); return null;
    }
  }, [token, going, flash, requireSignIn]);
  const toggleGoingRef = useRef(toggleGoing);
  toggleGoingRef.current = toggleGoing;

  const toggleSave = useCallback((e: Ev) => {
    setSaved((s) => {
      const n = new Set(s);
      if (n.has(e.id)) n.delete(e.id); else n.add(e.id);
      localStorage.setItem(SAVED_KEY, JSON.stringify([...n]));
      flash(n.has(e.id) ? "Saved to My Events" : "Removed from saved");
      return n;
    });
  }, [flash]);

  const share = useCallback(async (e: Ev) => {
    const url = SITE + BASE + "/?event=" + encodeURIComponent(e.id);
    tel("share", { targetId: e.id, title: e.title });
    try {
      if (navigator.share) await navigator.share({ title: e.title, text: e.title + " — " + badge(e) + " on Fiveshare", url });
      else { await navigator.clipboard.writeText(url); flash("Link copied"); }
    } catch {}
  }, [flash]);
  const openEvent = useCallback((e: Ev) => { setOpen(e); tel("event_view", { targetId: e.id, title: e.title, school: e.school }); }, []);
  const startDrop = useCallback((ctx: DropCtx) => { if (!token) { requireSignIn(() => setDrop(ctx)); return; } setDrop(ctx); }, [token, requireSignIn]);

  if (!feed) {
    return (<div className="app"><TopBar scrolled={false} user={null} onSearch={() => {}} onAccount={() => {}} /><div className="boot">{err || <div className="spinner" />}</div></div>);
  }
  const ctx: Ctx = { feed, now, schoolMap, open: openEvent, going, saved, follows, toggleFollow, toggleSave };

  return (
    <div className="app">
      <TopBar scrolled={scrolled || tab !== "home"} user={user} onSearch={() => { setTab("search"); window.scrollTo(0, 0); }} onAccount={() => (user ? setTab("account") : setOverlay("signin"))} />
      {tab === "home" && <Home ctx={ctx} filter={filter} setFilter={setFilter} board={board} setBoard={setBoard} hsub={hsub} setHsub={setHsub} user={user} mySchool={mySchool} openSchools={() => setOverlay("schools")} toggleGoing={toggleGoing} />}
      {tab === "line" && <LineTab ctx={ctx} token={token} user={user} mySchool={mySchool} tick={lineTick} onSignIn={() => requireSignIn()} onDrop={startDrop} onChain={setChainRoot} flash={flash} />}
      {tab === "search" && <SearchView ctx={ctx} />}
      {tab === "my" && <MyEvents ctx={ctx} user={user} onSignIn={() => setOverlay("signin")} />}
      {tab === "account" && <Account ctx={ctx} user={user} goingCount={going.size} savedCount={saved.size} mySchool={mySchool} onSignIn={() => setOverlay("signin")} onSignOut={signOut} onEdit={() => setOverlay("profile")} onAdmin={() => setOverlay("admin")}
        onPickSchool={(s) => { localStorage.setItem(MYSCHOOL_KEY, s); setMySchoolLocal(s); flash("Home now trends " + (schoolMap.get(s)?.short ?? s)); }} />}

      {tab === "line" && <button className="drop-fab" onClick={() => startDrop({})} aria-label="Drop a Line">{I.drop}<span>Drop</span></button>}
      <nav className="tabs" aria-label="Main">
        {([["home", "Home", I.home], ["line", "Line", I.line], ["search", "Search", I.search], ["my", "My Events", I.my], ["account", "Account", I.user]] as const).map(([id, label, icon]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => { setTab(id); window.scrollTo(0, 0); }} aria-current={tab === id ? "page" : undefined}>
            {id === "account" && user ? <Avatar p={user} cls="tab-av" /> : icon}
            <span>{label}</span>
            {id === "my" && going.size + saved.size > 0 && <i className="dot" />}
          </button>
        ))}
      </nav>

      {open && (
        <Detail key={open.id} ev={open} school={schoolMap.get(open.school)} schools={schoolMap} token={token} user={user} isGoing={going.has(open.id)} isSaved={saved.has(open.id)}
          onClose={() => setOpen(null)} onGoing={toggleGoing} onSave={toggleSave} onShare={share} onSignIn={requireSignIn} onDrop={(e) => { setOpen(null); startDrop({ event: e, world: e.school }); tel("drop_to_line", { targetId: e.id }); }} />
      )}
      {overlay === "schools" && <SchoolPicker feed={feed} filter={filter} follows={follows} onFollow={toggleFollow} onPick={(f) => { setFilter(f); setTab("home"); setOverlay(null); }} onClose={() => setOverlay(null)} />}
      {overlay === "signin" && <SignIn schools={feed.schools} onClose={() => { afterSignIn.current = null; setOverlay(null); }} onDone={signedIn} />}
      {overlay === "profile" && user && token && <ProfileEdit user={user} token={token} schools={feed.schools} onClose={() => setOverlay(null)} onSaved={(u) => { setUser(u); setOverlay(null); flash("Profile updated"); }} />}
      {overlay === "admin" && user?.isAdmin && token && <AdminDash token={token} schools={schoolMap} events={feed.events} onClose={() => setOverlay(null)} />}
      {drop && token && user && <DropSheet ctx={drop} token={token} user={user} feed={feed} schoolMap={schoolMap} onClose={() => setDrop(null)} onDone={() => { setDrop(null); setLineTick((t) => t + 1); setTab("line"); flash("Dropped on the Line 💧"); }} />}
      {chainRoot && <ChainView root={chainRoot} token={token} user={user} feed={feed} schoolMap={schoolMap} onClose={() => setChainRoot(null)} onDrop={startDrop} onOpenEvent={openEvent} tick={lineTick} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

type Ctx = { feed: Feed; now: number; schoolMap: Map<string, School>; open: (e: Ev) => void; going: Set<string>; saved: Set<string>; follows: Follows; toggleFollow: (k: string, label?: string) => void; toggleSave: (e: Ev) => void };

function Avatar({ p, cls = "face" }: { p: Person | User; cls?: string }) {
  return p.avatarUrl ? <img className={cls + " has-img"} src={p.avatarUrl} alt="" /> : <span className={cls} style={{ background: hue(p.school) }}>{initials(p.name)}</span>;
}
function FollowBtn({ on, onClick, small }: { on: boolean; onClick: () => void; small?: boolean }) {
  return <button className={"follow" + (on ? " on" : "") + (small ? " sm" : "")} onClick={(e) => { e.stopPropagation(); onClick(); }}>{on ? <>{I.check} Following</> : <>{I.plus} Follow</>}</button>;
}

/* ---------------------------------------------------------------- top bar */
function TopBar({ scrolled, user, onSearch, onAccount }: { scrolled: boolean; user: User | null; onSearch: () => void; onAccount: () => void }) {
  return (
    <header className={"top" + (scrolled ? " solid" : "")}>
      <a href={BASE + "/"} className="brand" aria-label="Fiveshare home"><img src={BASE + "/logo.svg"} alt="fiveshare" /></a>
      <div className="top-actions">
        <button className="icon-btn" onClick={onSearch} aria-label="Search">{I.search}</button>
        {user ? <button className="avatar-pill" onClick={onAccount} aria-label="Account"><Avatar p={user} cls="av" /></button> : <button className="signin-pill" onClick={onAccount}>Sign in</button>}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------- home */
function Home({ ctx, filter, setFilter, board, setBoard, hsub, setHsub, user, mySchool, openSchools, toggleGoing }: {
  ctx: Ctx; filter: string; setFilter: (f: string) => void; board: boolean; setBoard: (b: boolean) => void; hsub: string; setHsub: (s: string) => void; user: User | null; mySchool: string | null;
  openSchools: () => void; toggleGoing: (e: Ev) => Promise<Social | null>;
}) {
  const { feed, schoolMap, follows, now } = ctx;
  const single = schoolMap.get(filter) ?? null;
  // Trending only shows events that have not started (and so have not ended) yet.
  const fresh = (e: Ev) => Date.parse(e.start) > now && endMs(e) > now;
  const pool = useMemo(() => (filter === "all" ? feed.events : feed.events.filter((e) => matches(filter, e, schoolMap, follows))), [feed, filter, schoolMap, follows]);
  const ranked = useMemo(() => byScore(pool), [pool]);
  const netflix = filter === "all" && !board;
  const showHarvardBar = filter === "harvard" || (filter === "all" && mySchool === "harvard");
  const subs = HARVARD_ORDER.filter((k) => (feed.harvardSchools[k] ?? 0) > 0);
  const harvardEvents = useMemo(() => feed.events.filter((e) => e.school === "harvard"), [feed]);
  const subRows = subs.map((k) => [k, byScore(harvardEvents.filter((e) => e.sub === k))] as const).filter(([, l]) => l.length >= 1);

  const strip = [...feed.schools].sort((a, b) => Number(follows.has("school:" + b.id)) - Number(follows.has("school:" + a.id)) || b.count - a.count);
  const pills = (
    <>
      <div className="pills" role="tablist" aria-label="Filter">
        {filter !== "all" && <button className="pill x" onClick={() => setFilter("all")} aria-label="Clear filter">{I.close}</button>}
        {FILTERS.map(([id, label]) => (
          <button key={id} className={"pill" + (filter === id ? " on" : "") + (id === "basketball" ? " hoop" : "")} onClick={() => setFilter(id)}>{id === "following" && follows.size > 0 ? label + " · " + follows.size : label}</button>
        ))}
        <button className={"pill" + (single ? " on" : "")} onClick={openSchools}>{single ? single.short : "Schools"} {I.chev}</button>
      </div>
      <div className="viewbar">
        <div className="school-strip" aria-label="Schools">
          {strip.map((s) => (
            <button key={s.id} className={"spill" + (filter === s.id ? " on" : "")} onClick={() => setFilter(filter === s.id ? "all" : s.id)}>
              <i style={{ background: s.color }} />{s.short}<b>{s.count}</b>{follows.has("school:" + s.id) && <em>★</em>}
            </button>
          ))}
        </div>
        <button className={"viewtoggle" + (board ? " on" : "")} onClick={() => { setBoard(!board); tel("board_view", { value: board ? "rows" : "board" }); }} aria-label={board ? "Row view" : "Board view"}>{board ? I.rows : I.board}<span>{board ? "Rows" : "Board"}</span></button>
      </div>
      {showHarvardBar && subs.length > 0 && (
        <div className="hbar" aria-label="Harvard Schools">
          <span className="hbar-label">Harvard Schools</span>
          <div className="pills sub">
            <button className={"pill" + (filter === "harvard" && hsub === "all" ? " on" : "")} onClick={() => { if (filter !== "harvard") setFilter("harvard"); setHsub("all"); }}>All Harvard <b>{harvardEvents.length}</b></button>
            {subs.map((k) => <button key={k} className={"pill" + (hsub === k ? " on" : "")} onClick={() => { if (filter !== "harvard") setFilter("harvard"); window.setTimeout(() => setHsub(k), 0); tel("filter", { filter: "harvard:" + k }); }}>{k} <b>{feed.harvardSchools[k]}</b></button>)}
          </div>
        </div>
      )}
    </>
  );

  if (!netflix) {
    const title = single ? single.name : FILTER_NAMES[filter] || "Board";
    const list = filter === "harvard" && hsub !== "all" ? ranked.filter((e) => e.sub === hsub) : ranked;
    const followKey = single ? "school:" + single.id : filter === "basketball" ? "basketball" : null;
    const sorted = filter === "basketball" ? [...list].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)) : list;
    return (
      <main className="home">
        {pills}
        <section className="board-head">
          <div><h1>{filter === "harvard" && hsub !== "all" ? HARVARD_NAMES[hsub] || hsub : title}</h1><p>{list.length} upcoming {filter === "basketball" ? "games" : "events"}{single ? " · " + single.town : ""}</p></div>
          {followKey && <FollowBtn on={follows.has(followKey)} onClick={() => ctx.toggleFollow(followKey, single?.short || "College Basketball")} />}
        </section>
        {filter === "following" && follows.size === 0 && <div className="cta"><p>Follow schools, College Basketball, or College Sports and they all land here in one tap.</p><button className="btn-primary" onClick={openSchools}>Pick schools to follow</button></div>}
        {filter === "harvard" && hsub === "all" && subRows.map(([k, l]) => <Row key={k} title={HARVARD_NAMES[k] || k} sub={l.length + " events"} events={diverse(l, 20, 99)} ctx={ctx} onMore={() => setHsub(k)} />)}
        {single && filter !== "harvard" && ranked.length > 6 && <Row title={"Trending at " + single.short} events={diverse(ranked.filter(fresh), 12, 99)} ctx={ctx} />}
        <Masonry events={sorted} ctx={ctx} />
      </main>
    );
  }

  const hero = ranked.find((e) => fresh(e) && e.own && !DULL.test(e.title) && !isBasketball(e)) ?? ranked.find(fresh) ?? ranked[0];
  const weekEnd = now + 7 * 864e5;
  const trending = diverse(ranked.filter((e) => fresh(e) && Date.parse(e.start) < weekEnd && e !== hero), 16, 2);
  const top10 = diverse(ranked.filter((e) => fresh(e) && e !== hero && !DULL.test(e.title)), 10, 1);
  const followed = follows.size ? diverse(byScore(feed.events.filter((e) => matches("following", e, schoolMap, follows))), 20, 4) : [];
  const mine = mySchool ? schoolMap.get(mySchool) : null;
  const mineList = mine ? diverse(byScore(feed.events.filter((e) => fresh(e) && e.school === mine.id)), 18, 99) : [];
  const hoops = [...feed.events.filter(isBasketball)].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 24);
  const ny = diverse(byScore(feed.events.filter((e) => fresh(e) && matches("nyc", e, schoolMap, follows))), 18, 6);
  const bos = diverse(byScore(feed.events.filter((e) => fresh(e) && matches("boston", e, schoolMap, follows))), 18, 6);
  const parties = diverse(byScore(feed.events.filter(isParty)), 20, 3);
  const workshops = diverse(byScore(feed.events.filter(isWorkshop)), 20, 3);
  const genreRows = (() => {
    const m = new Map<string, Ev[]>();
    for (const e of feed.events) { const g = genre(e); if (g === "Sports" || g === "Parties & Socials" || g === "Workshops & Hackathons" || g === "More Events") continue; if (!m.has(g)) m.set(g, []); m.get(g)!.push(e); }
    return [...m.entries()].filter(([, l]) => l.length >= 3).sort((a, b) => b[1].length - a[1].length);
  })();
  const schoolRows = strip.filter((s) => !s.city);

  return (
    <main className="home">
      {pills}
      {hero ? <Hero ev={hero} school={schoolMap.get(hero.school)} isGoing={ctx.going.has(hero.id)} onOpen={() => ctx.open(hero)} onGoing={() => toggleGoing(hero)} /> : <p className="empty">No upcoming events here yet.</p>}
      {followed.length > 0 && <Row title="From Schools & Sports You Follow" events={followed} ctx={ctx} onMore={() => setFilter("following")} sub="See all" />}
      {mine && mineList.length > 0 && <Row title={"Trending on " + mine.name} events={mineList} ctx={ctx} onMore={() => setFilter(mine.id)} sub={mine.count + " events"} hot />}
      {mySchool === "harvard" && subRows.slice(0, 6).map(([k, l]) => <Row key={k} title={HARVARD_NAMES[k] || k} sub={l.length + " events"} events={diverse(l, 16, 99)} ctx={ctx} onMore={() => { setFilter("harvard"); window.setTimeout(() => setHsub(k), 0); }} />)}
      {hoops.length > 0 && <Row title="College Basketball" sub={feed.events.filter(isBasketball).length + " games"} events={hoops} ctx={ctx} onMore={() => setFilter("basketball")}
        action={<FollowBtn small on={follows.has("basketball")} onClick={() => ctx.toggleFollow("basketball", "College Basketball")} />} />}
      {ny.length > 0 && <Row title="Trending in New York" events={ny} ctx={ctx} onMore={() => setFilter("nyc")} sub="See all" hot />}
      {bos.length > 0 && <Row title="Trending in Boston" events={bos} ctx={ctx} onMore={() => setFilter("boston")} sub="See all" hot />}
      {trending.length > 0 && <Row title="Trending Today & This Week" events={trending} ctx={ctx} />}
      {top10.length >= 3 && <Top10 title="Top 10 on the East Coast" events={top10} ctx={ctx} />}
      {parties.length > 0 && <Row title="Parties & Socials" events={parties} ctx={ctx} onMore={() => setFilter("parties")} sub="Board ›" />}
      {workshops.length > 0 && <Row title="Workshops & Hackathons" events={workshops} ctx={ctx} onMore={() => setFilter("workshops")} sub="Board ›" />}
      {schoolRows.map((s) => {
        const list = diverse(byScore(feed.events.filter((e) => e.school === s.id)), 16, 99).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
        return list.length ? <Row key={s.id} title={s.name} sub={s.count + " ›"} events={list} ctx={ctx} onMore={() => setFilter(s.id)}
          action={<FollowBtn small on={follows.has("school:" + s.id)} onClick={() => ctx.toggleFollow("school:" + s.id, s.short)} />} /> : null;
      })}
      {genreRows.map(([g, l]) => <Row key={g} title={g} events={diverse(byScore(l), 20, 3)} ctx={ctx} />)}
      <footer className="foot">
        <img src={BASE + "/logo.svg"} alt="fiveshare" />
        <p>Verified events from {feed.schools.filter((s) => !s.city).length} East Coast campuses’ official calendars, ESPN college basketball schedules, NYC Parks and The Boston Calendar. Updated {new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(feed.generatedAt))} ET.</p>
      </footer>
    </main>
  );
}

function useAmbient(src: string): string {
  const [c, setC] = useState("rgba(254,147,1,.35)");
  useEffect(() => {
    if (!src) return;
    const im = new Image();
    im.onload = () => {
      try {
        const cv = document.createElement("canvas"); cv.width = 12; cv.height = 16;
        const g = cv.getContext("2d"); if (!g) return;
        g.drawImage(im, 0, 0, 12, 16);
        const d = g.getImageData(0, 0, 12, 16).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { const s = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); const w = 1 + s / 40; r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; n += w; }
        setC("rgba(" + Math.round(r / n) + "," + Math.round(gg / n) + "," + Math.round(b / n) + ",.75)");
      } catch {}
    };
    im.src = src;
  }, [src]);
  return c;
}


function Hero({ ev, school, isGoing, onOpen, onGoing }: { ev: Ev; school?: School; isGoing: boolean; onOpen: () => void; onGoing: () => void }) {
  const src = img(ev.img, "h");
  const glow = useAmbient(src);
  return (
    <section className="hero-wrap" style={{ ["--glow" as string]: glow }}>
      <div className="hero-glow" />
      <article className="hero" onClick={onOpen}>
        {src ? <img src={src} alt="" className="hero-img" /> : <div className="hero-img ph" />}
        <div className="hero-scrim" />
        <div className="hero-body">
          <div className="hero-tags"><span className="stag" style={{ background: hue(ev.school) }}>{school?.short}</span>{ev.sub && ev.sub !== "Harvard College" && <span className="stag sub">{ev.sub}</span>}<span className="dtag">{badge(ev)}</span></div>
          <h1>{ev.title}</h1>
          <p className="hero-genre">{[genre(ev), ev.location ? decode(ev.location).split(",")[0] : school?.town].filter(Boolean).join(" • ")}</p>
          <div className="hero-btns" onClick={(e) => e.stopPropagation()}>
            <button className="btn-primary" onClick={onOpen}>{I.info} Details</button>
            <button className={"btn-dark" + (isGoing ? " on" : "")} onClick={onGoing}>{isGoing ? I.check : I.plus} Going</button>
          </div>
        </div>
      </article>
    </section>
  );
}

function Poster({ ev, school, onOpen, going, rank }: { ev: Ev; school?: School; onOpen: () => void; going?: boolean; rank?: number }) {
  return (
    <button className={"poster" + (rank ? " ranked" : "")} onClick={onOpen} aria-label={ev.title}>
      {rank ? <span className="rank" aria-hidden>{rank}</span> : null}
      <span className="poster-card">
        {ev.img ? <img src={img(ev.img)} alt="" loading="lazy" decoding="async" /> : <span className="ph" />}
        <span className="p-scrim" />
        <span className="p-school" style={{ background: hue(ev.school) }}>{ev.sub && ev.sub !== "Harvard College" && ev.sub !== "Harvard University" ? ev.sub : school?.short}</span>
        {going && <span className="p-going">{I.check}</span>}
        <span className="p-text"><span className="p-date">{badge(ev)}</span><span className="p-title">{ev.title}</span></span>
      </span>
    </button>
  );
}

function Row({ title, sub, events, ctx, onMore, action, hot }: { title: string; sub?: string; events: Ev[]; ctx: Ctx; onMore?: () => void; action?: React.ReactNode; hot?: boolean }) {
  return (
    <section className="row">
      <div className="row-head">
        <h2>{hot && <span className="hot">●</span>}{title}</h2>
        <div className="row-act">{action}{onMore ? <button className="more" onClick={onMore}>{sub ? sub.replace(/ ›$/, "") + " ›" : "See all ›"}</button> : sub ? <span className="more">{sub}</span> : null}</div>
      </div>
      <div className="rail">{events.map((e) => <Poster key={e.id} ev={e} school={ctx.schoolMap.get(e.school)} going={ctx.going.has(e.id)} onOpen={() => ctx.open(e)} />)}</div>
    </section>
  );
}

function Top10({ title, events, ctx }: { title: string; events: Ev[]; ctx: Ctx }) {
  return (
    <section className="row top10">
      <div className="row-head"><h2><span className="t10">TOP<br />10</span>{title}</h2></div>
      <div className="rail">{events.map((e, i) => <Poster key={e.id} ev={e} rank={i + 1} school={ctx.schoolMap.get(e.school)} going={ctx.going.has(e.id)} onOpen={() => ctx.open(e)} />)}</div>
    </section>
  );
}

/* ------------------------------------------------- Pinterest-style board */
const RATIOS = ["3 / 4", "4 / 5", "2 / 3", "1 / 1", "3 / 4", "5 / 6", "4 / 5"];
function Masonry({ events, ctx }: { events: Ev[]; ctx: Ctx }) {
  const [n, setN] = useState(60);
  useEffect(() => setN(60), [events]);
  if (!events.length) return <p className="empty">Nothing here yet. New events land every weekday morning.</p>;
  return (
    <>
      <div className="masonry">
        {events.slice(0, n).map((e) => <Pin key={e.id} ev={e} ctx={ctx} />)}
      </div>
      {events.length > n && <button className="btn-more" onClick={() => setN(n + 60)}>Show more ({events.length - n})</button>}
    </>
  );
}
function Pin({ ev, ctx }: { ev: Ev; ctx: Ctx }) {
  const s = ctx.schoolMap.get(ev.school);
  const saved = ctx.saved.has(ev.id), going = ctx.going.has(ev.id);
  return (
    <article className="pin" onClick={() => ctx.open(ev)}>
      <div className="pin-img" style={{ aspectRatio: isBasketball(ev) ? "3 / 4" : RATIOS[hashN(ev.id) % RATIOS.length] }}>
        {ev.img ? <img src={img(ev.img)} alt="" loading="lazy" decoding="async" /> : <span className="ph" />}
        <span className="pin-scrim" />
        <button className={"pin-save" + (saved ? " on" : "")} onClick={(e) => { e.stopPropagation(); ctx.toggleSave(ev); }} aria-label={saved ? "Unsave" : "Save"}>{saved ? I.heartOn : I.heart}</button>
        <span className={"pin-live" + (going ? " on" : "")}>{going ? <>{I.check} Going</> : <>{I.chat} Chat</>}</span>
        <span className="pin-over"><b style={{ background: hue(ev.school) }}>{ev.sub && ev.sub !== "Harvard College" && ev.sub !== "Harvard University" ? ev.sub : s?.short}</b>{badge(ev)}</span>
      </div>
      <h3>{ev.title}</h3>
      <p>{genre(ev)}{ev.location ? " · " + decode(ev.location).split(/[,·]/)[0] : ""}</p>
    </article>
  );
}

/* ---------------------------------------------------------- school picker */
function SchoolPicker({ feed, filter, follows, onFollow, onPick, onClose }: { feed: Feed; filter: string; follows: Follows; onFollow: (k: string, l?: string) => void; onPick: (f: string) => void; onClose: () => void }) {
  return (
    <div className="picker" role="dialog" aria-modal="true" aria-label="Choose a school">
      <div className="picker-list">
        <button className={"pick" + (filter === "all" ? " on" : "")} onClick={() => onPick("all")}>All Schools <small>{feed.events.length} events</small></button>
        <div className="pick-follow-row">
          <button className="pick sm" onClick={() => onPick("basketball")}>College Basketball</button><FollowBtn small on={follows.has("basketball")} onClick={() => onFollow("basketball", "College Basketball")} />
        </div>
        <div className="pick-follow-row">
          <button className="pick sm" onClick={() => onPick("following")}>College Sports</button><FollowBtn small on={follows.has("sports")} onClick={() => onFollow("sports", "College Sports")} />
        </div>
        {REGION_GROUPS.map(([r, label]) => {
          const list = feed.schools.filter((s) => s.region === r);
          if (!list.length) return null;
          return (
            <div key={r} className="pick-group">
              <p>{label}</p>
              {list.map((s) => (
                <div key={s.id} className="pick-follow-row">
                  <button className={"pick sm" + (filter === s.id ? " on" : "")} onClick={() => onPick(s.id)}>{s.name} <small>{s.count} events</small></button>
                  <FollowBtn small on={follows.has("school:" + s.id)} onClick={() => onFollow("school:" + s.id, s.short)} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <button className="picker-close" onClick={onClose} aria-label="Close">{I.close}</button>
    </div>
  );
}

/* ------------------------------------------------------------ detail sheet */
const descCache = new Map<string, Promise<Record<string, string>>>();
function loadDesc(school: string): Promise<Record<string, string>> {
  if (!descCache.has(school)) descCache.set(school, fetch(BASE + "/data/v1/d/" + school + ".json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  return descCache.get(school)!;
}
function Detail({ ev, school, schools, token, user, isGoing, isSaved, onClose, onGoing, onSave, onShare, onSignIn, onDrop }: {
  ev: Ev; school?: School; schools: Map<string, School>; token: string | null; user: User | null; isGoing: boolean; isSaved: boolean; onClose: () => void;
  onGoing: (e: Ev) => Promise<Social | null>; onSave: (e: Ev) => void; onShare: (e: Ev) => void; onSignIn: (then?: () => void) => void; onDrop: (e: Ev) => void;
}) {
  const [social, setSocial] = useState<Social | null>(null);
  const [desc, setDesc] = useState(ev.snippet);
  const [more, setMore] = useState(false);
  useEffect(() => { loadDesc(ev.school).then((d) => { if (d[ev.id]) setDesc(d[ev.id]); }); }, [ev.id, ev.school]);
  const load = useCallback(() => { if (API) api<Social>("/api/events/" + ev.id + "/social", { token }).then(setSocial).catch(() => {}); }, [ev.id, token]);
  useEffect(() => { load(); const t = window.setInterval(load, 5000); return () => window.clearInterval(t); }, [load]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => { load(); }, [isGoing]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = social?.goingCount ?? 0;
  const official = ev.url || ev.reg;
  const place = venue(ev, school);
  const q = encodeURIComponent(place);
  const links = {
    maps: "https://www.google.com/maps/search/?api=1&query=" + q,
    uber: "https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]=" + q + "&dropoff[nickname]=" + encodeURIComponent(ev.title.slice(0, 60)),
    lyft: "https://ride.lyft.com/ridetype?destination[address]=" + q,
    venmo: "https://venmo.com/?txn=pay&note=" + encodeURIComponent("Fiveshare: " + ev.title),
  };
  const go = (k: keyof typeof links) => tel(k === "venmo" ? "split_venmo" : "get_there_" + k, { targetId: ev.id, title: ev.title });
  const text = desc || "No description was posted for this event. Open the official event page for details.";
  const names = (social?.attendees ?? []).slice(0, 3).map((a) => (a.username ? "@" + a.username : a.name.split(" ")[0]) + " (" + (schools.get(a.school)?.short ?? "Guest") + ")");
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={ev.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-hero">
          {ev.img ? <img src={img(ev.img, "h")} alt="" /> : <div className="ph" />}
          <div className="sheet-hero-scrim" />
          <button className="sheet-x" onClick={onClose} aria-label="Close">{I.close}</button>
          <span className="sheet-school" style={{ background: hue(ev.school) }}>{school?.name}{ev.sub && ev.sub !== "Harvard College" ? " · " + ev.sub : ""}</span>
        </div>
        <div className="sheet-body">
          <h2 className="sheet-title">{ev.title}</h2>
          <div className="meta">
            <p>{I.clock}<span>{longWhen(ev)}</span></p>
            <a className="meta-link" href={links.maps} target="_blank" rel="noopener noreferrer" onClick={() => go("maps")}>{I.pin}<span>{ev.location ? decode(ev.location) : school?.town + " · see official page for venue"}</span></a>
            <p>{I.tag}<span>{decode(ev.category) || genre(ev)}{isBasketball(ev) ? " · NCAA Division I" : ""}</span></p>
          </div>
          {official && <a className="btn-official" href={official} target="_blank" rel="noopener noreferrer" onClick={() => tel("event_click_official", { targetId: ev.id, title: ev.title })}>{isBasketball(ev) ? "Open Game on ESPN" : "Open Official Event"} {I.ext}</a>}
          <div className="actions">
            <button className={isGoing ? "on" : ""} onClick={() => onGoing(ev)}>{isGoing ? I.check : I.plus}<span>{isGoing ? "Going" : "I’m Going"}</span><small>{count} going</small></button>
            <button className={isSaved ? "on" : ""} onClick={() => onSave(ev)}>{isSaved ? I.bookmarkOn : I.bookmark}<span>{isSaved ? "Saved" : "Save"}</span></button>
            <button onClick={() => onShare(ev)}>{I.share}<span>Share</span></button>
          </div>
          <div className="getthere">
            <h4>Get There &amp; Split</h4>
            <div className="gt-strip">
              <a href={links.maps} target="_blank" rel="noopener noreferrer" onClick={() => go("maps")} className="gt maps">{I.map}<span>Maps</span></a>
              <a href={links.uber} target="_blank" rel="noopener noreferrer" onClick={() => go("uber")} className="gt uber">{I.car}<span>Uber</span></a>
              <a href={links.lyft} target="_blank" rel="noopener noreferrer" onClick={() => go("lyft")} className="gt lyft">{I.car}<span>Lyft</span></a>
              <a href={links.venmo} target="_blank" rel="noopener noreferrer" onClick={() => go("venmo")} className="gt venmo">{I.money}<span>Venmo</span></a>
              <button onClick={() => onShare(ev)} className="gt share">{I.share}<span>Share</span></button>
              <button onClick={() => onDrop(ev)} className="gt drop">{I.drop}<span>Drop to Line</span></button>
            </div>
          </div>
          <p className={"desc" + (more || text.length < 260 ? "" : " clamp")}>{decode(text)}</p>
          {text.length >= 260 && <button className="link" onClick={() => setMore(!more)}>{more ? "Show less" : "Read more"}</button>}
          <section className="social">
            <h3>Who’s Going</h3>
            <div className="going-row">
              <div className="faces">
                {(social?.attendees ?? []).slice(0, 6).map((a) => <Avatar key={a.id} p={a} />)}
                {count > 6 && <span className="face more">+{count - 6}</span>}
                {count === 0 && <span className="face empty">{I.user}</span>}
              </div>
              <p>{count === 0 ? "Be the first to say you’re going." : count + (count === 1 ? " person" : " people") + " going: " + names.join(", ") + (count > 3 ? " and " + (count - 3) + " more" : "")}</p>
            </div>
            <ChatBox roomId={ev.id} title="Event Chat" token={token} user={user} schools={schools} onSignIn={() => onSignIn()} initial={social} />
          </section>
        </div>
      </div>
    </div>
  );
}

/** Live chat for an event or a Room (room:campus:<school>, room:city:nyc, room:topic:parties …). */
function ChatBox({ roomId, title, token, user, schools, onSignIn, initial, tall }: { roomId: string; title: string; token: string | null; user: User | null; schools: Map<string, School>; onSignIn: () => void; initial?: Social | null; tall?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[] | null>(initial ? initial.messages : null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (initial) setMsgs(initial.messages); }, [initial]);
  useEffect(() => {
    if (initial !== undefined) return;
    const load = () => api<Social>("/api/events/" + encodeURIComponent(roomId) + "/social", { token }).then((s) => setMsgs(s.messages)).catch(() => {});
    load(); const t = window.setInterval(load, 4000); return () => window.clearInterval(t);
  }, [roomId, token, initial]);
  const send = async () => {
    const body = draft.trim(); if (!body) return;
    if (!token) { onSignIn(); return; }
    setSending(true);
    try {
      const r = await api<{ message: Msg }>("/api/events/" + encodeURIComponent(roomId) + "/messages", { method: "POST", token, body: JSON.stringify({ body }) });
      setDraft(""); setMsgs((m) => [...(m ?? []), r.message]);
      window.setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 30);
    } catch (x) { alert((x as Error).message); }
    setSending(false);
  };
  return (
    <>
      <h3>{title} <small>{msgs ? msgs.length : 0}</small></h3>
      <div className={"chat" + (tall ? " tall" : "")}>
        {msgs && msgs.length === 0 && <p className="chat-empty">No messages yet. Ask who’s heading over, share a ride, or say hi.</p>}
        {!msgs && <p className="chat-empty">Loading chat…</p>}
        {msgs?.map((m) => (
          <div key={m.id} className={"msg" + (user && m.userId === user.id ? " me" : "")}>
            <Avatar p={m} cls="face sm" />
            <div><b>{m.username ? "@" + m.username : m.name}</b> <time>{schools.get(m.school)?.short ?? "Guest"} · {fmtTime(new Date(m.createdAt))}</time><p>{m.body}</p></div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {user ? (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 500))} placeholder={"Message as " + (user.username ? "@" + user.username : user.name.split(" ")[0]) + "…"} maxLength={500} aria-label="Message" />
          <button disabled={sending || !draft.trim()} aria-label="Send">{I.send}</button>
        </form>
      ) : <button className="btn-signin-chat" onClick={onSignIn}>Sign in to join the chat</button>}
    </>
  );
}

/* ------------------------------------------------------- school <select> */
function SchoolSelect({ schools, value, onChange }: { schools: School[]; value: string; onChange: (v: string) => void }) {
  return (
    <select required value={value} onChange={(e) => onChange(e.target.value)} aria-label="School">
      <option value="" disabled>Your school</option>
      {REGION_GROUPS.filter(([r]) => r !== "city").map(([r, label]) => (
        <optgroup key={r} label={label}>{schools.filter((s) => s.region === r).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
      ))}
      <option value="other">Other / Visitor</option>
    </select>
  );
}
function AvatarPicker({ value, name, school, onChange }: { value: string | null; name: string; school: string; onChange: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="avpick">
      {value ? <img src={value} alt="" className="av big has-img" /> : <span className="av big" style={{ background: hue(school) }}>{initials(name || "?")}</span>}
      <div>
        <button type="button" className="btn-dark sm" onClick={() => ref.current?.click()}>{I.photo} {busy ? "Resizing…" : value ? "Change photo" : "Add profile photo"}</button>
        {value && <button type="button" className="link" onClick={() => onChange(null)}>Remove</button>}
        <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { onChange(await shrink(f, 320, 78000)); } catch (x) { alert((x as Error).message); } setBusy(false); }} />
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- sign in */
function SignIn({ schools, onClose, onDone }: { schools: School[]; onClose: () => void; onDone: (t: string, u: User, g?: string[]) => void }) {
  const [mode, setMode] = useState<"in" | "up">("up");
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [name, setName] = useState(""), [school, setSchool] = useState(""), [username, setUsername] = useState("");
  const [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const campusCount = schools.filter((s) => !s.city).length;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      if (mode === "up") {
        const r = await api<{ token: string; user: User }>("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password, name, school, username: username || undefined, avatarUrl: avatar || undefined }) });
        onDone(r.token, r.user, []);
      } else {
        const r = await api<{ token: string; user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
        const me = await api<{ user: User; going: string[] }>("/api/auth/me", { token: r.token }).catch(() => ({ user: r.user, going: [] as string[] }));
        onDone(r.token, me.user, me.going);
      }
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet signin" role="dialog" aria-modal="true" aria-label="Sign in" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x flat" onClick={onClose} aria-label="Close">{I.close}</button>
        <img src={BASE + "/logo.svg"} alt="fiveshare" className="signin-logo" />
        <h2>{mode === "up" ? "Join Fiveshare" : "Welcome back"}</h2>
        <p className="signin-sub">RSVP, drop Lines, and chat with students heading to the same events across {campusCount} East Coast campuses, New York and Boston.</p>
        <div className="seg">
          <button className={mode === "up" ? "on" : ""} onClick={() => setMode("up")} type="button">Create account</button>
          <button className={mode === "in" ? "on" : ""} onClick={() => setMode("in")} type="button">Sign in</button>
        </div>
        <form onSubmit={submit} className="form">
          {mode === "up" && <AvatarPicker value={avatar} name={name} school={school} onChange={setAvatar} />}
          {mode === "up" && <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={60} aria-label="Name" />}
          {mode === "up" && <div className="at-input"><span>@</span><input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 20))} placeholder="username (for the Line)" aria-label="Username" /></div>}
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" aria-label="Email" />
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "up" ? "Password (8+ characters)" : "Password"} minLength={mode === "up" ? 8 : 1} autoComplete={mode === "up" ? "new-password" : "current-password"} aria-label="Password" />
          {mode === "up" && <SchoolSelect schools={schools} value={school} onChange={setSchool} />}
          {mode === "up" && school === "harvard" && <p className="fine hl">Harvard: your Home gets the Harvard Schools view (College, HBS, HKS, HSPH, HDS, Radcliffe and more).</p>}
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn-primary big" disabled={busy}>{busy ? "One sec…" : mode === "up" ? "Create account" : "Sign in"}</button>
        </form>
        <p className="fine">Passwords are hashed with PBKDF2-SHA256. People see your name or @username, photo and school.</p>
      </div>
    </div>
  );
}

function ProfileEdit({ user, token, schools, onClose, onSaved }: { user: User; token: string; schools: School[]; onClose: () => void; onSaved: (u: User) => void }) {
  const [name, setName] = useState(user.name), [username, setUsername] = useState(user.username || ""), [school, setSchool] = useState(user.school);
  const [avatar, setAvatar] = useState<string | null>(user.avatarUrl);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const body: Record<string, unknown> = { name, username: username || null, school };
      if (avatar !== user.avatarUrl) body.avatarUrl = avatar;
      const r = await api<{ user: User }>("/api/auth/profile", { method: "POST", token, body: JSON.stringify(body) });
      onSaved(r.user);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet signin" role="dialog" aria-modal="true" aria-label="Edit profile" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x flat" onClick={onClose} aria-label="Close">{I.close}</button>
        <h2>Edit profile</h2>
        <form onSubmit={save} className="form">
          <AvatarPicker value={avatar} name={name} school={school} onChange={setAvatar} />
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={60} aria-label="Name" />
          <div className="at-input"><span>@</span><input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 20))} placeholder="username" aria-label="Username" /></div>
          <SchoolSelect schools={schools} value={school} onChange={setSchool} />
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn-primary big" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Line */
type LineView = "ladder" | "worlds" | "yours" | "chains";
const BASE_WORLDS = ["parties", "basketball", "workshops", "nyc", "boston", "harvard", "mit"];
function useLines(path: string | null, token: string | null, tick: number) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    if (!path || !API) return;
    api<{ lines: Line[] }>(path, { token }).then((d) => { setLines(d.lines); setError(""); }).catch((x) => setError((x as Error).message));
  }, [path, token]);
  useEffect(() => { setLines(null); reload(); const t = window.setInterval(reload, 15000); return () => window.clearInterval(t); }, [reload, tick]);
  return { lines, setLines, error, reload };
}
function LineTab({ ctx, token, user, mySchool, tick, onSignIn, onDrop, onChain, flash }: { ctx: Ctx; token: string | null; user: User | null; mySchool: string | null; tick: number; onSignIn: () => void; onDrop: (c: DropCtx) => void; onChain: (l: Line) => void; flash: (m: string) => void }) {
  const [view, setView] = useState<LineView>("ladder");
  const [scope, setScope] = useState("all");
  const [world, setWorld] = useState(mySchool || "all");
  const [room, setRoom] = useState<string | null>(null);
  const [worldCounts, setWorldCounts] = useState<{ world: string; lines: number }[]>([]);
  useEffect(() => { if (view === "worlds" && API) api<{ worlds: { world: string; lines: number }[] }>("/api/line/worlds").then((d) => setWorldCounts(d.worlds)).catch(() => {}); }, [view, tick]);
  const path = view === "ladder" ? "/api/line?scope=" + (scope === "campus" ? (user ? "campus" : mySchool || "all") : "all") : view === "worlds" ? "/api/line?scope=" + world : view === "yours" ? (user ? "/api/line?view=yours" : null) : null;
  const { lines, setLines, error } = useLines(path, token, tick);
  const saved = useLines(view === "yours" && user ? "/api/line?view=saved" : null, token, tick);
  const worlds = [...new Set([...(mySchool ? [mySchool] : []), "all", ...BASE_WORLDS, ...worldCounts.map((w) => w.world)])];
  const countOf = (w: string) => worldCounts.find((x) => x.world === w)?.lines ?? 0;
  const rooms = ROOMS(mySchool, ctx.schoolMap);
  const act = async (l: Line, kind: "like" | "save") => {
    if (!token) { onSignIn(); return; }
    try {
      const r = await api<{ on: boolean; count: number }>("/api/line/" + l.id + "/" + kind, { method: "POST", token });
      const patch = (arr: Line[] | null) => arr?.map((x) => (x.id === l.id ? (kind === "like" ? { ...x, liked: r.on, likes: r.count } : { ...x, saved: r.on }) : x)) ?? null;
      setLines(patch); saved.setLines(patch);
      if (kind === "save") flash(r.on ? "Saved to Yours" : "Removed from saved");
    } catch (x) { flash((x as Error).message); }
  };
  const card = (l: Line) => <LineCard key={l.id} line={l} ctx={ctx} user={user} onLike={() => act(l, "like")} onSave={() => act(l, "save")} onChain={() => onChain(l)}
    onAddon={() => onDrop({ parent: l, addon: true })} onSeal={() => onChain(l)} onFork={() => onDrop({ fork: l, world: user?.school || l.world })} />;
  const empty = <div className="line-empty">{I.drop}<p>No Lines here yet. Drop the first one — plans, afterparties, study groups, game-day meetups.</p></div>;
  return (
    <main className="page line-page">
      <div className="line-head"><h1 className="page-title">Line</h1><span className="line-tag">Drop · Ladder · Worlds · Yours · Chains</span></div>
      <div className="seg line-seg">
        {(["ladder", "worlds", "yours", "chains"] as LineView[]).map((v) => <button key={v} className={view === v ? "on" : ""} onClick={() => { setView(v); setRoom(null); }}>{v === "chains" ? "Chains" : v[0].toUpperCase() + v.slice(1)}</button>)}
      </div>
      {view !== "chains" && (user ? (
        <button className="drop-bar" onClick={() => onDrop({ world: view === "worlds" && world !== "all" ? world : user.school })}><Avatar p={user} cls="face" /><span>Drop a Line…</span><i>{I.drop}</i></button>
      ) : <button className="drop-bar out" onClick={onSignIn}><span className="face empty">{I.user}</span><span>Sign in to drop on the Line</span><i>{I.drop}</i></button>)}
      {view === "ladder" && (
        <>
          <div className="pills tight">
            <button className={"pill" + (scope === "all" ? " on" : "")} onClick={() => setScope("all")}>Everyone</button>
            <button className={"pill" + (scope === "campus" ? " on" : "")} onClick={() => setScope("campus")}>{mySchool ? ctx.schoolMap.get(mySchool)?.short ?? "Your Campus" : "Your Campus"}</button>
          </div>
          {error && <p className="empty">{error}</p>}
          {!lines && !error && <div className="boot sm"><div className="spinner" /></div>}
          {lines && (lines.length ? lines.map(card) : empty)}
        </>
      )}
      {view === "worlds" && (
        <>
          <div className="worlds">
            {worlds.map((w) => <button key={w} className={"world" + (world === w ? " on" : "")} onClick={() => setWorld(w)} style={ctx.schoolMap.get(w) ? { ["--wc" as string]: hue(w) } : undefined}>
              <b>{w === mySchool ? "Your Campus" : WORLD_LABEL(w, ctx.schoolMap)}</b><small>{w === "all" ? "Every Line" : countOf(w) + " Lines"}</small></button>)}
          </div>
          {!lines && !error && <div className="boot sm"><div className="spinner" /></div>}
          {lines && (lines.length ? lines.map(card) : empty)}
        </>
      )}
      {view === "yours" && (!user ? <div className="cta"><p>Yours keeps your Lines, chains, forks and saved Lines together.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div> : (
        <>
          <div className="yours-stats"><div><b>{lines?.filter((l) => !l.parentId).length ?? 0}</b><span>Lines</span></div><div><b>{lines?.filter((l) => l.parentId).length ?? 0}</b><span>Seals &amp; add-ons</span></div><div><b>{lines?.filter((l) => l.forkFromId).length ?? 0}</b><span>Forks on your Ladder</span></div><div><b>{saved.lines?.length ?? 0}</b><span>Saved</span></div></div>
          <h2 className="page-h">Your Ladder</h2>
          {lines && (lines.length ? lines.map(card) : <p className="empty">No posts yet. Drop a Line.</p>)}
          <h2 className="page-h">Saved Lines</h2>
          {saved.lines && (saved.lines.length ? saved.lines.map(card) : <p className="empty">Tap the bookmark on any Line to keep it here.</p>)}
        </>
      ))}
      {view === "chains" && (room ? (
        <section className="room">
          <button className="link back" onClick={() => setRoom(null)}>‹ All chains</button>
          <ChatBox roomId={room} title={rooms.find((r) => r.id === room)?.name ?? "Room"} token={token} user={user} schools={ctx.schoolMap} onSignIn={onSignIn} tall />
        </section>
      ) : (
        <div className="rooms">
          <p className="fine">Chains are live group rooms. Campus, city and topic — jump in and connect.</p>
          {rooms.map((r) => <button key={r.id} className="room-card" onClick={() => { setRoom(r.id); tel("room_open", { value: r.id }); }}><span className="room-ic">#</span><span><b>{r.name.replace("#", "")}</b><small>{r.sub} chain · live</small></span><i>›</i></button>)}
        </div>
      ))}
    </main>
  );
}

function LineCard({ line, ctx, user, onLike, onSave, onChain, onAddon, onSeal, onFork, compact }: { line: Line; ctx: Ctx; user: User | null; onLike: () => void; onSave: () => void; onChain: () => void; onAddon: () => void; onSeal: () => void; onFork: () => void; compact?: boolean }) {
  const ev = line.eventId ? ctx.feed.events.find((e) => e.id === line.eventId) : null;
  const mine = user && user.id === line.userId;
  const s = ctx.schoolMap.get(line.school);
  return (
    <article className={"lcard" + (compact ? " compact" : "") + (line.isAddon ? " addon" : "")}>
      <Avatar p={line} cls="face lav" />
      <div className="lbody">
        <header>
          <b>{line.name}</b>{line.username && <span className="handle">@{line.username}</span>}<span className="sbadge" style={{ background: hue(line.school) }}>{s?.short ?? "Guest"}</span><time>· {ago(line.createdAt)}</time>
          {!line.parentId && <span className="wchip">{WORLD_LABEL(line.world, ctx.schoolMap)}</span>}
          {line.expiresAt && <span className="live24">24h</span>}
          {line.isAddon && <span className="wchip add">Add on</span>}
        </header>
        {line.forkFromId && <p className="forked">{I.fork} Forked from {line.forkHandle ? "@" + line.forkHandle : line.forkName}</p>}
        <p className="ltext">{line.body}</p>
        {line.imageUrl && <img className="limg" src={line.imageUrl} alt="" loading="lazy" />}
        {ev && <button className="lev" onClick={() => ctx.open(ev)}>{ev.img && <img src={img(ev.img)} alt="" />}<span><b>{ev.title}</b><small>{ctx.schoolMap.get(ev.school)?.short} · {badge(ev)}</small></span></button>}
        {!compact && (
          <div className="lrail">
            <button className={line.liked ? "on" : ""} onClick={onLike} aria-label="Like">{line.liked ? I.heartOn : I.heart}<span>{line.likes || ""}</span></button>
            <button onClick={onSeal} aria-label="Seal (reply)">{I.seal}<span>{line.seals || ""}</span></button>
            {mine && !line.parentId && <button onClick={onAddon} aria-label="Add on">{I.addon}<span>{line.addons || ""}</span></button>}
            <button onClick={onFork} aria-label="Fork to your Ladder">{I.fork}<span>{line.forks || ""}</span></button>
            <button className={line.saved ? "on" : ""} onClick={onSave} aria-label="Save">{line.saved ? I.bookmarkOn : I.bookmark}</button>
          </div>
        )}
        {!compact && !line.parentId && line.seals + line.addons > 0 && <button className="chainlink" onClick={onChain}>Chain · {line.seals} {line.seals === 1 ? "seal" : "seals"}{line.addons ? " · " + line.addons + " add-on" + (line.addons > 1 ? "s" : "") : ""} ›</button>}
      </div>
    </article>
  );
}

function DropSheet({ ctx, token, user, feed, schoolMap, onClose, onDone }: { ctx: DropCtx; token: string; user: User; feed: Feed; schoolMap: Map<string, School>; onClose: () => void; onDone: () => void }) {
  const [body, setBody] = useState("");
  const [world, setWorld] = useState(ctx.world || (ctx.event ? ctx.event.school : user.school !== "other" ? user.school : "all"));
  const [expiry, setExpiry] = useState<"keep" | "24h">("keep");
  const [photo, setPhoto] = useState<string | null>(null);
  const [event, setEvent] = useState<Ev | null>(ctx.event ?? null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const mode = ctx.fork ? "Fork" : ctx.addon ? "Add on" : ctx.parent ? "Seal" : "Drop";
  const worlds = [...new Set([user.school, ...BASE_WORLDS, "all"].filter((w) => w && w !== "other"))];
  const submit = async () => {
    setBusy(true); setError("");
    try {
      await api("/api/line", { method: "POST", token, body: JSON.stringify({ body, world, expiry, image: photo, eventId: event?.id, parentId: ctx.parent?.id, isAddon: ctx.addon || undefined, forkFromId: ctx.fork?.id }) });
      onDone();
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet dropsheet" role="dialog" aria-modal="true" aria-label={mode + " a Line"} onClick={(e) => e.stopPropagation()}>
        <div className="drop-top"><button className="link" onClick={onClose}>Cancel</button><b className="drop-title">{I.drop} {mode === "Drop" ? "Drop a Line" : mode}</b><button className="btn-primary sm" disabled={busy || !body.trim() || body.length > 280} onClick={submit}>{busy ? "Dropping…" : mode}</button></div>
        {(ctx.parent || ctx.fork) && <div className="drop-ctx">{mode === "Fork" ? "Forking to your Ladder from" : mode === "Add on" ? "Adding on to your Line" : "Sealing a chain by"} <b>@{(ctx.fork || ctx.parent)!.username || (ctx.fork || ctx.parent)!.name}</b>: “{(ctx.fork || ctx.parent)!.body.slice(0, 90)}”</div>}
        <div className="drop-compose">
          <Avatar p={user} cls="face lav" />
          <textarea autoFocus value={body} onChange={(e) => setBody(e.target.value.slice(0, 300))} placeholder={mode === "Seal" ? "Seal this chain…" : mode === "Add on" ? "Add on to this Line…" : mode === "Fork" ? "Fork it with your take…" : "Drop a Line… plans, afterparties, study groups, who’s going?"} rows={4} />
        </div>
        <div className={"count" + (body.length > 280 ? " over" : "")}>{280 - body.length}</div>
        {photo && <div className="drop-photo"><img src={photo} alt="" /><button onClick={() => setPhoto(null)} aria-label="Remove photo">{I.close}</button></div>}
        {event && <div className="lev static">{event.img && <img src={img(event.img)} alt="" />}<span><b>{event.title}</b><small>{schoolMap.get(event.school)?.short} · {badge(event)}</small></span><button onClick={() => setEvent(null)} aria-label="Remove event">{I.close}</button></div>}
        {!ctx.parent && (
          <>
            <p className="drop-label">World</p>
            <div className="pills tight wrap">{worlds.map((w) => <button key={w} className={"pill" + (world === w ? " on" : "")} onClick={() => setWorld(w)}>{w === user.school ? "Your Campus" : WORLD_LABEL(w, schoolMap)}</button>)}</div>
            <p className="drop-label">Lasts</p>
            <div className="seg mini"><button className={expiry === "keep" ? "on" : ""} onClick={() => setExpiry("keep")}>Until archived</button><button className={expiry === "24h" ? "on" : ""} onClick={() => setExpiry("24h")}>24h · LIVE</button></div>
          </>
        )}
        <div className="drop-tools">
          <button onClick={() => fileRef.current?.click()}>{I.photo} Photo</button>
          {!event && <EventAttach feed={feed} onPick={setEvent} />}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPhoto(await shrink(f, 1080, 130000)); } catch (x) { setError((x as Error).message); } }} />
        </div>
        {error && <p className="form-err">{error}</p>}
      </div>
    </div>
  );
}
function EventAttach({ feed, onPick }: { feed: Feed; onPick: (e: Ev) => void }) {
  const [q, setQ] = useState(""); const [open, setOpen] = useState(false);
  const res = q.trim().length > 1 ? feed.events.filter((e) => e.title.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  return open ? (
    <div className="ev-attach"><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an event to attach" />{res.map((e) => <button key={e.id} onClick={() => { onPick(e); setOpen(false); }}>{e.title} <small>{badge(e)}</small></button>)}</div>
  ) : <button onClick={() => setOpen(true)}>{I.tag} Attach event</button>;
}

function ChainView({ root, token, user, feed, schoolMap, onClose, onDrop, onOpenEvent, tick }: { root: Line; token: string | null; user: User | null; feed: Feed; schoolMap: Map<string, School>; onClose: () => void; onDrop: (c: DropCtx) => void; onOpenEvent: (e: Ev) => void; tick: number }) {
  const rootId = root.rootId || root.id;
  const [t, setT] = useState(0);
  const { lines } = useLines("/api/line?view=chain&root=" + rootId, token, tick + t);
  const [draft, setDraft] = useState(""); const [addon, setAddon] = useState(false); const [busy, setBusy] = useState(false);
  const head = lines?.find((l) => l.id === rootId) ?? root;
  const isAuthor = user && head.userId === user.id;
  const ctx: Ctx = { feed, now: Date.now(), schoolMap, open: onOpenEvent, going: new Set(), saved: new Set(), follows: new Set(), toggleFollow: () => {}, toggleSave: () => {} };
  const send = async () => {
    if (!token) { onDrop({}); return; }
    setBusy(true);
    try { await api("/api/line", { method: "POST", token, body: JSON.stringify({ body: draft, parentId: rootId, isAddon: addon || undefined }) }); setDraft(""); setT((x) => x + 1); } catch (x) { alert((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet chainsheet" role="dialog" aria-modal="true" aria-label="Chain" onClick={(e) => e.stopPropagation()}>
        <div className="drop-top"><button className="link" onClick={onClose}>‹ Back</button><b className="drop-title">Chain</b><span /></div>
        <div className="chain">
          {(lines ?? [root]).map((l) => <div key={l.id} className={"chain-node" + (l.id === rootId ? " root" : "")}><LineCard line={l} ctx={ctx} user={user} compact={l.id !== rootId} onLike={() => {}} onSave={() => {}} onChain={() => {}} onAddon={() => onDrop({ parent: head, addon: true })} onSeal={() => {}} onFork={() => onDrop({ fork: l })} /></div>)}
        </div>
        {user ? (
          <form className="composer chain-compose" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) send(); }}>
            {isAuthor && <button type="button" className={"addon-toggle" + (addon ? " on" : "")} onClick={() => setAddon(!addon)}>{addon ? "Add on" : "Seal"}</button>}
            <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 280))} placeholder={addon ? "Add on to this Line…" : "Seal this chain…"} aria-label="Reply" />
            <button disabled={busy || !draft.trim()} aria-label="Send">{I.send}</button>
          </form>
        ) : <button className="btn-signin-chat" onClick={() => onDrop({})}>Sign in to seal this chain</button>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ search tab */
function SearchView({ ctx }: { ctx: Ctx }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => { const t = q.trim(); if (t.length < 3) return; const h = window.setTimeout(() => tel("search", { q: t }), 1200); return () => window.clearTimeout(h); }, [q]);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return byScore(ctx.feed.events).slice(0, 40);
    const words = t.split(/\s+/);
    return ctx.feed.events.filter((e) => {
      const s = ctx.schoolMap.get(e.school);
      const hay = (e.title + " " + (e.location || "") + " " + (e.category || "") + " " + s?.name + " " + s?.short + " " + (e.sub || "") + " " + genre(e) + " " + e.snippet).toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice(0, 160);
  }, [q, ctx]);
  return (
    <main className="page">
      <div className="searchbox">{I.search}<input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events, schools, parties, games, venues" aria-label="Search" />{q && <button onClick={() => setQ("")} aria-label="Clear">{I.close}</button>}</div>
      {!q && <div className="pills tight wrap">{["party", "workshop", "basketball", "hackathon", "concert", "HBS", "film", "museum"].map((w) => <button key={w} className="pill" onClick={() => setQ(w)}>{w}</button>)}</div>}
      <h2 className="page-h">{q ? res.length + " results" : "Explore"}</h2>
      <Masonry events={res} ctx={ctx} />
    </main>
  );
}

function MyEvents({ ctx, user, onSignIn }: { ctx: Ctx; user: User | null; onSignIn: () => void }) {
  const going = ctx.feed.events.filter((e) => ctx.going.has(e.id));
  const saved = ctx.feed.events.filter((e) => ctx.saved.has(e.id) && !ctx.going.has(e.id));
  return (
    <main className="page">
      <h1 className="page-title">My Events</h1>
      {!user && <div className="cta"><p>Sign in to RSVP, see who else is going, and chat before the event.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div>}
      <h2 className="page-h">Going <small>{going.length}</small></h2>
      {going.length ? <Masonry events={going} ctx={ctx} /> : <p className="empty">Tap “I’m Going” on any event and it lands here.</p>}
      <h2 className="page-h">Saved <small>{saved.length}</small></h2>
      {saved.length ? <Masonry events={saved} ctx={ctx} /> : <p className="empty">Tap the heart on any card to pin it here.</p>}
    </main>
  );
}

function Account({ ctx, user, goingCount, savedCount, mySchool, onSignIn, onSignOut, onEdit, onAdmin, onPickSchool }: { ctx: Ctx; user: User | null; goingCount: number; savedCount: number; mySchool: string | null; onSignIn: () => void; onSignOut: () => void; onEdit: () => void; onAdmin: () => void; onPickSchool: (s: string) => void }) {
  const { feed, schoolMap, follows } = ctx;
  return (
    <main className="page">
      <h1 className="page-title">Account</h1>
      {user ? (
        <div className="profile">
          <Avatar p={user} cls="av big" />
          <div>
            <h2>{user.name} {user.isAdmin && <span className="admin-badge">{I.shield} Admin</span>}</h2>
            <p>{user.username ? "@" + user.username + " · " : ""}{schoolMap.get(user.school)?.name ?? "Visitor"}</p>
            <p className="mute">{user.email}</p>
            <button className="link" onClick={onEdit}>Edit profile, @username &amp; photo</button>
          </div>
        </div>
      ) : (
        <div className="cta"><p>One account for every campus: RSVP, drop Lines and chat with people going to the same events.</p><button className="btn-primary" onClick={onSignIn}>Sign in or create account</button></div>
      )}
      {user?.isAdmin && <button className="admin-open" onClick={onAdmin}>{I.shield}<span><b>Admin Dashboard</b><small>Live KPIs, activity feed &amp; AI training export</small></span><i>›</i></button>}
      {user && <div className="stats"><div><b>{goingCount}</b><span>Going</span></div><div><b>{savedCount}</b><span>Saved</span></div><div><b>{follows.size}</b><span>Following</span></div></div>}
      {!user && (
        <>
          <h2 className="page-h">Your school</h2>
          <p className="fine">Pick your school and Home shows “Trending on” it first.</p>
          <SchoolSelect schools={feed.schools} value={mySchool || ""} onChange={onPickSchool} />
        </>
      )}
      <h2 className="page-h">Following</h2>
      <div className="pills tight wrap">
        <button className={"pill" + (follows.has("basketball") ? " on" : "")} onClick={() => ctx.toggleFollow("basketball", "College Basketball")}>{follows.has("basketball") ? "✓ " : "+ "}College Basketball</button>
        <button className={"pill" + (follows.has("sports") ? " on" : "")} onClick={() => ctx.toggleFollow("sports", "College Sports")}>{follows.has("sports") ? "✓ " : "+ "}College Sports</button>
        {[...follows].filter((f) => f.startsWith("school:")).map((f) => <button key={f} className="pill on" onClick={() => ctx.toggleFollow(f, schoolMap.get(f.slice(7))?.short)}>✓ {schoolMap.get(f.slice(7))?.short ?? f.slice(7)}</button>)}
      </div>
      <h2 className="page-h">Schools on Fiveshare <small>{feed.schools.length}</small></h2>
      {REGION_GROUPS.map(([r, label]) => {
        const list = feed.schools.filter((s) => s.region === r);
        return list.length ? (
          <div key={r}><p className="region-h">{label}</p><ul className="school-list">{list.map((s) => <li key={s.id}><i style={{ background: s.color }} />{s.name}<small>{s.count} upcoming</small><FollowBtn small on={follows.has("school:" + s.id)} onClick={() => ctx.toggleFollow("school:" + s.id, s.short)} /></li>)}</ul></div>
        ) : null;
      })}
      {user && <button className="btn-out" onClick={onSignOut}>Sign out</button>}
    </main>
  );
}

/* ---------------------------------------------------------- admin */
type Overview = {
  counts: { users: number; sessions: number; rsvps: number; messages: number; linePosts: number; activityEvents: number };
  bySchool: { school: string; users: number }[]; byType: { type: string; n: number }[];
  topEvents: { eventId: string; interactions: number; views: number; clicks: number; rsvps: number; chats: number; title: string | null }[];
  recentUsers: { id: string; name: string; username: string | null; email: string; school: string; created_at: string }[];
  recentMessages: { id: string; eventId: string; body: string; createdAt: string; name: string; username: string | null; school: string }[];
  recentLinePosts: { id: string; world: string; body: string; createdAt: string; name: string; username: string | null; school: string }[];
  recentActivity: { id: string; type: string; school: string | null; targetId: string | null; meta: Record<string, string> | null; createdAt: string; name: string | null; username: string | null }[];
};
function AdminDash({ token, schools, events, onClose }: { token: string; schools: Map<string, School>; events: Ev[]; onClose: () => void }) {
  const [d, setD] = useState<Overview | null>(null);
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<Overview>("/api/admin/overview", { token }).then((x) => { setD(x); setError(""); }).catch((x) => setError((x as Error).message)), [token]);
  useEffect(() => { load(); const t = window.setInterval(load, 10000); return () => window.clearInterval(t); }, [load]);
  const title = (id: string | null, t?: string | null) => t || events.find((e) => e.id === id)?.title || id || "";
  const download = async () => {
    setBusy(true);
    try {
      const r = await fetch(API + "/api/admin/export?format=jsonl", { headers: { Authorization: "Bearer " + token } });
      if (!r.ok) throw new Error("Export failed (" + r.status + ")");
      const blob = await r.blob();
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "fiveshare-training-data.jsonl"; a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (x) { alert((x as Error).message); }
    setBusy(false);
  };
  const feedItems = d ? [
    ...d.recentUsers.map((u) => ({ at: u.created_at, k: "signup", t: (u.username ? "@" + u.username : u.name) + " joined from " + (schools.get(u.school)?.short ?? u.school) })),
    ...d.recentLinePosts.map((p) => ({ at: p.createdAt, k: "line", t: (p.username ? "@" + p.username : p.name) + " dropped in " + p.world + ": “" + p.body.slice(0, 80) + "”" })),
    ...d.recentMessages.map((m) => ({ at: m.createdAt, k: m.eventId.startsWith("room:") ? "room" : "chat", t: (m.username ? "@" + m.username : m.name) + (m.eventId.startsWith("room:") ? " in " + m.eventId.replace("room:", "#") : " on " + title(m.eventId)) + ": “" + m.body.slice(0, 70) + "”" })),
    ...d.recentActivity.filter((a) => !["signup", "line_post", "event_chat", "room_message"].includes(a.type)).map((a) => ({ at: a.createdAt, k: a.type, t: (a.username ? "@" + a.username : a.name || "Guest") + " · " + a.type.replace(/_/g, " ") + (a.targetId ? " · " + title(a.targetId, a.meta?.title) : a.meta?.q ? " · “" + a.meta.q + "”" : a.meta?.filter ? " · " + a.meta.filter : a.meta?.value ? " · " + a.meta.value : "") })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60) : [];
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet admin" role="dialog" aria-modal="true" aria-label="Admin dashboard" onClick={(e) => e.stopPropagation()}>
        <div className="drop-top"><button className="link" onClick={onClose}>‹ Close</button><b className="drop-title">{I.shield} Admin Dashboard</b><span className="live-dot">LIVE</span></div>
        {error && <p className="form-err">{error}</p>}
        {!d && !error && <div className="boot sm"><div className="spinner" /></div>}
        {d && (
          <>
            <div className="kpis">
              {([["Users", d.counts.users], ["RSVPs", d.counts.rsvps], ["Event Chats", d.counts.messages], ["Line Posts", d.counts.linePosts], ["Recorded Interactions", d.counts.activityEvents], ["Sessions", d.counts.sessions]] as const).map(([k, v]) => <div key={k} className="kpi"><b>{v}</b><span>{k}</span></div>)}
            </div>
            <button className="btn-primary big dl" disabled={busy} onClick={download}>{I.download} {busy ? "Preparing…" : "Download JSONL (AI Training Data)"}</button>
            <h3>Schools</h3>
            <div className="bars">{d.bySchool.map((s) => <div key={s.school} className="bar"><span>{schools.get(s.school)?.short ?? s.school}</span><i style={{ width: Math.max(6, (100 * s.users) / Math.max(...d.bySchool.map((x) => x.users))) + "%", background: hue(s.school) }} /><b>{s.users}</b></div>)}</div>
            <h3>Top engaged events</h3>
            <ol className="top-ev">{d.topEvents.map((t) => <li key={t.eventId}><b>{title(t.eventId, t.title)}</b><small>{t.views} views · {t.clicks} official clicks · {t.rsvps} RSVPs · {t.chats} chats</small></li>)}{!d.topEvents.length && <p className="empty">No event interactions yet.</p>}</ol>
            <h3>Interaction types</h3>
            <div className="pills tight wrap">{d.byType.map((t) => <span key={t.type} className="pill static">{t.type.replace(/_/g, " ")} <b>{t.n}</b></span>)}</div>
            <h3>Live feed</h3>
            <ul className="afeed">{feedItems.map((f, i) => <li key={i} className={"k-" + f.k}><time>{ago(f.at)}</time><span>{f.t}</span></li>)}</ul>
            <p className="fine">Exports are anonymized (hashed user ids) and never include emails, passwords, password hashes or session tokens.</p>
          </>
        )}
      </div>
    </div>
  );
}
