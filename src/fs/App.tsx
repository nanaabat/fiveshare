"use client";

import { defAv } from "./avatar";
import { FiveBar, Wordmark, BrandLink } from "./five-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { METROS, CAMPUS, campusOf, centerOf, km, localSchools, locLabel, metroById, metroOf, nearest, nearestMetro } from "./location";
import { Ico, FloatDock, PhoneTabs, VerifiedSeal, type PhoneTabId } from "./nana-ui";
import { TimeMachineMark } from "./TimeMachineMark";
import { watchBrokenImages } from "./broken-media";
import { shareLineUrl, shareProfileUrl, sharePlaceUrl } from "./share-urls";
import { openShare, ShareHost, ShareIconButton } from "./share-sheet";
import { sharePage, setPageItems } from "./page-share";
import { WrappedBanner, WrappedEntry, WrappedHost, openWrapped } from "./wrapped";
import { wrappedSeason, wrappedAvailable, type EventInfo, type WrappedApi } from "./wrapped-model";
import { InviteLanding, type InviteSpec } from "./invite-landing";
import { passwordChecks, passwordProblem, validateBirthday, SEX_LABELS } from "../../worker/auth-rules.mjs";
import { LineSurface, ProfileMenu, type LineEnv, type LineRoom } from "./nana-line";
import { WineFeed } from "./wine-feed";
import { DineScreen, useDineDir } from "./dine/DineScreen";

/* ------------------------------------------------------------------ types */
type School = { id: string; name: string; short: string; region: string; town: string; color: string; ivy: boolean; city: boolean; count: number; pool: string[] };
type Ev = {
  id: string; title: string; school: string; sub?: string; start: string; end: string | null; allDay: boolean;
  location: string | null; category: string | null; snippet: string; url: string | null; reg?: string; img: string | null; own: boolean; tags?: string[];
  imageUrl?: string | null; userEvent?: boolean; price?: string | null; host?: Person | null; tapin?: Tapin | null;
};
type Feed = { generatedAt: string; schools: School[]; harvardSchools: Record<string, number>; events: Ev[] };
type User = { id: string; email: string; name: string; school: string; username: string | null; avatarUrl: string | null; isAdmin: boolean; verified?: boolean; verifiedType?: "school" | "student" | null; createdAt?: string; location?: string | null; bio?: string | null; eduConfirmed?: boolean; showSchool?: boolean; birthday?: string | null; sex?: string | null; sexOther?: string | null; needsProfile?: boolean };
type Person = { id?: string; userId?: string; name: string; school: string; username?: string | null; avatarUrl?: string | null };
type Msg = Person & { id: string; userId: string; body: string; createdAt: string };
type Social = { goingCount: number; attendees: Person[]; messages: Msg[]; isGoing: boolean };
type Line = {
  id: string; userId: string; world: string; eventId: string | null; body: string; imageUrl: string | null; createdAt: string; parentId: string | null; rootId: string | null;
  forkFromId: string | null; isAddon: boolean; expiresAt: string | null; name: string; username: string | null; school: string; avatarUrl: string | null;
  likes: number; seals: number; addons: number; forks: number; liked: boolean; saved: boolean; forkHandle: string | null; forkName: string | null;
};
type News = { id: string; title: string; summary: string; url: string; source: string; schoolId: string; schoolName: string; publishedAt: string; image: string | null };
type PublicProfile = { user: { verified?: boolean; verifiedType?: "school" | "student" | null; bio?: string | null; name: string; username: string; avatarUrl: string | null; school: string; location: string | null; createdAt: string; isYou: boolean }; lines: Line[]; lineCount: number; goingEventIds: string[]; hostedEvents?: Ev[] };
type Tab = PhoneTabId | "search";
type Overlay = null | "schools" | "signin" | "admin" | "profile" | "location" | "finish";
type Theme = "light" | "dark";
type DropCtx = { news?: News | null; event?: Ev | null; parent?: Line | null; addon?: boolean; fork?: Line | null; world?: string };

const API = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/+$/, "");
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const SITE = "https://five.omanano.com";
const TZ = "America/New_York";
const FINISH_SEEN_KEY = "fs_finish_seen";
const TOKEN_KEY = "fs_token", SAVED_KEY = "fs_saved", PENDING_TAP_KEY = "fs_pending_tap", FOLLOW_KEY = "fs_follows", MYSCHOOL_KEY = "fs_myschool", LOC_KEY = "fs_location", THEME_KEY = "fs_theme";
/** Schools that count as local for the current location (set by App, read by matches("near")). */
let LOCAL: Set<string> = new Set();
const CAMPUS_NAMES: Record<string, string> = {};
/** Opens a public @username profile (set by App). Any @handle in the app can call it. */
let PROFILE: (handle: string) => void = () => {};
let OPEN_CHAIN: (rootId: string) => void = () => {};
/** The signed-in handle, kept current by App so share links can say who invited you. */
let ME: string | null = null;
/** The profile view on screen registers its share action here so the sheet header can offer it. */
let PROFILE_SHARE: (() => void) | null = null;
let START_SESSION: (k: "music" | "game") => void = () => {};
/** Tap-In share links live on the site (five.omanano.com/tap/<id>); pages-edge/_worker.js hands crawlers the API Worker's OG card and people the app. */
const TAP_BASE = (process.env.NEXT_PUBLIC_TAP_BASE || SITE).replace(/\/+$/, "");
const tapUrl = (e: Ev, from?: string | null) => TAP_BASE + "/tap/" + encodeURIComponent(e.id) + (from ? "?from=" + encodeURIComponent(from) : "");
/** First dollar amount in a string: "$15 general" -> "15". Free / no price -> "". */
const priceOf = (...parts: (string | null | undefined)[]) => { const m = /\$\s?(\d{1,4}(?:\.\d{1,2})?)(?!\d)/.exec(parts.filter(Boolean).join(" ")); return m && Number(m[1]) > 0 ? m[1].replace(/\.00$/, "") : ""; };

/* ---------------------------------------------------------------- helpers */
const img = (key: string | null, size: "p" | "h" = "p") => (key ? BASE + "/media/fs/" + size + "/" + key + ".jpg" : "");
/** Poster for any event: our resized feed image, or a host-uploaded poster for user-created events. */
const evImg = (e: Ev, size: "p" | "h" = "p") => e.imageUrl || img(e.img, size);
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
/** "Curated for you in [Location]": best upcoming (not yet started) events at the user's campus, its metro and nearby schools. */
function curate(events: Ev[], now: number, loc: string | null | undefined, n = 18): Ev[] {
  if (!loc) return [];
  const local = new Set(localSchools(loc));
  const camp = campusOf(loc);
  const sc = (e: Ev) => score(e) + (e.school === camp ? 2.5 : 0) + (isParty(e) || isWorkshop(e) ? 1.2 : 0) + (isBasketball(e) ? 1 : 0) + ((e.img || e.imageUrl) ? 0.5 : 0);
  // City & off-campus listings include ongoing runs (exhibits, markets, holiday pop-ups) that already started but have not ended.
  const pool = events.filter((e) => local.has(e.school) && endMs(e) > now && (Date.parse(e.start) > now || e.school.endsWith("-city")) && !DULL.test(e.title));
  const ranked = pool.sort((a, b) => sc(b) - sc(a));
  const out = diverse(ranked, n, camp ? 8 : 4);
  // Blend in city & off-campus events so "near you" is never campus-only (about 1 in 3 cards).
  const city = diverse(ranked.filter((e) => e.school.endsWith("-city")), Math.max(2, Math.round(n / 3)), 99);
  if (!city.length) return out;
  const merged: Ev[] = [];
  let ci = 0;
  for (const e of out) {
    if (merged.length >= n) break;
    if (city.includes(e)) continue;
    merged.push(e);
    if (merged.length % 3 === 2 && ci < city.length) merged.push(city[ci++]);
  }
  while (ci < city.length && merged.length < n) merged.push(city[ci++]);
  return merged;
}
/** Local events for "near you" rows: upcoming, plus ongoing city & off-campus runs. */
const nearOk = (e: Ev, now: number) => endMs(e) > now && (Date.parse(e.start) > now || e.school.endsWith("-city"));
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const hashN = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
/** Away games ("Northeastern at Vermont (Men's Basketball)") are played at the other school's venue, so never append the home campus or city. */
const isAway = (e: Ev) => /^[^()]+\s(at|@)\s[^()]+\(/i.test(decode(e.title)) && (Boolean(e.tags?.includes("Sports")) || /\((men|women)['’]s /i.test(decode(e.title)));
/** A venue that already names its real city ("Patrick Gymnasium · Burlington, VT") is used as-is; with no known city we leave it off rather than invent one. */
const venue = (e: Ev, s?: School) => {
  const parts = decode(e.location).split(" · ").map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1 && /,\s*[A-Z]{2}$/.test(parts[parts.length - 1])) return parts.join(", ");
  const first = parts[0] || "";
  if (isAway(e)) return first;
  return [first, s?.city ? s.town : (s?.name ?? "") + ", " + (s?.town ?? "")].filter(Boolean).join(", ");
};

/* Rhode palette: no per-school colours. Every school, avatar and placeholder gets a quiet silver/charcoal tone. */
const GREYS = ["#8d8d8b", "#7b7b79", "#a09f9d", "#6c6c6a", "#94938f", "#85847f"];
let colorMap: Record<string, string> = { other: "#6c6c6a" };
const hue = (id: string) => colorMap[id] || GREYS[hashN(id || "x") % GREYS.length];
/* silver ribbon bow, used on the festive section titles */
const Bow = () => <svg className="bow" viewBox="0 0 28 18" aria-hidden="true"><path d="M14 9c-3-5-8-8-11-6-2.4 1.6-1.2 6.4 2 8 3 1.4 7-.2 9-2zm0 0c3-5 8-8 11-6 2.4 1.6 1.2 6.4-2 8-3 1.4-7-.2-9-2z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><circle cx="14" cy="9" r="2.1" fill="currentColor" /><path d="M13 11l-3 6M15 11l3 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

const pineOk = new Map<string, Promise<boolean>>();
function pineLoads(u: string): Promise<boolean> {
  let p = pineOk.get(u);
  if (!p) { p = new Promise<boolean>((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth > 1); i.onerror = () => res(false); i.src = u; }); pineOk.set(u, p); }
  return p;
}
class ApiError extends Error { constructor(message: string, public status: number, public code?: string, public field?: string) { super(message); } }
async function api<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = "Bearer " + init.token;
  let res: Response;
  try { res = await fetch(API + path, { ...init, headers }); } catch { throw new ApiError("Can’t reach five right now. Check your connection and try again.", 0, "network"); }
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string; field?: string };
  if (!res.ok) throw new ApiError(data.error || "Something went wrong (" + res.status + "). Try again.", res.status, data.code, data.field);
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
  sun: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>,
  moon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>,
  flame: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.5 1.9 1.4 3 2.6 3.6C12 7.4 12.8 5 15 3c.2 3.4 3.5 5.7 3.5 11.1C18.5 18.2 15.9 21 12 21z" /></svg>,
  rooms: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 4 7 20M17 4l-2 16M4.5 9h16M3.5 15h16" /></svg>,
  locate: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.2" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>,
  grid: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" /></svg>,
  cal: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>,
  link: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>,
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
    case "near": return LOCAL.has(e.school);
    case "city": return e.school.endsWith("-city") && (LOCAL.size === 0 || LOCAL.has(e.school));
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
type Room = { id: string; name: string; sub: string; local?: boolean };
/** Rooms, with the user's campus and city/area Room pinned to the top. */
const ROOMS = (my: string | null, sm: Map<string, School>, loc?: string | null): Room[] => {
  const metro = loc ? metroById(loc) ?? metroOf(loc) : my ? metroOf(my) : undefined;
  const local: Room[] = [];
  if (my && sm.get(my)) local.push({ id: "room:campus:" + my, name: "#" + sm.get(my)!.short, sub: "Your campus", local: true });
  if (metro) local.push({ id: metro.room ?? "room:area:" + metro.id.slice(6), name: "#" + metro.short, sub: "Your city · " + metro.name, local: true });
  const base: Room[] = [{ id: "room:city:nyc", name: "#New York", sub: "City" }, { id: "room:city:boston", name: "#Boston", sub: "City" },
    { id: "room:topic:parties", name: "#Parties", sub: "Topic" }, { id: "room:topic:workshops", name: "#Workshops", sub: "Topic" }, { id: "room:topic:basketball", name: "#Basketball", sub: "Topic" }];
  return [...local, ...base.filter((b) => !local.some((l) => l.id === b.id))];
};
/** Default Line world for a user: their campus, or their city if they are not on a campus. */
const homeWorld = (u: User) => {
  if (u.school && u.school !== "other" && u.school !== "local") return u.school;
  const l = u.location || "";
  const m = metroById(l) ?? (l ? metroOf(l) : undefined);
  if (m?.id === "metro:nyc") return "nyc";
  if (m?.id === "metro:boston") return "boston";
  if (m) return m.id.slice(6);
  return "all";
};
const WORLD_LABEL = (w: string, sm: Map<string, School>) => (({ nyc: "New York", boston: "Boston", dc: "DC", providence: "Providence", philly: "Philadelphia", pgh: "Pittsburgh", atl: "Atlanta", nc: "Raleigh-Durham", ct: "Connecticut", ri: "Providence", vt: "Burlington", upstate: "Upstate NY", valley: "Five Colleges", fl: "Tallahassee", local: "East Coast local", parties: "Parties", workshops: "Workshops", basketball: "Basketball", all: "All Worlds" } as Record<string, string>)[w] || sm.get(w)?.short || w);

/* iOS keyboard fix: track the visual viewport so sheets stay pinned to what is actually visible. */
function useVisualViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const upd = () => {
      const h = vv ? vv.height : window.innerHeight;
      const t = vv ? vv.offsetTop : 0;
      root.style.setProperty("--vvh", Math.round(h) + "px");
      root.style.setProperty("--vvt", Math.round(t) + "px");
    };
    upd();
    vv?.addEventListener("resize", upd); vv?.addEventListener("scroll", upd);
    window.addEventListener("resize", upd); window.addEventListener("orientationchange", upd);
    return () => { vv?.removeEventListener("resize", upd); vv?.removeEventListener("scroll", upd); window.removeEventListener("resize", upd); window.removeEventListener("orientationchange", upd); };
  }, []);
}
/* -------------------------------------------------------------- the app */
export default function App() {
  useVisualViewport();
  useEffect(() => watchBrokenImages(), []);
  const [rawFeed, setFeed] = useState<Feed | null>(null);
  const [userEvents, setUserEvents] = useState<Ev[]>([]);
  const loadUserEvents = useCallback(() => { if (API) api<{ events: Ev[] }>("/api/events").then((d) => setUserEvents(d.events || [])).catch(() => {}); }, []);
  useEffect(() => { loadUserEvents(); }, [loadUserEvents]);
  // Live clock: ended events disappear, started events leave Trending, without a reload.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(t); }, []);
  const feed = useMemo<Feed | null>(() => {
    if (!rawFeed) return null;
    const ids = new Set(rawFeed.events.map((e) => e.id));
    const events = [...rawFeed.events, ...userEvents.filter((e) => !ids.has(e.id))].filter((e) => endMs(e) > now).sort((a, b) => a.start.localeCompare(b.start));
    const n = new Map<string, number>();
    for (const e of events) n.set(e.school, (n.get(e.school) ?? 0) + 1);
    const hs: Record<string, number> = {};
    for (const e of events) if (e.school === "harvard" && e.sub) hs[e.sub] = (hs[e.sub] ?? 0) + 1;
    return { ...rawFeed, events, harvardSchools: hs, schools: rawFeed.schools.map((s) => ({ ...s, count: n.get(s.id) ?? 0 })).filter((s) => s.count > 0) };
  }, [rawFeed, userEvents, now]);
  const [err, setErr] = useState("");
  const [filter, setFilterRaw] = useState<string>("all");
  const [board, setBoard] = useState(false);
  const [hsub, setHsub] = useState("all");
  const [tab, setTab] = useState<Tab>("wine");
  const [wineView, setWineView] = useState<"for" | "top10">("for");
  const [lineRoom, setLineRoom] = useState<LineRoom>("lines");
  const [linePeer, setLinePeer] = useState<string | null>(null);
  const [lineFocus, setLineFocus] = useState<string | null>(null);
  const [invite, setInvite] = useState<InviteSpec | null>(null);
  const [chainOpen, setChainOpen] = useState<string | null>(null);
  const [sessionKind, setSessionKind] = useState<null | "music" | "game">(null);
  const [cartScope, setCartScope] = useState<Ev | null | undefined>(undefined);
  const [settings, setSettings] = useState(false);
  const [open, setOpen] = useState<Ev | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [drop, setDrop] = useState<DropCtx | null>(null);
  const [chainRoot, setChainRoot] = useState<Line | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const cart = useCart(token);
  const [user, setUser] = useState<User | null>(null);
  // five Wrapped (December/January): the Line banner and the loader every entry point shares
  const [wrSeason, setWrSeason] = useState<number | null>(null), [wrHide, setWrHide] = useState(false);
  useEffect(() => { setWrSeason(wrappedSeason()); try { setWrHide(sessionStorage.getItem("fs_wr_hide") === "1"); } catch {} }, []);
  const wrLoad = useCallback((year: number) => api<WrappedApi>("/api/wrapped?year=" + year + "&tz=" + new Date().getTimezoneOffset(), { token }), [token]);
  const wrResolve = useCallback((id: string): EventInfo | null => {
    const e = rawFeed?.events.find((x) => x.id === id) ?? userEvents.find((x) => x.id === id); // the full feed, not the upcoming-only one: tap ins are mostly past events
    if (!e) return null;
    return { title: decode(e.title), imageUrl: evImg(e) || null, venue: decode(e.location).split(" · ")[0].trim() || null, startMs: Date.parse(e.start) || null };
  }, [rawFeed, userEvents]);
  const [going, setGoing] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [follows, setFollows] = useState<Follows>(new Set());
  const [mySchoolLocal, setMySchoolLocal] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [scrolled, setScrolled] = useState(false);
  /* Pine dock icon: up to three real tiles, newest first, verified to load. Order: things you engaged with (/api/me/pine-recent: follows, replies, likes, saves, Tap Ins), people you follow, your own photo, then real fill: event previews and photos of real accounts from the public Line feed and the events feed. Signed out gets the public fill (event previews first). Never a placeholder face; the drawn glyph only shows when nothing real loads. */
  const [lineTick, setLineTick] = useState(0);
  const [pineItems, setPineItems] = useState<{ key: string; imageUrl: string | null; eventId: string | null }[]>([]);
  const [pineFollowing, setPineFollowing] = useState<string[]>([]);
  const [pinePub, setPinePub] = useState<{ events: string[]; people: string[] }>({ events: [], people: [] });
  const [pineTiles, setPineTiles] = useState<string[]>([]);
  useEffect(() => { try { const t = JSON.parse(localStorage.getItem("fs_pine_tiles") || "[]"); if (Array.isArray(t)) setPineTiles((old) => (old.length ? old : t.slice(0, 3))); } catch {} }, []);
  const pineCands = useMemo(() => {
    const evs = new Map<string, Ev>(); for (const e of [...(rawFeed?.events ?? []), ...userEvents]) evs.set(e.id, e);
    const out: string[] = [];
    const add = (u?: string | null) => { if (u && !out.includes(u)) out.push(u); };
    for (const it of pineItems) { const ev = it.eventId ? evs.get(it.eventId) : undefined; add(it.imageUrl || (ev ? evImg(ev) : null)); }
    for (const u of pineFollowing) add(u);
    add(user?.avatarUrl);   /* sparse engagement: your own photo comes first in the fill (it wears Mine's ring in the dock) */
    const feedImgs = (rawFeed?.events ?? []).filter((e) => e.img).slice(0, 24).map((e) => evImg(e));
    for (const u of [...pinePub.events, ...feedImgs]) add(u);
    for (const u of pinePub.people) add(u);
    return out.slice(0, 40);
  }, [pineItems, pineFollowing, pinePub, rawFeed, userEvents, user?.avatarUrl]);
  useEffect(() => {
    if (!API) return;
    api<{ lines: Line[] }>("/api/line?scope=all&limit=100").then((d) => {
      const ev: string[] = [], pe: string[] = [];
      for (const l of d.lines) { if (l.imageUrl && !ev.includes(l.imageUrl)) ev.push(l.imageUrl); if (l.avatarUrl && !pe.includes(l.avatarUrl)) pe.push(l.avatarUrl); }
      setPinePub({ events: ev, people: pe });
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!API || !token) { setPineFollowing([]); return; }
    api<{ people: PeopleRow[] }>("/api/me/following", { token }).then((d) => setPineFollowing(d.people.map((p) => p.avatarUrl).filter((u): u is string => !!u))).catch(() => {});
  }, [token, lineTick]);
  const pineKey = pineCands.join("|");
  useEffect(() => {
    if (!pineCands.length) return;
    let live = true;
    Promise.all(pineCands.map((u) => pineLoads(u))).then((ok) => {
      if (!live) return;
      const good = pineCands.filter((_, i) => ok[i]).slice(0, 3);
      setPineTiles((old) => (old.join("|") === good.join("|") ? old : good));
      try { localStorage.setItem("fs_pine_tiles", JSON.stringify(good)); } catch {}
    });
    return () => { live = false; };
  }, [pineKey]);
  useEffect(() => {
    if (!API || !token) { setPineItems([]); return; }
    api<{ items: { key: string; imageUrl: string | null; eventId: string | null }[] }>("/api/me/pine-recent", { token }).then((d) => setPineItems(d.items || [])).catch(() => {});
  }, [token, lineTick, going.size, saved.size]);
  const [theme, setThemeRaw] = useState<Theme>("dark");
  const [guestLoc, setGuestLoc] = useState<string | null>(null);
  const [news, setNews] = useState<News[]>([]);
  const dineDir = useDineDir();
  const [tap, setTap] = useState<{ ev: Ev; from: string | null } | null>(null);
  const [shareEv, setShareEv] = useState<Ev | null>(null);
  const [profile, setProfile] = useState<string | null>(null);
  const [signinNote, setSigninNote] = useState("");
  const [creating, setCreating] = useState(false);
  PROFILE = (h: string) => { const v = h.replace(/^@/, "").toLowerCase(); if (v) { setProfile(v); tel("profile_view", { value: v }); } };
  ME = user?.username || null;
  useEffect(() => {
    const t = document.documentElement.getAttribute("data-esi-theme");
    setThemeRaw(t === "light" ? "light" : "dark");
    const saved = localStorage.getItem(THEME_KEY);
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onOs = () => { if (!localStorage.getItem(THEME_KEY)) { const v: Theme = mq.matches ? "light" : "dark"; document.documentElement.setAttribute("data-esi-theme", v); setThemeRaw(v); } };
    if (!saved) onOs();
    mq.addEventListener("change", onOs);
    return () => mq.removeEventListener("change", onOs);
  }, []);
  const setTheme = useCallback((t: Theme) => { localStorage.setItem(THEME_KEY, t); document.documentElement.setAttribute("data-esi-theme", t); setThemeRaw(t); }, []);
  const afterSignIn = useRef<null | (() => void)>(null);
  telToken = token;

  useEffect(() => {
    fetch(BASE + "/data/v1/feed.json").then((r) => r.json()).then((f: Feed) => { setFeed(f); }).catch(() => setErr("Couldn't load events. Pull to refresh."));
    fetch(BASE + "/data/v1/campus-news.json").then((r) => r.json()).then((d: { items: News[] }) => setNews(d.items || [])).catch(() => {});
    try { setSaved(new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"))); } catch {}
    try { setFollows(new Set(JSON.parse(localStorage.getItem(FOLLOW_KEY) || "[]"))); } catch {}
    setMySchoolLocal(localStorage.getItem(MYSCHOOL_KEY));
    setGuestLoc(localStorage.getItem(LOC_KEY));
    const t = localStorage.getItem(TOKEN_KEY);
    if (t && API) {
      setToken(t);
      const restore = (n: number) => api<{ user: User; going: string[] }>("/api/auth/me", { token: t }).then((d) => {
        setUser(d.user); setGoing(new Set(d.going));
        let seen = false; try { seen = sessionStorage.getItem(FINISH_SEEN_KEY) === "1"; } catch {}
        if (d.user.needsProfile && !seen) setOverlay((o) => o ?? "finish");
      }).catch((x: ApiError) => {
        // Only a 401 means the session is gone. A dropped connection or a 5xx must not sign you out: try again a few times.
        if (x.status === 401) { localStorage.removeItem(TOKEN_KEY); setToken(null); }
        else if (n < 4) window.setTimeout(() => restore(n + 1), 2500 * (n + 1));
      });
      restore(0);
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
    const tq = q.get("tap"); if (tq) { const hit = feed.events.find((x) => x.id === tq); const fr = (q.get("from") || "").replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 20); if (hit) { setTap({ ev: hit, from: fr || null }); tel("tap_open", { targetId: hit.id, value: fr }); } }
    const fromQ = (q.get("from") || "").replace(/^@+/, "").toLowerCase() || null;
    const prq = (q.get("profile") || "").replace(/^@+/, "").toLowerCase(); if (/^[a-z0-9_.]{1,40}$/.test(prq)) PROFILE(prq);
    const pq = q.get("u"); if (pq) setInvite({ kind: "profile", id: pq.replace(/^@/, "").toLowerCase(), from: fromQ });
    const plq = q.get("place"); if (plq) { const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(q.get("ll") || ""); setInvite({ kind: "place", from: fromQ, place: { name: plq.slice(0, 80), ll: m ? [Number(m[1]), Number(m[2])] : null, type: (q.get("t") || "").slice(0, 40), address: (q.get("a") || "").slice(0, 120) } }); setTab("dine"); }
    if (q.get("signin")) setOverlay("signin");
    const t = q.get("tab"); const tm: Record<string, Tab> = { line: "line", search: "search", my: "mine", account: "mine", mine: "mine", trending: "wine", rooms: "pine", pine: "pine", dine: "dine", wine: "wine", home: "wine" }; if (t && tm[t]) setTab(tm[t]);
    const lq2 = q.get("line"); if (lq2 && /^[A-Za-z0-9_-]{1,64}$/.test(lq2)) { setTab("line"); setLineFocus(lq2); setInvite({ kind: "line", id: lq2, from: fromQ }); }
    const th = q.get("theme"); if (th === "light" || th === "dark") setTheme(th);
    const lq = q.get("loc"); if (lq && (CAMPUS[lq] || metroById(lq))) { setGuestLoc(lq); localStorage.setItem(LOC_KEY, lq); }
    if (q.get("board")) setBoard(true);
  }, [feed]);

  const anySheet = Boolean(open || overlay || drop || chainRoot || tap || shareEv || profile || creating || sessionKind || cartScope !== undefined || settings);
  useEffect(() => {
    if (!anySheet) return;
    // Lock the page behind the sheet (iOS Safari still pans otherwise when the keyboard opens).
    const y = window.scrollY, b = document.body, h = document.documentElement;
    const prev = { pos: b.style.position, top: b.style.top, width: b.style.width, ov: b.style.overflow, hov: h.style.overflow };
    b.style.position = "fixed"; b.style.top = -y + "px"; b.style.width = "100%"; b.style.overflow = "hidden"; h.style.overflow = "hidden";
    h.classList.add("sheet-open");
    return () => { b.style.position = prev.pos; b.style.top = prev.top; b.style.width = prev.width; b.style.overflow = prev.ov; h.style.overflow = prev.hov; h.classList.remove("sheet-open"); window.scrollTo(0, y); };
  }, [anySheet]);

  const flash = useCallback((m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); }, []);
  const schoolMap = useMemo(() => new Map((feed?.schools ?? []).map((s) => [s.id, s])), [feed]);
  const userSchool = user?.school && user.school !== "other" && user.school !== "local" ? user.school : mySchoolLocal;
  /** Where the user is: signup location, else a guest pick, else their school. */
  const loc = (user?.location || guestLoc || userSchool || null) as string | null;
  const mySchool = userSchool ?? campusOf(loc);
  LOCAL = useMemo(() => new Set(localSchools(loc)), [loc]);
  const locName = loc ? locLabel(loc, (id) => schoolMap.get(id)?.name ?? CAMPUS_NAMES[id]) : "";
  const locShort = loc ? locLabel(loc, (id) => schoolMap.get(id)?.short ?? CAMPUS_NAMES[id], true) : "";
  const placeLocation = useCallback(async (l: string, close: boolean) => {
    localStorage.setItem(LOC_KEY, l); setGuestLoc(l); if (close) setOverlay(null);
    const label = locLabel(l, (id) => schoolMap.get(id)?.short ?? CAMPUS_NAMES[id], true);
    if (token && user) {
      try { const r = await api<{ user: User }>("/api/auth/profile", { method: "PATCH", token, body: JSON.stringify({ location: l }) }); setUser(r.user); } catch (x) { flash((x as Error).message); return; }
    }
    flash("Curating for " + label);
    tel("filter", { filter: "location:" + l });
  }, [token, user, schoolMap, flash]);
  const setLocation = useCallback((l: string) => placeLocation(l, true), [placeLocation]);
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
    setToken(t); setUser(u); setGoing(new Set(g)); setOverlay(u.needsProfile ? "finish" : null);
    if (u.school && u.school !== "other") {
      localStorage.setItem(MYSCHOOL_KEY, u.school); setMySchoolLocal(u.school);
      setFollows((cur) => { if (cur.has("school:" + u.school)) return cur; const n = new Set(cur); n.add("school:" + u.school); localStorage.setItem(FOLLOW_KEY, JSON.stringify([...n])); return n; });
    }
    flash("Welcome, " + u.name.split(" ")[0] + "!");
    // Someone who still owes birthday or sex sees "finish your profile" first; the action they came for runs right after it closes.
    if (u.needsProfile) return;
    const next = afterSignIn.current; afterSignIn.current = null;
    if (next) { try { localStorage.removeItem(PENDING_TAP_KEY); } catch {} window.setTimeout(next, 50); }
  }, [flash]);
  const closeFinish = useCallback(() => {
    try { sessionStorage.setItem(FINISH_SEEN_KEY, "1"); } catch {}
    setOverlay(null);
    const next = afterSignIn.current; afterSignIn.current = null;
    if (next) { try { localStorage.removeItem(PENDING_TAP_KEY); } catch {} window.setTimeout(next, 50); }
  }, []);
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

  const share = useCallback((e: Ev) => { setShareEv(e); tel("share_open", { targetId: e.id, title: e.title }); }, []);
  /** Tap In = RSVP Going. Signed out: sign up / in first, then the RSVP completes on its own. */
  const tapIn = useCallback(async (e: Ev) => {
    if (!token) {
      // Survives a reload inside an in-app browser: the event id (and the from handle) are also kept in the URL as ?tap=&from=.
      try { localStorage.setItem(PENDING_TAP_KEY, JSON.stringify({ id: e.id, from: new URLSearchParams(window.location.search).get("from") || "", at: Date.now() })); } catch {}
      setSigninNote("Sign up to tap in to " + e.title); requireSignIn(() => tapInRef.current?.(e)); return;
    }
    try { localStorage.removeItem(PENDING_TAP_KEY); } catch {}
    if (going.has(e.id)) return;
    const r = await toggleGoing(e);
    if (r) { flash("You’re in 🎉"); tel("tap_in", { targetId: e.id, title: e.title, value: new URLSearchParams(window.location.search).get("from") || undefined }); }
  }, [token, going, toggleGoing, requireSignIn, flash]);
  const tapInRef = useRef(tapIn);
  tapInRef.current = tapIn;
  const openEvent = useCallback((e: Ev) => { setOpen(e); tel("event_view", { targetId: e.id, title: e.title, school: e.school }); }, []);
  useEffect(() => {
    if (!token || !user || !feed) return;
    let raw: string | null = null;
    try { raw = localStorage.getItem(PENDING_TAP_KEY); } catch {}
    if (!raw) return;
    try {
      localStorage.removeItem(PENDING_TAP_KEY);
      const p = JSON.parse(raw) as { id: string; from: string; at: number };
      const hit = Date.now() - p.at < 36e5 ? feed.events.find((x) => x.id === p.id) : null;
      if (hit) { setTap({ ev: hit, from: p.from || null }); window.setTimeout(() => tapInRef.current?.(hit), 400); }
    } catch {}
  }, [token, user, feed]);
  const startDrop = useCallback((ctx: DropCtx) => { if (!token) { requireSignIn(() => setDrop(ctx)); return; } setDrop(ctx); }, [token, requireSignIn]);

  const tapSheet = (e: Ev) => { setTap({ ev: e, from: null }); tel("tap_open", { targetId: e.id, title: e.title }); };
  const openLine = (e: Ev) => { setTap(null); startDrop({ event: e, world: e.school }); tel("drop_to_line", { targetId: e.id }); };

  const lineEnv: LineEnv = useMemo(() => ({
    api, token, me: user ? { id: user.id, username: user.username, name: user.name, avatarUrl: user.avatarUrl } : null,
    signIn: () => requireSignIn(), flash, site: SITE,
    event: (id: string) => { const e = feed?.events.find((x) => x.id === id); return e ? { id: e.id, title: decode(e.title), when: badge(e), img: evImg(e) || null } : null; },
    searchEvents: (qq: string) => (feed?.events ?? []).filter((e) => decode(e.title).toLowerCase().includes(qq.trim().toLowerCase()) && endMs(e) > Date.now()).slice(0, 6).map((e) => ({ id: e.id, title: decode(e.title), when: badge(e), img: evImg(e) || null })),
    openEvent: (id: string) => { const e = feed?.events.find((x) => x.id === id); if (e) openEvent(e); },
    shrink: (f: File) => shrink(f, 720, 100000), onProfile: (h: string) => PROFILE(h),
  }), [token, user, feed, flash, requireSignIn, openEvent]);
  const dineSignIn = useCallback((note?: string) => { if (note) setSigninNote(note); requireSignIn(); }, [requireSignIn]);
  ORDER_FOR = (e) => { if (!token) { requireSignIn(() => setCartScope(e)); return; } setCartScope(e); };
  OPEN_CHAIN = (id) => { setOpen(null); setChainOpen(id); setLineRoom("inbox"); setLinePeer(null); setTab("line"); window.scrollTo(0, 0); };
  START_SESSION = (k) => { if (!token) { requireSignIn(() => setSessionKind(k)); return; } setSessionKind(k); };
  if (!feed) {
    return (<div className="app"><TopBar scrolled={false} user={null} theme={theme} onTheme={() => setTheme(theme === "dark" ? "light" : "dark")} locShort="" onLocation={() => {}} onSearch={() => {}} onAccount={() => requireSignIn()} /><div className="boot">{err ? <div className="boot-err"><p>{err}</p><button className="auth-pill ghost" onClick={() => window.location.reload()}>Try again</button></div> : <div className="spinner" />}</div>
      {/* Signing in must not depend on the event feed loading. */}
      {overlay === "signin" && <SignIn schools={[]} initialLoc={guestLoc} note={signinNote} onClose={() => { afterSignIn.current = null; setSigninNote(""); setOverlay(null); }} onDone={(t, u, g) => { setSigninNote(""); signedIn(t, u, g); }} />}
    </div>);
  }
  const startCreate = () => { if (!token) { requireSignIn(() => setCreating(true)); return; } setCreating(true); };
  const ctx: Ctx = { onEventsChanged: loadUserEvents, news, feed, now, schoolMap, open: openEvent, going, saved, follows, toggleFollow, toggleSave, loc, locName, locShort, toggleGoing, tapIn, tapSheet, openLine, share };

  const segEl = (<div className="five-wine-seg" role="tablist" aria-label="Dine views"><button role="tab" aria-selected={wineView === "for"} className={wineView === "for" ? "on" : ""} onClick={() => setWineView("for")}>For you</button><button role="tab" aria-selected={wineView === "top10"} className={wineView === "top10" ? "on" : ""} onClick={() => setWineView("top10")}>Top 10</button></div>);
  return (
    <div className="app">
      {(tab === "search" || (tab === "wine" && dineDir === "old")) && <TopBar brand={tab === "wine"} onShare={tab === "wine" ? () => sharePage("wine", SITE, user?.username) : undefined} overlay={tab === "wine" && wineView === "for"} scrolled={scrolled || tab !== "wine" || wineView !== "for"} user={user} theme={theme} onTheme={() => setTheme(theme === "dark" ? "light" : "dark")} locShort={locShort} onLocation={() => setOverlay("location")}
        onSearch={() => { setTab("search"); window.scrollTo(0, 0); }} onAccount={() => { setTab("mine"); window.scrollTo(0, 0); }} />}
      {tab === "wine" && dineDir !== "old" && <DineScreen dir={dineDir} api={{ ctx: ctx as never, signedIn: Boolean(token), flash, token, lineEnv, signIn: dineSignIn }} />}
      {tab === "wine" && dineDir === "old" && (<>
        {wineView !== "for" && segEl}
        {wineView === "for" ? <Home lead={segEl} ctx={ctx} filter={filter} setFilter={setFilter} board={board} setBoard={setBoard} hsub={hsub} setHsub={setHsub} user={user} mySchool={mySchool} openSchools={() => setOverlay("schools")} toggleGoing={toggleGoing} onLocation={() => setOverlay("location")} />
          : <Top10View ctx={ctx} onLocation={() => setOverlay("location")} />}
      </>)}
      {tab === "line" && wrSeason != null && user && token && !wrHide && <WrappedBanner year={wrSeason} onOpen={() => openWrapped(wrSeason)} onDismiss={() => { try { sessionStorage.setItem("fs_wr_hide", "1"); } catch {} setWrHide(true); }} />}
      {tab === "line" && <LineSurface env={lineEnv} room={lineRoom} setRoom={setLineRoom} peer={linePeer} setPeer={setLinePeer} focusId={lineFocus} refreshKey={lineTick} bump={() => setLineTick((t) => t + 1)} openChainId={chainOpen} />}
      {tab === "pine" && <PineView ctx={ctx} env={lineEnv} user={user} token={token} mySchool={mySchool} onSignIn={() => requireSignIn()} onLocation={() => setOverlay("location")} />}
      {tab === "dine" && <DineView ctx={ctx} user={user} token={token} cart={cart} onSignIn={() => requireSignIn()} onLocation={() => setOverlay("location")} openCart={(e) => ORDER_FOR(e)} flash={flash} />}
      {tab === "search" && <SearchView ctx={ctx} />}
      {tab === "mine" && <MineView ctx={ctx} env={lineEnv} user={user} token={token} tick={lineTick} onSignIn={() => requireSignIn()} onDrop={startDrop} onSettings={() => setSettings(true)} onEdit={() => setOverlay("profile")} onCreateEvent={startCreate} onSession={(k) => START_SESSION(k)} onLine={() => { setLineRoom("yours"); setLinePeer(null); setTab("line"); window.scrollTo(0, 0); }} />}
      <PhoneTabs active={tab === "search" ? "wine" : tab} onSelect={(id) => { setTab(id); if (id === "line" && tab !== "line") { setChainOpen(null); } window.scrollTo(0, 0); }} avatarUrl={user?.avatarUrl || null} pineTiles={pineTiles} dot={going.size + saved.size > 0 ? "dine" : null} />

      {tap && <TapInSheet key={"tap" + tap.ev.id} ev={tap.ev} from={tap.from} ctx={ctx} token={token} user={user} isGoing={going.has(tap.ev.id)} onTapIn={tapIn} onClose={() => setTap(null)} onShare={share}
        onOpenLine={() => openLine(tap.ev)} onDetails={() => { const e = tap.ev; setTap(null); openEvent(e); }} />}
      {open && (
        <Detail key={open.id} ctx={ctx} ev={open} school={schoolMap.get(open.school)} schools={schoolMap} token={token} user={user} isGoing={going.has(open.id)} isSaved={saved.has(open.id)}
          onClose={() => setOpen(null)} onGoing={toggleGoing} onSave={toggleSave} onShare={share} onSignIn={requireSignIn} flash={flash} onDrop={(e) => { setOpen(null); startDrop({ event: e, world: e.school }); tel("drop_to_line", { targetId: e.id }); }} />
      )}
      {overlay === "schools" && <SchoolPicker feed={feed} filter={filter} follows={follows} onFollow={toggleFollow} onPick={(f) => { setFilter(f); setTab("wine"); setOverlay(null); }} onClose={() => setOverlay(null)} />}
      {overlay === "location" && <LocationPicker schools={feed.schools} value={loc} onClose={() => setOverlay(null)} onPick={setLocation} onPlace={(l) => { void placeLocation(l, false); }} suggest={!user} />}
      {overlay === "signin" && <SignIn schools={feed.schools} initialLoc={guestLoc} note={signinNote} onClose={() => { afterSignIn.current = null; setSigninNote(""); setOverlay(null); }} onDone={(t, u, g) => { setSigninNote(""); signedIn(t, u, g); }} />}
      {overlay === "finish" && user && token && <FinishProfile user={user} token={token} onDone={(u) => { setUser(u); closeFinish(); }} onLater={closeFinish} onSignOut={() => { setOverlay(null); void signOut(); }} />}
      {overlay === "profile" && user && token && <ProfileEdit user={user} token={token} schools={feed.schools} onClose={() => setOverlay(null)} onSaved={(u) => { setUser(u); setOverlay(null); flash("Profile updated"); }} />}
      {overlay === "admin" && user?.isAdmin && token && <AdminDash token={token} schools={schoolMap} events={feed.events} onClose={() => setOverlay(null)} />}
      {drop && token && user && <DropSheet ctx={drop} token={token} user={user} feed={feed} schoolMap={schoolMap} onClose={() => setDrop(null)} onDone={() => { setDrop(null); setLineTick((t) => t + 1); setTab("line"); setLineRoom("lines"); flash("Dropped on the Line"); }} />}
      {chainRoot && <ChainView root={chainRoot} token={token} user={user} feed={feed} schoolMap={schoolMap} onClose={() => setChainRoot(null)} onDrop={startDrop} onOpenEvent={openEvent} tick={lineTick} />}
      {shareEv && <TapShareOpen key={shareEv.id + ":" + Date.now()} ev={shareEv} user={user} school={schoolMap.get(shareEv.school)} onDone={() => setShareEv(null)} />}
      <WrappedHost enabled={Boolean(user && token)} load={wrLoad} resolve={wrResolve} shareUrl={user?.username ? shareProfileUrl(SITE, user.username) : null} />
      <ShareHost flash={flash} onChannel={(k, c) => tel("share", { value: k + ":" + c })} />
      {invite && <InviteLanding spec={invite} env={lineEnv} requireSignIn={requireSignIn} onClose={() => { setInvite(null); try { window.history.replaceState(null, "", window.location.pathname); } catch {} }} onOpenChain={(id) => OPEN_CHAIN(id)} onOpenProfile={(h) => PROFILE(h)} onOpenWine={() => { setTab("dine"); window.scrollTo(0, 0); }} />}
      {profile && <ProfileSheet key={profile} handle={profile} ctx={{ ...ctx, open: (e: Ev) => { setProfile(null); setTap(null); openEvent(e); } }} token={token} user={user} onClose={() => setProfile(null)} onEdit={() => { setProfile(null); setOverlay("profile"); }} onCreate={() => { setProfile(null); startCreate(); }} />}
      {creating && token && user && <CreateEventSheet schools={feed.schools} user={user} token={token} onClose={() => setCreating(false)} onCreated={(e) => { setCreating(false); setUserEvents((u) => [e, ...u.filter((x) => x.id !== e.id)]); flash("Event created · share your Tap In link"); openEvent(e); }} />}
      {sessionKind && token && user && <SessionSheet user={user} token={token} initial={sessionKind} onClose={() => setSessionKind(null)} onCreated={(e) => { setSessionKind(null); setUserEvents((u) => [e, ...u.filter((x) => x.id !== e.id)]); flash("You're in · your Chain is ready"); setTab("wine"); setWineView("for"); openEvent(e); }} />}
      {cartScope !== undefined && <CartSheet cart={cart} ctx={ctx} scope={cartScope} userLL={centerOf(loc)} address={cartScope ? venue(cartScope, schoolMap.get(cartScope.school)) : locName} token={token} flash={flash} onClose={() => setCartScope(undefined)} />}
      {settings && <div className="sheet-back" onClick={() => setSettings(false)}><div className="sheet" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}><FiveBar className="fs-bar--sheet" left={<button className="link" onClick={() => setSettings(false)}>Done</button>} center={<b className="drop-title">Settings and activity</b>} />
        {user && <><h2 className="page-h five-act-h">Your activity</h2><ul className="five-opts five-act">
          <li><button onClick={() => { setSettings(false); setLineRoom("yours"); setLinePeer(null); setTab("line"); window.scrollTo(0, 0); }}><span className="five-opt-ic">{I.line}</span><span className="five-opt-tx"><b>Your Lines</b><small>Everything you dropped, plus your Saved tab</small></span><i>›</i></button></li>
          <li><button onClick={() => { setSettings(false); setLineRoom("yours"); setLinePeer(null); setTab("line"); window.scrollTo(0, 0); }}><span className="five-opt-ic">{I.bookmark}</span><span className="five-opt-tx"><b>Saved</b><small>{saved.size} saved event{saved.size === 1 ? "" : "s"} · bookmarked Lines</small></span><i>›</i></button></li>
          <li><button onClick={() => { setSettings(false); setTab("wine"); window.scrollTo(0, 0); }}><span className="five-opt-ic">{I.check}</span><span className="five-opt-tx"><b>Going</b><small>{going.size} event{going.size === 1 ? "" : "s"} you tapped in to</small></span><i>›</i></button></li>
          <li><button onClick={() => { setSettings(false); setOverlay("profile"); }}><span className="five-opt-ic">{I.user}</span><span className="five-opt-tx"><b>Edit profile</b><small>@username, photo and bio</small></span><i>›</i></button></li>
        </ul></>}
        <Account compact ctx={ctx} user={user} goingCount={going.size} savedCount={saved.size} mySchool={mySchool} theme={theme} onTheme={setTheme} onLocation={() => { setSettings(false); setOverlay("location"); }} onSignIn={() => { setSettings(false); setOverlay("signin"); }} onSignOut={() => { setSettings(false); void signOut(); }} onEdit={() => { setSettings(false); setOverlay("profile"); }} onAdmin={() => { setSettings(false); setOverlay("admin"); }}
          onPickSchool={(s) => { localStorage.setItem(MYSCHOOL_KEY, s); setMySchoolLocal(s); flash("Home now trends " + (schoolMap.get(s)?.short ?? s)); }} /></div></div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

type Ctx = { onEventsChanged?: () => void; news?: News[]; feed: Feed; now: number; schoolMap: Map<string, School>; open: (e: Ev) => void; going: Set<string>; saved: Set<string>; follows: Follows; toggleFollow: (k: string, label?: string) => void; toggleSave: (e: Ev) => void;
  loc?: string | null; locName?: string; locShort?: string; toggleGoing?: (e: Ev) => Promise<Social | null>;
  tapIn?: (e: Ev) => void; tapSheet?: (e: Ev) => void; openLine?: (e: Ev) => void; share?: (e: Ev) => void };

function Avatar({ p, cls = "face" }: { p: Person | User; cls?: string }) {
  return <img className={cls + " has-img"} src={p.avatarUrl || defAv(p.name)} alt="" />;
}
function FollowBtn({ on, onClick, small }: { on: boolean; onClick: () => void; small?: boolean }) {
  return <button className={"follow" + (on ? " on" : "") + (small ? " sm" : "")} onClick={(e) => { e.stopPropagation(); onClick(); }}>{on ? <>{I.check} Following</> : <>{I.plus} Follow</>}</button>;
}

/* ---------------------------------------------------------------- top bar */
function TopBar({ scrolled: _scrolled, overlay, brand = false, user, theme, onTheme, onSearch, onAccount, onShare }: { onShare?: () => void; scrolled: boolean; overlay?: boolean; brand?: boolean; user: User | null; theme: Theme; onTheme: () => void; locShort?: string; onLocation?: () => void; onSearch: () => void; onAccount: () => void }) {
  return (
    <FiveBar className="fs-bar--ig"
      center={brand ? <BrandLink /> : null}
      right={<>
        {onShare && <ShareIconButton label="Share Dine" onClick={onShare} />}
        <button className="icon-btn" onClick={onTheme} aria-label={theme === "dark" ? "Switch to Light" : "Switch to Dark"} title={theme === "dark" ? "Light" : "Dark"}>{theme === "dark" ? I.sun : I.moon}</button>
        <button className="icon-btn" onClick={onSearch} aria-label="Search">{I.search}</button>
        {user ? <button className="avatar-pill" onClick={onAccount} aria-label="Account"><Avatar p={user} cls="av" /></button> : <button className="signin-pill" onClick={onAccount}>Sign in</button>}
      </>} />
  );
}

/* ------------------------------------------------------------------- home */
function Home({ lead, ctx, filter, setFilter, board, setBoard, hsub, setHsub, user, mySchool, openSchools, toggleGoing, onLocation }: {
  lead?: React.ReactNode; ctx: Ctx; filter: string; setFilter: (f: string) => void; board: boolean; setBoard: (b: boolean) => void; hsub: string; setHsub: (s: string) => void; user: User | null; mySchool: string | null;
  openSchools: () => void; toggleGoing: (e: Ev) => Promise<Social | null>; onLocation: () => void;
}) {
  const { feed, schoolMap, follows, now } = ctx;
  const sessEvents = useMemo(() => feed.events.filter((e) => e.tapin && endMs(e) > now), [feed, now]);
  const { map: sessAct } = useActivity(sessEvents.map((e) => e.id), ctx.going);
  const sessions = useMemo(() => [...sessEvents].sort((a, b) => (sessAct[b.id]?.going ?? 0) - (sessAct[a.id]?.going ?? 0) || Date.parse(a.start) - Date.parse(b.start)), [sessEvents, sessAct]);
  const single = schoolMap.get(filter) ?? null;
  // Trending only shows events that have not started (and so have not ended) yet.
  const fresh = (e: Ev) => Date.parse(e.start) > now && endMs(e) > now;
  const pool = useMemo(() => (filter === "all" ? feed.events : feed.events.filter((e) => matches(filter, e, schoolMap, follows))), [feed, filter, schoolMap, follows]);
  const ranked = useMemo(() => byScore(pool), [pool]);
  useEffect(() => { setPageItems("wine", ranked.slice(0, 12).map((e) => ({ imageUrl: evImg(e, "h") || null, label: decode(e.title), sub: badge(e) }))); }, [ranked]);
  const netflix = filter === "all" && !board;
  const [heroChip, setHeroChip] = useState("all");
  const showHarvardBar = filter === "harvard" || (filter === "all" && mySchool === "harvard");
  const subs = HARVARD_ORDER.filter((k) => (feed.harvardSchools[k] ?? 0) > 0);
  const harvardEvents = useMemo(() => feed.events.filter((e) => e.school === "harvard"), [feed]);
  const subRows = subs.map((k) => [k, byScore(harvardEvents.filter((e) => e.sub === k))] as const).filter(([, l]) => l.length >= 1);

  const strip = [...feed.schools].sort((a, b) => Number(follows.has("school:" + b.id)) - Number(follows.has("school:" + a.id)) || b.count - a.count);
  const pills = (
    <>
      <div className="pills" role="tablist" aria-label="Filter">
        {filter !== "all" && <button className="pill x" onClick={() => setFilter("all")} aria-label="Clear filter">{I.close}</button>}
        {ctx.loc && <button className={"pill near" + (filter === "near" ? " on" : "")} onClick={() => setFilter("near")}>{I.pin} Events Near You</button>}
        <button className={"pill city" + (filter === "city" ? " on" : "")} onClick={() => setFilter("city")}>City &amp; Off-Campus</button>
        {FILTERS.map(([id, label]) => (
          <button key={id} className={"pill" + (filter === id ? " on" : "") + (id === "basketball" ? " hoop" : "")} onClick={() => setFilter(id)}>{id === "following" && follows.size > 0 ? label + " · " + follows.size : label}</button>
        ))}
        <button className={"pill" + (single ? " on" : "")} onClick={openSchools}>{single ? single.short : "Schools"} {I.chev}</button>
      </div>
      {!netflix && <div className="viewbar">
        <div className="school-strip" aria-label="Schools">
          {strip.map((s) => (
            <button key={s.id} className={"spill" + (filter === s.id ? " on" : "")} onClick={() => setFilter(filter === s.id ? "all" : s.id)}>
              <i style={{ background: hue(s.id) }} />{s.short}<b>{s.count}</b>{follows.has("school:" + s.id) && <em>★</em>}
            </button>
          ))}
        </div>
        <button className={"viewtoggle" + (board ? " on" : "")} onClick={() => { setBoard(!board); tel("board_view", { value: board ? "rows" : "board" }); }} aria-label={board ? "Row view" : "Board view"}>{board ? I.rows : I.board}<span>{board ? "Rows" : "Board"}</span></button>
      </div>}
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
    const title = single ? single.name : filter === "near" ? "Events Near You" + (ctx.locShort ? " · " + ctx.locShort : "") : filter === "city" ? "City & Off-Campus" + (ctx.locShort && LOCAL.size ? " · " + ctx.locShort : "") : FILTER_NAMES[filter] || "Board";
    const list = filter === "harvard" && hsub !== "all" ? ranked.filter((e) => e.sub === hsub) : ranked;
    const followKey = single ? "school:" + single.id : filter === "basketball" ? "basketball" : null;
    const sorted = filter === "basketball" ? [...list].sort((a, b) => Date.parse(a.start) - Date.parse(b.start)) : list;
    return (
      <main className="home">
        {lead}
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

  const near = curate(feed.events, now, ctx.loc, 18);
  const nearHoops = ctx.loc ? feed.events.filter((e) => isBasketball(e) && LOCAL.has(e.school) && Date.parse(e.start) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 16) : [];
  const hero = near.find((e) => (e.img || e.imageUrl) && !isBasketball(e)) ?? ranked.find((e) => fresh(e) && e.own && !DULL.test(e.title) && !isBasketball(e)) ?? ranked.find(fresh) ?? ranked[0];
  const heroes = (() => { const out: Ev[] = []; const seen = new Set<string>(); const cand = [hero, ...near, ...ranked].filter(Boolean) as Ev[]; for (const e of cand) { if (out.length >= 5) break; if (!(e.img || e.imageUrl) || !e.own && !e.imageUrl || isBasketball(e) || DULL.test(e.title) || !fresh(e) || seen.has(e.school + e.title)) continue; seen.add(e.school + e.title); out.push(e); } return out.length ? out : hero ? [hero] : []; })();
  const weekEnd = now + 7 * 864e5;
  const trending = diverse(ranked.filter((e) => fresh(e) && Date.parse(e.start) < weekEnd && !heroes.includes(e)), 16, 2);
  const top10 = diverse(ranked.filter((e) => fresh(e) && !heroes.includes(e) && !DULL.test(e.title)), 10, 1);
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
    <main className="home nf-home">
      {(() => { const hs = heroChip === "all" ? heroes : heroes.concat(ranked.filter((e) => fresh(e) && (e.img || e.imageUrl) && !heroes.includes(e))).filter((e) => heroChipMatch(heroChip, e, schoolMap)).slice(0, 5); return hs.length ? <Hero evs={hs} ctx={ctx} chips={<div className="nfh-chips" role="tablist" aria-label="Categories">{HERO_CHIPS.map(([id, label]) => <button key={id} role="tab" aria-selected={heroChip === id} className={"nfh-chip" + (heroChip === id ? " on" : "")} onClick={() => setHeroChip(id)}>{label}</button>)}</div>} /> : <><div className="nfh-chips" role="tablist" aria-label="Categories">{HERO_CHIPS.map(([id, label]) => <button key={id} role="tab" aria-selected={heroChip === id} className={"nfh-chip" + (heroChip === id ? " on" : "")} onClick={() => setHeroChip(id)}>{label}</button>)}</div><p className="empty">Nothing featured here yet.</p></>; })()}
      {lead}
      {pills}
      {near.length > 0 ? <Row title={"Near " + (ctx.locShort || "you")} events={near.filter((e) => !heroes.includes(e))} ctx={ctx} onMore={() => setFilter("near")} hot />
        : <button className="loc-cta" onClick={onLocation}>{I.locate}<span><b>Curate five to where you are</b><small>Pick your campus or city, or use your current location</small></span><i>›</i></button>}
      <section className="five-sessions">
        <div className="five-sess-hd"><h2>Music &amp; games</h2><span><button className="chip-btn" onClick={() => START_SESSION("music")}>+ Listen</button><button className="chip-btn" onClick={() => START_SESSION("game")}>+ Game</button></span></div>
        {sessions.length > 0 && <Row title="" events={sessions} ctx={ctx} />}
      </section>
      {nearHoops.length > 0 && <Row title={"College Basketball near " + ctx.locShort} events={nearHoops} ctx={ctx} onMore={() => setFilter("basketball")} sub="All games" />}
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
      <footer className="foot"><img src={BASE + "/logo.svg"} alt="five" /></footer>
    </main>
  );
}






function useAmbient(src: string): string {
  const [c, setC] = useState("rgba(128,128,126,.3)");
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

const HERO_CHIPS: [string, string][] = [["all", "All"], ["sports", "Sports"], ["music", "Music"], ["parties", "Parties"], ["campus", "Campus"]];
function heroChipMatch(chip: string, e: Ev, sm: Map<string, School>): boolean {
  if (chip === "all") return true;
  if (chip === "sports") return genre(e) === "Sports";
  if (chip === "music") return genre(e) === "Shows & Music";
  if (chip === "parties") return isParty(e);
  if (chip === "campus") { const sc = sm.get(e.school); return Boolean(sc && !sc.city); }
  return true;
}
function Hero({ evs, ctx, chips }: { evs: Ev[]; ctx: Ctx; chips?: React.ReactNode }) {
  const [i, setI] = useState(0);
  const n = evs.length;
  useEffect(() => { setI(0); }, [evs]);
  useEffect(() => {
    if (n < 2) return;
    const t = window.setInterval(() => { if (!document.hidden) setI((x) => (x + 1) % n); }, 7000);
    return () => window.clearInterval(t);
  }, [n]);
  const ev = evs[Math.min(i, n - 1)];
  if (!ev) return null;
  const school = ctx.schoolMap.get(ev.school);
  const tags = [school?.short, genre(ev), badge(ev).split(" · ")[0]].filter(Boolean) as string[];
  const going = ctx.going.has(ev.id), saved = ctx.saved.has(ev.id);
  return (
    <section className="nfh" aria-label="Featured">
      <div className="nfh-bg" aria-hidden>{evs.map((e, k) => <img key={e.id} src={evImg(e, "h")} alt="" className={k === i ? "is-on" : ""} loading={k === 0 ? "eager" : "lazy"} decoding="async" />)}</div>
      {chips}
      <div className="nfh-card" onClick={() => ctx.open(ev)} role="button" tabIndex={0} aria-label={decode(ev.title)} onKeyDown={(e) => { if (e.key === "Enter") ctx.open(ev); }}>
        {evs.map((e, k) => <img key={e.id} src={evImg(e, "h")} alt="" className={"nfh-img" + (k === i ? " is-on" : "")} loading={k === 0 ? "eager" : "lazy"} decoding="async" />)}
        <div className="nfh-scrim" />
        <div className="nfh-body">
          <h1>{decode(ev.title)}</h1>
          <p className="nfh-tags">{tags.map((t, k) => <span key={k}>{k > 0 && <i>·</i>}{t}</span>)}</p>
          <div className="nfh-btns" onClick={(e) => e.stopPropagation()}>
            <button className={"nfh-btn solid" + (going ? " on" : "")} onClick={() => (going ? ctx.open(ev) : ctx.tapIn ? void ctx.tapIn(ev) : ctx.toggleGoing?.(ev))}>{going ? "✓ Tapped in" : "Tap In"}</button>
            <button className={"nfh-btn glass" + (saved ? " on" : "")} onClick={() => ctx.toggleSave(ev)}>{saved ? "✓ Saved" : "+ Save"}</button>
          </div>
        </div>
      </div>
      {n > 1 && <div className="nf-hero__dots nfh-dots" aria-hidden>{evs.map((e, k) => <i key={e.id} className={k === i ? "on" : ""} />)}</div>}
    </section>
  );
}

function Poster({ ev, school, onOpen, going, rank }: { ev: Ev; school?: School; onOpen: () => void; going?: boolean; rank?: number }) {
  const has = Boolean(ev.img || ev.imageUrl);
  return (
    <button className={"poster" + (rank ? " ranked" : "")} onClick={onOpen} aria-label={decode(ev.title) + ", " + badge(ev)}>
      {rank ? <span className="rank" aria-hidden>{rank}</span> : null}
      <span className="poster-card">
        {has ? <img src={evImg(ev)} alt="" loading="lazy" decoding="async" /> : <span className="ph"><span className="ph-t">{decode(ev.title)}</span></span>}
        {going && <span className="p-going">{I.check}</span>}
      </span>
      <span className="p-cap">
        <span className="p-sch">{school?.short || ""}{!ev.userEvent && !ev.tapin && school && !school.city ? <VerifiedSeal size={10} title="Official school source" /> : null}</span>
        <span className="p-ttl">{decode(ev.title)}</span>
      </span>
    </button>
  );
}

function Row({ title, sub, events, ctx, onMore, action, hot }: { title: string; sub?: string; events: Ev[]; ctx: Ctx; onMore?: () => void; action?: React.ReactNode; hot?: boolean }) {
  return (
    <section className="row">
      <div className="row-head">
        <h2>{title}</h2>
        <div className="row-act">{action}{onMore ? <button className="more" onClick={onMore} aria-label={"See all " + title}>›</button> : null}</div>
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

/* ---------------------------------------------- Rhode-style image-first grid */
function Tile({ ev, ctx, big, right }: { ev: Ev; ctx: Ctx; big?: boolean; right?: boolean }) {
  const src = evImg(ev);
  const going = ctx.going.has(ev.id);
  return (
    <button className={"g-tile" + (big ? " big" : "") + (big && right ? " r" : "") + (src ? "" : " noimg")} onClick={() => ctx.open(ev)} aria-label={decode(ev.title) + ", " + badge(ev)}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="g-type">{decode(ev.title)}</span>}
      <span className="g-when">{badge(ev)}</span>
      {going && <i className="g-in" aria-label="You are going">{I.check}</i>}
      {!ev.userEvent && !ev.tapin && <span className="five-seal-tag"><VerifiedSeal size={15} title="Official school source" /></span>}
    </button>
  );
}
/** 3-column grid with 2px gutters. feature: the first tile of every nine is a 2x2 editorial tile (alternating sides). */
function Grid({ events, ctx, feature }: { events: Ev[]; ctx: Ctx; feature?: "l" | "r" }) {
  return (
    <div className="ig3">
      {events.map((e, i) => <Tile key={e.id} ev={e} ctx={ctx} big={Boolean(feature) && i % 9 === 0} right={Boolean(feature) && ((((i / 9) | 0) + (feature === "r" ? 1 : 0)) % 2 === 1)} />)}
    </div>
  );
}
function GridRow({ title, sub, events, ctx, onMore, action, feature, bow }: { title: string; sub?: string; events: Ev[]; ctx: Ctx; onMore?: () => void; action?: React.ReactNode; hot?: boolean; feature?: "l" | "r"; bow?: boolean }) {
  const k = events.length - (events.length % 3);
  if (k < 3) return null;
  return (
    <section className={"row" + (bow ? " festive" : "")}>
      <div className="row-head">
        <h2>{bow && <Bow />}{title}</h2>
        <div className="row-act">{action}{onMore ? <button className="more" onClick={onMore}>{sub ? sub.replace(/ ›$/, "") : "see all"}</button> : sub ? <span className="more">{sub}</span> : null}</div>
      </div>
      <Grid events={events.slice(0, k)} ctx={ctx} feature={feature} />
    </section>
  );
}
function Masonry({ events, ctx }: { events: Ev[]; ctx: Ctx }) {
  const [n, setN] = useState(60);
  useEffect(() => setN(60), [events]);
  if (!events.length) return <p className="empty">Nothing here yet. New events land every weekday morning.</p>;
  const shown = events.slice(0, n);
  const k = shown.length - (shown.length % 9 === 0 || shown.length === events.length ? 0 : shown.length % 9);
  return (
    <>
      <Grid events={shown.slice(0, k || shown.length)} ctx={ctx} feature="l" />
      {events.length > n && <button className="btn-more" onClick={() => setN(n + 60)}>show more ({events.length - n})</button>}
    </>
  );
}
/** Frosty festive picks for the home grid (same theme tests as the Trending board). */
function festivePicks(events: Ev[], now: number): Ev[] {
  const idx = T_THEMES.filter((t) => t.festive && t.id !== "finals" && t.id !== "break" && t.re);
  return events.filter((e) => {
    const st = Date.parse(e.start);
    if (!(st > now) || st > now + 28 * 864e5 || endMs(e) <= now || tNoise(e)) return false;
    const head = decode(e.title) + " " + decode(e.category || "");
    return idx.some((t) => t.re!.test(head) || (t.sn && t.sn.test(e.snippet || "")));
  });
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
function Detail({ ctx, ev, school, schools, token, user, isGoing, isSaved, onClose, onGoing, onSave, onShare, onSignIn, onDrop, flash }: {
  ctx: Ctx; ev: Ev; school?: School; schools: Map<string, School>; token: string | null; user: User | null; isGoing: boolean; isSaved: boolean; onClose: () => void;
  onGoing: (e: Ev) => Promise<Social | null>; onSave: (e: Ev) => void; onShare: (e: Ev) => void; onSignIn: (then?: () => void) => void; onDrop: (e: Ev) => void; flash: (m: string) => void;
}) {
  const [social, setSocial] = useState<Social | null>(null);
  const [desc, setDesc] = useState(ev.snippet);
  const [more, setMore] = useState(false);
  const [pay, setPay] = useState<null | "venmo" | "cash">(null);
  useEffect(() => { if (!ev.userEvent) loadDesc(ev.school).then((d) => { if (d[ev.id]) setDesc(d[ev.id]); }); }, [ev.id, ev.school, ev.userEvent]);
  const load = useCallback(() => { if (API) api<Social>("/api/events/" + encodeURIComponent(ev.id) + "/social", { token }).then(setSocial).catch(() => {}); }, [ev.id, token]);
  useEffect(() => { load(); const t = window.setInterval(load, 5000); return () => window.clearInterval(t); }, [load]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => { load(); }, [isGoing]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = social?.goingCount ?? 0;
  const official = ev.url || ev.reg;
  const place = venue(ev, school);
  const q = encodeURIComponent(place);
  const ll = school && !school.city ? CAMPUS[ev.school] : undefined;
  const nick = encodeURIComponent((decode(ev.location).split(" · ")[0] || ev.title).slice(0, 60));
  const price = ev.price ? priceOf(ev.price) : priceOf(ev.title, ev.snippet, desc, ev.category);
  const links = {
    maps: "https://www.google.com/maps/search/?api=1&query=" + q,
    uber: "https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]=" + q + "&dropoff[nickname]=" + nick + (ll ? "&dropoff[latitude]=" + ll[0] + "&dropoff[longitude]=" + ll[1] : ""),
    lyft: "https://ride.lyft.com/ridetype?id=lyft&destination[address]=" + q + (ll ? "&destination[latitude]=" + ll[0] + "&destination[longitude]=" + ll[1] : ""),
  };
  const go = (k: string) => tel("get_there_" + k, { targetId: ev.id, title: ev.title });
  const text = desc || "No description was posted for this event. Open the official event page for details.";
  const people = social?.attendees ?? [];
  const names = people.slice(0, 3).map((a) => (a.username ? "@" + a.username : a.name.split(" ")[0]));
  const hero = evImg(ev, "h");
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={ev.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-hero">
          {hero ? <img src={hero} alt="" /> : <div className="ph" style={{ background: hue(ev.school) }} />}
          <div className="sheet-hero-scrim" />
          <button className="sheet-x" onClick={onClose} aria-label="Close">{I.close}</button>
          <ShareIconButton overlay label="Share this event" onClick={() => onShare(ev)} />
          <span className="sheet-school" style={{ background: hue(ev.school) }}>{school?.name ?? "Campus"}{ev.sub && ev.sub !== "Harvard College" ? " · " + ev.sub : ""}</span>
        </div>
        <div className="sheet-body">
          <h2 className="sheet-title">{ev.title}{!ev.userEvent && !ev.tapin && <VerifiedSeal size={18} title="Official school source" />}</h2>
          <div className="meta">
            <p>{I.clock}<span>{longWhen(ev)}</span></p>
            <a className="meta-link" href={links.maps} target="_blank" rel="noopener noreferrer" onClick={() => go("maps")}>{I.pin}<span>{ev.location ? decode(ev.location) : (isAway(ev) ? "" : (school?.town ?? "") + " · ") + "see official page for venue"}</span></a>
            <p>{I.tag}<span>{decode(ev.category) || genre(ev)}{isBasketball(ev) ? " · NCAA Division I" : ""}{price ? " · $" + price : ev.price ? " · " + ev.price : ""}</span></p>
            {ev.host && <p>{I.user}<span>Hosted by <button className="inline-handle" onClick={() => ev.host?.username && PROFILE(ev.host.username)}>{ev.host.username ? "@" + ev.host.username : ev.host.name}</button></span></p>}
          </div>
          {ev.tapin && <SessionPanel ev={ev} flash={flash} onChain={() => ev.tapin?.chainRoot && OPEN_CHAIN(ev.tapin.chainRoot)} />}
          {official && !ev.tapin && <a className="btn-official" href={official} target="_blank" rel="noopener noreferrer" onClick={() => tel("event_click_official", { targetId: ev.id, title: ev.title })}>{isBasketball(ev) ? "Open Game on ESPN" : ev.userEvent ? "Open Event Link" : "Open Official Event"} {I.ext}</a>}
          <div className="actions">
            <button className={isGoing ? "on" : ""} onClick={() => onGoing(ev)}>{isGoing ? I.check : I.plus}<span>{isGoing ? "Going" : "I’m Going"}</span><small>{count} going</small></button>
            <button className={isSaved ? "on" : ""} onClick={() => onSave(ev)}>{isSaved ? I.bookmarkOn : I.bookmark}<span>{isSaved ? "Saved" : "Save"}</span></button>
            <button onClick={() => onShare(ev)}>{I.share}<span>Tap In Share</span></button>
          </div>
          <div className="getthere">
            <h4>Get There &amp; Split</h4>
            <div className="gt-strip">
              <a href={links.maps} target="_blank" rel="noopener noreferrer" onClick={() => go("maps")} className="gt maps">{I.map}<span>Maps</span></a>
              <a href={links.uber} target="_blank" rel="noopener noreferrer" onClick={() => go("uber")} className="gt uber">{I.car}<span>Uber</span></a>
              <a href={links.lyft} target="_blank" rel="noopener noreferrer" onClick={() => go("lyft")} className="gt lyft">{I.car}<span>Lyft</span></a>
              <button onClick={() => { setPay(pay === "venmo" ? null : "venmo"); go("venmo"); }} className={"gt venmo" + (pay === "venmo" ? " on" : "")}>{I.money}<span>Venmo</span></button>
              <button onClick={() => { setPay(pay === "cash" ? null : "cash"); go("cashapp"); }} className={"gt cash" + (pay === "cash" ? " on" : "")}>{I.money}<span>Cash App</span></button>
              <button onClick={() => onShare(ev)} className="gt share">{I.share}<span>Share</span></button>
              <button onClick={() => onDrop(ev)} className="gt drop">{I.drop}<span>Drop to Line</span></button>
              <button onClick={() => { tel("order_for_event", { targetId: ev.id }); ORDER_FOR(ev); }} className="gt">{Ico.fork2}<span>Order for this event</span></button>
            </div>
            {pay && <PayDrawer app={pay} ev={ev} price={price} onApp={setPay} flash={flash} />}
          </div>
          <p className={"desc" + (more || text.length < 260 ? "" : " clamp")}>{decode(text)}</p>
          {text.length >= 260 && <button className="link" onClick={() => setMore(!more)}>{more ? "Show less" : "Read more"}</button>}
          <section className="social">
            <h3>Who’s Going <small>{count}</small></h3>
            <div className="going-row">
              <div className="faces">
                {people.slice(0, 6).map((a) => <button key={(a.id || a.userId || a.name) + "f"} className="face-btn" onClick={() => a.username && PROFILE(a.username)} aria-label={a.username ? "@" + a.username : a.name}><Avatar p={a} /></button>)}
                {count > 6 && <span className="face more">+{count - 6}</span>}
                {count === 0 && <span className="face empty">{I.user}</span>}
              </div>
              <p>{count === 0 ? "Be the first to say you’re going." : count + (count === 1 ? " person" : " people") + " going: " + names.join(", ") + (count > 3 ? " and " + (count - 3) + " more" : "")}</p>
            </div>
            {people.length > 0 && <div className="who-list">{people.slice(0, 12).map((a) => <WhoChip key={a.id || a.userId || a.name} p={a} schools={schools} />)}</div>}
            <EventLine ev={ev} ctx={ctx} token={token} user={user} onSignIn={() => onSignIn()} />
          </section>
        </div>
      </div>
    </div>
  );
}

function WhoChip({ p, schools }: { p: Person; schools: Map<string, School> }) {
  return (
    <button className="who-chip" onClick={() => p.username && PROFILE(p.username)} disabled={!p.username}>
      <Avatar p={p} cls="face sm" /><span><b>{p.username ? "@" + p.username : p.name.split(" ")[0]}</b><small>{schools.get(p.school)?.short ?? "Guest"}</small></span>
    </button>
  );
}

/** Venmo / Cash App: optional recipient + amount, prefilled with the ticket price. */
function PayDrawer({ app, ev, price, onApp, flash }: { app: "venmo" | "cash"; ev: Ev; price: string; onApp: (a: "venmo" | "cash" | null) => void; flash: (m: string) => void }) {
  const [who, setWho] = useState(""); const [amt, setAmt] = useState(price);
  const h = who.trim().replace(/^[@$]+/, "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30);
  const a = amt.replace(/[^0-9.]/g, "").slice(0, 7);
  const note = "five · " + decode(ev.title).slice(0, 80);
  const href = app === "venmo" ? "https://venmo.com/" + h + "?txn=pay" + (a ? "&amount=" + a : "") + "&note=" + encodeURIComponent(note) : h ? "https://cash.app/$" + h + (a ? "/" + a : "") : "https://cash.app/";
  const chips = [...(price ? [price] : []), "10", "15", "20"].filter((v, i, arr) => arr.indexOf(v) === i);
  return (
    <div className="pay">
      <div className="seg mini pay-seg"><button className={app === "venmo" ? "on" : ""} onClick={() => onApp("venmo")}>Venmo</button><button className={app === "cash" ? "on" : ""} onClick={() => onApp("cash")}>Cash App</button><button className="pay-x" onClick={() => onApp(null)} aria-label="Close pay">{I.close}</button></div>
      <div className="pay-row">
        <label className="pay-in"><span>{app === "venmo" ? "@" : "$"}</span><input value={who} onChange={(e) => setWho(e.target.value)} placeholder={app === "venmo" ? "venmo username (optional)" : "cashtag (optional)"} aria-label="Recipient" autoCapitalize="none" autoCorrect="off" /></label>
        <label className="pay-in amt"><span>$</span><input value={a} onChange={(e) => setAmt(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Amount" /></label>
      </div>
      <div className="pay-chips">{chips.map((c) => <button key={c} className={"pill" + (a === c ? " on" : "")} onClick={() => setAmt(c)}>{(c === price ? "Ticket $" : "$") + c}</button>)}</div>
      <a className="btn-primary big pay-go" href={href} target="_blank" rel="noopener noreferrer"
        onClick={() => { tel(app === "venmo" ? "split_venmo" : "split_cashapp", { targetId: ev.id, value: a }); if (app === "cash") navigator.clipboard?.writeText(note).then(() => flash("Note copied · paste it in Cash App")).catch(() => {}); }}>
        {app === "venmo" ? "Open Venmo" : "Open Cash App"}{a ? " · $" + a : ""}
      </a>
      <p className="fine">{app === "venmo" ? "Opens Venmo with " + (a ? "$" + a + " and " : "") + "the note “" + note + "” filled in." : "Opens Cash App" + (h ? " to $" + h : "") + ". The event note is copied so you can paste it."}</p>
    </div>
  );
}

/** The event's Line: line_posts tagged with this event. Drops here also show on the main Line with the event attached. */
function EventLine({ ev, ctx, token, user, onSignIn }: { ev: Ev; ctx: Ctx; token: string | null; user: User | null; onSignIn: () => void }) {
  const { lines, setLines } = useLines("/api/line?event=" + encodeURIComponent(ev.id) + "&limit=50", token, 0);
  const [draft, setDraft] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const send = async () => {
    const body = draft.trim(); if (!body) return;
    if (!token) { onSignIn(); return; }
    setBusy(true); setErr("");
    try {
      const r = await api<{ line: Line }>("/api/line", { method: "POST", token, body: JSON.stringify({ body, world: /^[a-z0-9-]{2,32}$/.test(ev.school) ? ev.school : "all", eventId: ev.id }) });
      setDraft(""); setLines((l) => [r.line, ...(l ?? [])]); tel("event_line_drop", { targetId: ev.id });
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  const act = lineActs(token, onSignIn, [setLines]);
  return (
    <div className="ev-line">
      <h3>Line <small>{lines ? lines.length : 0}</small></h3>
      <p className="fine">Lines dropped here also flow into the main Line with this event attached.</p>
      {user ? (
        <form className="composer ev-line-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 280))} placeholder="Drop a Line about this…" aria-label="Drop a Line about this event" maxLength={280} />
          <button disabled={busy || !draft.trim()} aria-label="Drop">{I.drop}</button>
        </form>
      ) : <button className="btn-signin-chat" onClick={onSignIn}>Sign in to drop a Line</button>}
      {err && <p className="form-err">{err}</p>}
      {!lines && API && <div className="boot sm"><div className="spinner" /></div>}
      {lines && lines.length === 0 && <p className="chat-empty">No Lines here yet — drop a Line about what’s happening, reactions, or plans.</p>}
      {lines?.map((l) => <LineCard key={l.id} line={l} ctx={ctx} user={user} hideEvent lite onLike={() => act(l, "like")} onSave={() => act(l, "save")} onChain={() => {}} onAddon={() => {}} onSeal={() => {}} onFork={() => {}} />)}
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
        {msgs && msgs.length === 0 && <p className="chat-empty">No Lines in this room yet — drop a Line about what’s happening, reactions, or plans.</p>}
        {!msgs && <p className="chat-empty">Loading the Line…</p>}
        {msgs?.map((m) => (
          <div key={m.id} className={"msg" + (user && m.userId === user.id ? " me" : "")}>
            <button className="face-btn" onClick={() => m.username && PROFILE(m.username)} aria-label={m.username ? "@" + m.username : m.name}><Avatar p={m} cls="face sm" /></button>
            <div><button className="inline-handle" disabled={!m.username} onClick={() => m.username && PROFILE(m.username)}>{m.username ? "@" + m.username : m.name}</button> <time>{schools.get(m.school)?.short ?? "Guest"} · {fmtTime(new Date(m.createdAt))}</time><p>{m.body}</p></div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {user ? (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 500))} placeholder="Drop a Line…" maxLength={500} aria-label="Drop a Line" />
          <button disabled={sending || !draft.trim()} aria-label="Send">{I.send}</button>
        </form>
      ) : <button className="btn-signin-chat" onClick={onSignIn}>Sign in to drop a Line</button>}
    </>
  );
}

/* ------------------------------------------------------- school <select> */
function SchoolSelect({ schools, value, onChange, optional }: { schools: School[]; value: string; onChange: (v: string) => void; optional?: boolean }) {
  return (
    <select required={!optional} value={value} onChange={(e) => onChange(e.target.value)} aria-label="School">
      {optional ? <option value="local">Not on campus · City local</option> : <option value="" disabled>Your school</option>}
      {REGION_GROUPS.filter(([r]) => r !== "city").map(([r, label]) => (
        <optgroup key={r} label={label}>{schools.filter((s) => s.region === r).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>
      ))}
      {optional ? <option value="other">None (East Coast local)</option> : <option value="other">Other / Visitor</option>}
    </select>
  );
}
function AvatarPicker({ value, name, school, onChange }: { value: string | null; name: string; school: string; onChange: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="avpick">
      <img src={value || defAv(name)} alt="" className="av big has-img" />
      <div>
        <button type="button" className="btn-dark sm" onClick={() => ref.current?.click()}>{I.photo} {busy ? "Resizing…" : value ? "Change photo" : "Add profile photo"}</button>
        {value && <button type="button" className="link" onClick={() => onChange(null)}>Remove</button>}
        <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); try { onChange(await shrink(f, 320, 78000)); } catch (x) { alert((x as Error).message); } setBusy(false); }} />
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- sign in */
const cleanHandle = (v: string) => v.toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 30);
function useHandleCheck(raw: string, token?: string | null) {
  const [st, setSt] = useState<{ status: "idle" | "checking" | "ok" | "bad"; reason?: string; suggestions: string[] }>({ status: "idle", suggestions: [] });
  useEffect(() => {
    const h = raw.trim();
    if (!h) { setSt({ status: "idle", suggestions: [] }); return; }
    setSt((s) => ({ ...s, status: "checking" }));
    let live = true;
    const t = window.setTimeout(async () => {
      try {
        const r = await api<{ available: boolean; valid: boolean; reason?: string | null; suggestions?: string[] }>("/api/username/check?u=" + encodeURIComponent(h), { token });
        if (live) setSt({ status: r.available ? "ok" : "bad", reason: r.reason || undefined, suggestions: r.suggestions || [] });
      } catch { if (live) setSt({ status: "idle", suggestions: [] }); }
    }, 350);
    return () => { live = false; window.clearTimeout(t); };
  }, [raw, token]);
  return st;
}
function HandleField({ value, onChange, token, autoFocus, check }: { value: string; onChange: (v: string) => void; token?: string | null; autoFocus?: boolean; check?: ReturnType<typeof useHandleCheck> }) {
  const own = useHandleCheck(check ? "" : value, token);
  const st = check ?? own;
  return (
    <>
      <div className={"auth-at " + st.status}><span>@</span><input value={value} onChange={(e) => onChange(cleanHandle(e.target.value))} placeholder="username" aria-label="Username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={autoFocus} maxLength={30} />
        <i aria-hidden>{st.status === "ok" ? "✓" : st.status === "bad" ? "✕" : st.status === "checking" ? "…" : ""}</i></div>
      <p className={"auth-hint " + st.status} role="status">{st.status === "ok" ? "@" + value + " is available" : st.status === "bad" ? st.reason : st.status === "checking" ? "Checking…" : "Letters, numbers, periods and underscores"}</p>
      {st.status === "bad" && st.suggestions.length > 0 && <div className="auth-sugg">{st.suggestions.map((x) => <button type="button" key={x} onClick={() => onChange(x)}>@{x}</button>)}</div>}
    </>
  );
}
/* --- age gate memory: someone who said they're under 13 isn't asked again on this device for a day --- */
const U13_KEY = "fs_u13";
const u13Blocked = () => { try { return Number(localStorage.getItem(U13_KEY) || 0) > Date.now() - 864e5; } catch { return false; } };
const markU13 = () => { try { localStorage.setItem(U13_KEY, String(Date.now())); } catch {} };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
type Bday = { m: string; d: string; y: string };
const bdayIso = (b: Bday) => (b.m && b.d && b.y ? b.y + "-" + b.m.padStart(2, "0") + "-" + b.d.padStart(2, "0") : "");
const daysIn = (m: string, y: string) => (m ? new Date(Date.UTC(Number(y) || 2000, Number(m), 0)).getUTCDate() : 31);
function BirthdayField({ v, onChange }: { v: Bday; onChange: (b: Bday) => void }) {
  const thisYear = new Date().getFullYear();
  const set = (k: keyof Bday, val: string) => { const n = { ...v, [k]: val }; const max = daysIn(n.m, n.y); if (n.d && Number(n.d) > max) n.d = String(max); onChange(n); };
  return (
    <div className="auth-bday" role="group" aria-label="Birthday">
      <select className="auth-in" value={v.m} onChange={(e) => set("m", e.target.value)} aria-label="Birth month"><option value="">Month</option>{MONTHS.map((n, i) => <option key={n} value={String(i + 1)}>{n}</option>)}</select>
      <select className="auth-in" value={v.d} onChange={(e) => set("d", e.target.value)} aria-label="Birth day"><option value="">Day</option>{Array.from({ length: daysIn(v.m, v.y) }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}</select>
      <select className="auth-in" value={v.y} onChange={(e) => set("y", e.target.value)} aria-label="Birth year"><option value="">Year</option>{Array.from({ length: 111 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{y}</option>)}</select>
    </div>
  );
}
function SexField({ sex, other, onChange }: { sex: string; other: string; onChange: (sex: string, other: string) => void }) {
  return (
    <div className="auth-sexwrap">
      <div className="auth-sex" role="radiogroup" aria-label="Sex">
        {(["female", "male", "prefer_not", "other"] as const).map((k) => (
          <button type="button" key={k} role="radio" aria-checked={sex === k} className={sex === k ? "on" : ""} onClick={() => onChange(k, k === "other" ? other : "")}>{SEX_LABELS[k]}</button>
        ))}
      </div>
      {sex === "other" && <input className="auth-in" value={other} onChange={(e) => onChange("other", e.target.value.slice(0, 30))} placeholder="Tell us if you like (optional)" maxLength={30} aria-label="Other, optional" autoComplete="off" />}
    </div>
  );
}
function PasswordField({ value, onChange, autoComplete, placeholder, label, autoFocus, rules }: { value: string; onChange: (v: string) => void; autoComplete: string; placeholder: string; label: string; autoFocus?: boolean; rules?: { id: string; label: string; ok: boolean }[] }) {
  const [show, setShow] = useState(false);
  return (
    <>
      <div className="auth-pw">
        <input className="auth-in" type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} aria-label={label} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={autoFocus} maxLength={200} />
        <button type="button" className="auth-eye" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
      </div>
      {rules && value.length > 0 && <ul className="auth-rules" aria-label="Password rules">{rules.map((r) => <li key={r.id} className={r.ok ? "ok" : ""}><i aria-hidden>{r.ok ? "✓" : "•"}</i>{r.label}</li>)}</ul>}
    </>
  );
}
const EMAIL_OK = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const STEP_OF: Record<string, "up1" | "up2" | "up3"> = { name: "up1", email: "up1", password: "up1", username: "up2", birthday: "up2", sex: "up2", location: "up3" };
function UnderAge({ onClose, onSignOut }: { onClose: () => void; onSignOut?: () => void }) {
  return (
    <div className="auth-form auth-block">
      <h2 className="auth-h">five is for ages 13 and up</h2>
      <p className="auth-p">Thanks for being upfront. We can’t make you an account right now, and we haven’t saved anything you entered.</p>
      <button className="auth-btn" onClick={onClose}>Okay</button>
      {onSignOut && <button type="button" className="auth-link" onClick={onSignOut}>Sign out</button>}
    </div>
  );
}
function SignIn({ schools, initialLoc, note, inline, onClose, onDone }: { schools: School[]; initialLoc?: string | null; note?: string; inline?: boolean; onClose: () => void; onDone: (t: string, u: User, g?: string[]) => void }) {
  const [step, setStep] = useState<"landing" | "in" | "up1" | "up2" | "up3" | "blocked">("landing");
  const [ident, setIdent] = useState(""), [password, setPassword] = useState("");
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [username, setUsername] = useState("");
  const [bday, setBday] = useState<Bday>({ m: "", d: "", y: "" }), [sex, setSex] = useState(""), [sexOther, setSexOther] = useState("");
  const [location, setLocation] = useState(initialLoc || ""), [avatar, setAvatar] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [forgot, setForgot] = useState(false), [emailTaken, setEmailTaken] = useState(false);
  const chk = useHandleCheck(step === "up2" ? username : "");
  const rules = passwordChecks(password, { email, username });
  const go = (s: typeof step) => { setError(""); setForgot(false); setEmailTaken(false); setStep(s); };
  const signIn = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setError("");
    if (!ident.trim()) { setError("Enter your email or @username"); return; }
    if (!password) { setError("Enter your password"); return; }
    setBusy(true);
    try {
      const r = await api<{ token: string; user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify({ identifier: ident.trim(), password }) });
      const me = await api<{ user: User; going: string[] }>("/api/auth/me", { token: r.token }).catch(() => ({ user: r.user, going: [] as string[] }));
      onDone(r.token, me.user, me.going); return;
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const step1 = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setError(""); setEmailTaken(false);
    if (u13Blocked()) { setStep("blocked"); return; }
    if (!name.trim()) { setError("What should we call you?"); return; }
    if (!EMAIL_OK.test(email.trim())) { setError("Enter a valid email"); return; }
    const pw = passwordProblem(password, { email, username }); if (pw) { setError(pw); return; }
    setBusy(true);
    try {
      const r = await api<{ available: boolean }>("/api/auth/email-check?email=" + encodeURIComponent(email.trim()));
      if (!r.available) { setEmailTaken(true); setError("That email already has an account."); setBusy(false); return; }
    } catch {}
    setBusy(false); setStep("up2");
  };
  const step2 = (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (chk.status === "checking") { setError("Checking that @username…"); return; }
    if (!username || chk.status !== "ok") { setError(chk.status === "bad" && chk.reason ? chk.reason : "Pick an available @username"); return; }
    const iso = bdayIso(bday); if (!iso) { setError("Add your birthday"); return; }
    const v = validateBirthday(iso);
    if (!v.ok) { if (v.code === "under_13") { markU13(); setStep("blocked"); return; } setError(v.message); return; }
    if (!sex) { setError("Pick one for sex"); return; }
    setStep("up3");
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setError("");
    if (!location) { setError("Pick your campus or city"); return; }
    setBusy(true);
    try {
      const school = CAMPUS[location] && !location.endsWith("-city") ? location : "local";
      const r = await api<{ token: string; user: User }>("/api/auth/signup", { method: "POST", body: JSON.stringify({ name: name.trim(), email: email.trim(), password, username, birthday: bdayIso(bday), sex, sexOther: sex === "other" ? sexOther : undefined, location, school, avatarUrl: avatar || undefined }) });
      onDone(r.token, r.user, []); return;
    } catch (x) {
      const ex = x as ApiError;
      if (ex.code === "under_13") { markU13(); setStep("blocked"); }
      else { setError(ex.message); if (ex.code === "email_taken") setEmailTaken(true); const back = ex.field ? STEP_OF[ex.field] : undefined; if (back) setStep(back); }
    }
    setBusy(false);
  };
  const dots = step === "up1" || step === "up2" || step === "up3" ? <div className="auth-dots" role="img" aria-label={"Step " + step.slice(2) + " of 3"}>{["up1", "up2", "up3"].map((k) => <i key={k} className={k === step ? "on" : ""} />)}</div> : null;
  const errEl = error && <p className="auth-err" role="alert">{error}{emailTaken && <> <button type="button" className="auth-inl" onClick={() => { setIdent(email); go("in"); }}>Log in instead</button></>}</p>;
  return (
    <Wrap inline={inline} onClose={onClose}>
      <div className="auth">
        {!inline && <button className="sheet-x flat" onClick={onClose} aria-label="Close">{I.close}</button>}
        <img className="auth-logo" src={BASE + "/icon.svg"} alt="five" width={64} height={64} />
        {note && step !== "blocked" && <p className="auth-note">{note}</p>}
        {step === "landing" && (
          <div className="auth-landing">
            <h2 className="auth-big">What’s happening,<br />near you.</h2>
            <div className="auth-stack">
              <button className="auth-pill solid" onClick={() => go(u13Blocked() ? "blocked" : "up1")}>Create account</button>
              <button className="auth-pill ghost" onClick={() => go("in")}>Sign in</button>
            </div>
          </div>
        )}
        {step === "in" && (
          <form className="auth-form" onSubmit={signIn} noValidate>
            <h2 className="auth-h">Welcome back</h2>
            <input className="auth-in" value={ident} onChange={(e) => setIdent(e.target.value)} placeholder="Email or @username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Email or @username" autoFocus />
            <PasswordField value={password} onChange={setPassword} autoComplete="current-password" placeholder="Password" label="Password" />
            {errEl}
            <button className="auth-btn" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
            <button type="button" className="auth-link" onClick={() => setForgot((f) => !f)} aria-expanded={forgot}>Forgot password?</button>
            {forgot && <p className="auth-hint auth-left" role="status">Resetting by email isn’t set up on five yet. If you’re still signed in on another device, open Edit profile and use Change password there.</p>}
          </form>
        )}
        {step === "up1" && (
          <form className="auth-form" onSubmit={step1} noValidate>
            <h2 className="auth-h">Create your account</h2>
            <input className="auth-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" autoComplete="name" maxLength={60} aria-label="Name" autoFocus />
            <input className="auth-in" type="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setEmailTaken(false); }} placeholder="Email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Email" />
            <PasswordField value={password} onChange={setPassword} autoComplete="new-password" placeholder="Password" label="Password" rules={rules} />
            {errEl}
            <button className="auth-btn" disabled={busy}>{busy ? "Checking…" : "Next"}</button>
          </form>
        )}
        {step === "up2" && (
          <form className="auth-form" onSubmit={step2} noValidate>
            <h2 className="auth-h">About you</h2>
            <HandleField value={username} onChange={setUsername} check={chk} autoFocus />
            <label className="auth-l" id="bday-l">Birthday</label>
            <BirthdayField v={bday} onChange={setBday} />
            <label className="auth-l">Sex</label>
            <SexField sex={sex} other={sexOther} onChange={(s, o) => { setSex(s); setSexOther(o); }} />
            <p className="auth-private">Your birthday and sex are only for you. They never show on your profile or to anyone else.</p>
            {errEl}
            <button className="auth-btn">Next</button>
            <button type="button" className="auth-link" onClick={() => go("up1")}>Back</button>
          </form>
        )}
        {step === "up3" && (
          <form className="auth-form" onSubmit={create} noValidate>
            <h2 className="auth-h">Where are you?</h2>
            <LocationSelect schools={schools} value={location} onChange={setLocation} />
            <AvatarPicker value={avatar} name={name || "five"} school="local" onChange={setAvatar} />
            <p className="auth-hint">A photo is optional. You can add one later.</p>
            {errEl}
            <button className="auth-btn" disabled={busy}>{busy ? "Creating your account…" : "Create account"}</button>
            <button type="button" className="auth-link" onClick={() => go("up2")}>Back</button>
          </form>
        )}
        {step === "blocked" && <UnderAge onClose={onClose} />}
        {dots}
        {(step === "in" || step === "up1" || step === "up2" || step === "up3") && (
          <p className="auth-switch">{step === "in" ? <>Don’t have an account? <button type="button" onClick={() => go(u13Blocked() ? "blocked" : "up1")}>Sign up</button></> : <>Have an account? <button type="button" onClick={() => go("in")}>Log in</button></>}</p>
        )}
      </div>
    </Wrap>
  );
}

/** One-time "finish your profile" for accounts made before birthday and sex were collected. Only asks for what's missing. */
function FinishProfile({ user, token, onDone, onLater, onSignOut }: { user: User; token: string; onDone: (u: User) => void; onLater: () => void; onSignOut: () => void }) {
  const [bday, setBday] = useState<Bday>({ m: "", d: "", y: "" }), [sex, setSex] = useState(user.sex || ""), [other, setOther] = useState(user.sexOther || "");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [blocked, setBlocked] = useState(false);
  const needB = !user.birthday, needS = !user.sex;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy) return; setError("");
    const body: Record<string, unknown> = {};
    if (needB) {
      const iso = bdayIso(bday); if (!iso) { setError("Add your birthday"); return; }
      const v = validateBirthday(iso);
      if (!v.ok) { if (v.code === "under_13") { markU13(); setBlocked(true); return; } setError(v.message); return; }
      body.birthday = iso;
    }
    if (needS) { if (!sex) { setError("Pick one for sex"); return; } body.sex = sex; if (sex === "other") body.sexOther = other; }
    setBusy(true);
    try { const r = await api<{ user: User }>("/api/auth/profile", { method: "PATCH", token, body: JSON.stringify(body) }); onDone(r.user); return; }
    catch (x) { if ((x as ApiError).code === "under_13") { markU13(); setBlocked(true); } else setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <Wrap onClose={onLater} label="Finish your profile">
      <div className="auth">
        <img className="auth-logo" src={BASE + "/icon.svg"} alt="five" width={64} height={64} />
        {blocked ? <UnderAge onClose={onSignOut} /> : (
          <form className="auth-form" onSubmit={save} noValidate>
            <h2 className="auth-h">Finish your profile</h2>
            <p className="auth-p">{needB && needS ? "Two quick things." : "One quick thing."} They’re only for you and never show to anyone else.</p>
            {needB && <><label className="auth-l">Birthday</label><BirthdayField v={bday} onChange={setBday} /></>}
            {needS && <><label className="auth-l">Sex</label><SexField sex={sex} other={other} onChange={(s, o) => { setSex(s); setOther(o); }} /></>}
            {error && <p className="auth-err" role="alert">{error}</p>}
            <button className="auth-btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="auth-link" onClick={onLater}>Not now</button>
          </form>
        )}
      </div>
    </Wrap>
  );
}

/** Change password (current password required). Other devices are signed out. */
function ChangePassword({ user, token }: { user: User; token: string }) {
  const [open, setOpen] = useState(false), [cur, setCur] = useState(""), [next, setNext] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const rules = passwordChecks(next, { email: user.email, username: user.username || "" });
  const submit = async () => {
    if (busy) return; setMsg(null);
    if (!cur) { setMsg({ ok: false, t: "Enter your current password" }); return; }
    const p = passwordProblem(next, { email: user.email, username: user.username || "" }); if (p) { setMsg({ ok: false, t: p }); return; }
    setBusy(true);
    try { await api("/api/auth/password", { method: "POST", token, body: JSON.stringify({ currentPassword: cur, newPassword: next }) }); setMsg({ ok: true, t: "Password changed. Other devices were signed out." }); setCur(""); setNext(""); setOpen(false); }
    catch (x) { setMsg({ ok: false, t: (x as Error).message }); }
    setBusy(false);
  };
  return (
    <div className="edit-row is-top"><span>Password</span>
      <div className="edit-pw">
        {!open ? <button type="button" className="link" onClick={() => { setOpen(true); setMsg(null); }}>Change password</button> : (
          <div className="auth-form edit-pw-form">
            <PasswordField value={cur} onChange={setCur} autoComplete="current-password" placeholder="Current password" label="Current password" />
            <PasswordField value={next} onChange={setNext} autoComplete="new-password" placeholder="New password" label="New password" rules={rules} />
            <button type="button" className="btn-dark sm" disabled={busy} onClick={() => void submit()}>{busy ? "Saving…" : "Update password"}</button>
          </div>
        )}
        {msg && <small className={msg.ok ? "mute" : "form-err"} role="status">{msg.t}</small>}
      </div>
    </div>
  );
}

function Wrap({ inline, onClose, label, children }: { inline?: boolean; onClose: () => void; label?: string; children: React.ReactNode }) {
  if (inline) return <div className="signin signin-inline">{children}</div>;
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet signin" role="dialog" aria-modal="true" aria-label={label || "Sign in"} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

function ProfileEdit({ user, token, schools, onClose, onSaved }: { user: User; token: string; schools: School[]; onClose: () => void; onSaved: (u: User) => void }) {
  const [name, setName] = useState(user.name), [username, setUsername] = useState(user.username || ""), [school, setSchool] = useState(user.school);
  const [bio, setBio] = useState(user.bio || "");
  const [avatar, setAvatar] = useState<string | null>(user.avatarUrl);
  const [location, setLocation] = useState(user.location || "");
  const [showSchool, setShowSchool] = useState(Boolean(user.showSchool));
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [resizing, setResizing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = name !== user.name || (username || "") !== (user.username || "") || school !== user.school || bio !== (user.bio || "") || avatar !== user.avatarUrl || location !== (user.location || "") || showSchool !== Boolean(user.showSchool);
  const save = async (e?: React.FormEvent) => {
    e?.preventDefault(); if (busy || !name.trim()) return; setBusy(true); setError("");
    try {
      const body: Record<string, unknown> = { name, username: username || null, school: school || "local", location: location || null, bio: bio.trim() || null };
      if (avatar !== user.avatarUrl) body.avatarUrl = avatar;
      if (showSchool !== Boolean(user.showSchool)) body.showSchool = showSchool;
      const r = await api<{ user: User }>("/api/auth/profile", { method: "PATCH", token, body: JSON.stringify(body) });
      tel("profile_update", {});
      onSaved(r.user);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet editsheet" role="dialog" aria-modal="true" aria-label="Edit profile" onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>Cancel</button>} center={<b className="drop-title">Edit profile</b>} right={<button className="ig-save" disabled={busy || !name.trim() || !dirty} onClick={() => save()}>{busy ? "Saving…" : "Save"}</button>} />
        <form onSubmit={save} className="edit-form form">
          <div className="edit-av">
            <button type="button" className="edit-av-btn" onClick={() => fileRef.current?.click()} aria-label="Change profile picture">
              <img src={avatar || defAv(name)} alt="" className="face has-img" />
              <i>{I.photo}</i>
            </button>
            <div className="edit-av-actions">
              <button type="button" className="link" onClick={() => fileRef.current?.click()}>{resizing ? "Resizing…" : "Edit picture"}</button>
              {avatar && <button type="button" className="link danger" onClick={() => setAvatar(null)}>Remove</button>}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setResizing(true); try { setAvatar(await shrink(f, 400, 82000)); } catch (x) { setError((x as Error).message); } setResizing(false); }} />
          </div>
          <label className="edit-row"><span>Name</span><input required value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} placeholder="Name" aria-label="Name" /></label>
          <div className="edit-row is-top"><span>Username</span><div><HandleField value={username} onChange={setUsername} token={token} /></div></div>
          <label className="edit-row is-top"><span>Bio</span><div className="bio-wrap"><textarea value={bio} onChange={(e) => setBio(e.target.value.slice(0, 160))} placeholder="Tell people what you’re into" rows={3} aria-label="Bio" /><small className={bio.length > 150 ? "warn" : ""}>{bio.length}/160</small></div></label>
          <div className="edit-row is-top"><span>School</span><div><SchoolSelect optional schools={schools} value={school === "other" ? "other" : school || "local"} onChange={setSchool} /></div></div>
          <div className="edit-row is-top"><span>Location</span><div><LocationSelect schools={schools} value={location} onChange={setLocation} /></div></div>
          <div className="edit-row is-top"><span>Show school</span><div><label className="five-switch"><input type="checkbox" checked={showSchool} disabled={!user.eduConfirmed} onChange={(e) => setShowSchool(e.target.checked)} /><i /></label><small className="mute">{user.eduConfirmed ? "Show your school on your profile." : "Confirm a .edu email to show your school. Off by default."}</small></div></div>
          <ChangePassword user={user} token={token} />
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn-primary big" disabled={busy || !dirty}>{busy ? "Saving…" : "Save"}</button>
        </form>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- Worlds trending pills */
type WKind = "all" | "campus" | "topic" | "place";
type WPill = { id: string; label: string; kind: WKind; heat: number; weight: 1 | 2 | 3 | 4; stories: number; lines: number; events: number };
type WTopic = { id: string; label: string; re: RegExp; ev?: (e: Ev) => boolean };
const W_TOPICS: WTopic[] = [
  { id: "t:basketball", label: "Basketball", re: /basketball|\bwbb\b|\bmbb\b|hoops/i, ev: isBasketball },
  { id: "t:football", label: "Football", re: /\bfootball\b|heisman|\bcfp\b|game ?day/i },
  { id: "t:hockey", label: "Hockey", re: /\bhockey\b|\bpwhl\b|frozen four/i },
  { id: "t:soccer", label: "Soccer", re: /\bsoccer\b|\bmls\b|college cup/i },
  { id: "t:sports", label: "Sports", re: /volleyball|\bswim|track and field|lacrosse|wrestling|\btennis\b|athlet|championship|tournament|power rankings/i, ev: (e) => genre(e) === "Sports" && !isBasketball(e) },
  { id: "t:ai", label: "AI & Tech", re: /\bai\b|artificial intelligence|\bllms?\b|chatbots?|\bopenai\b|machine learning|robot|wireless|\b6g\b|\bgps\b|data science|\btech/i },
  { id: "t:arts", label: "Music & Arts", re: /concert|\bmusic|orchestra|symphony|\bjazz\b|album|\barts?\b|artists?|galler|exhibit|museum|comics?|cartoon|dance|ballet|poin?te|poetry|fiction|literary/i, ev: (e) => genre(e) === "Shows & Music" || genre(e) === "Art & Exhibits" },
  { id: "t:film", label: "Film & Theater", re: /\bfilm|movie|\b007\b|cinema|theat|cabaret|broadway|off-broadway|netflix|binge/i },
  { id: "t:parties", label: "Parties", re: /\bpart(y|ies)\b|mixer|nightlife|karaoke|happy hour|afterparty|rave\b/i, ev: isParty },
  { id: "t:workshops", label: "Workshops", re: /workshop|hackathon|bootcamp|masterclass|hands-on/i, ev: isWorkshop },
  { id: "t:talks", label: "Talks & Ideas", re: /lecture|seminar|panel|symposium|keynote|discuss|talk\b|talks\b/i, ev: (e) => genre(e) === "Talks & Ideas" },
  { id: "t:finals", label: "Finals", re: /\bfinals\b|final exams?|study break|reading period/i },
  { id: "t:climate", label: "Climate", re: /climate|sustainab|environment|\bgreen\b|geoengineering|conservation|downpours|energy innovation|\bdeer\b|wildlife/i },
  { id: "t:food", label: "Food", re: /\bfood|\beats\b|restaurant|dining|nutrition|dietary|slop bowl|\bchef\b|market\b/i },
  { id: "t:health", label: "Health", re: /health|medic|\bhospital|mental|therap|wellness|disease|cancer|weight|bmi\b/i },
  { id: "t:science", label: "Science", re: /research|scientis|universe|telescope|crust|fungi|\bdna\b|genetic|engineers?\b|laborator/i },
  { id: "t:grad", label: "Graduation", re: /graduat|commencement|class of 20\d\d|sendoffs?/i },
  { id: "t:campus", label: "Campus Life", re: /housing|dorm|rezoning|union|trustees|provost|president|tuition|dining hall|campus police|police log/i },
  { id: "t:politics", label: "Politics", re: /politic|election|government|protest|senator|congress|mayor|\bdhs\b|attorney general|israel|prime minister/i },
];
const newsText = (n: News) => decode(n.title) + " " + decode(n.summary || "");
const lineHeat = (l: Line) => (1 + l.likes * 3 + l.seals * 2 + l.addons * 2 + l.forks * 2) / Math.pow(Math.max(0.25, (Date.now() - Date.parse(l.createdAt)) / 36e5) + 2, 0.6);
const newsHeat = (n: News, now: number) => 1 / Math.pow(Math.max(0, (now - Date.parse(n.publishedAt)) / 36e5) / 24 + 1, 1.1);
const evHeat = (e: Ev, now: number) => Math.max(1, score(e)) * (Date.parse(e.start) - now < 7 * 864e5 ? 1 : 0.5);
/** Upcoming events that have not started yet (live 60s clock), minus calendar clutter. */
const upcomingFor = (ctx: Ctx) => ctx.feed.events.filter((e) => Date.parse(e.start) > ctx.now && Date.parse(e.start) < ctx.now + 14 * 864e5 && endMs(e) > ctx.now && !DULL.test(e.title) && !DULL.test(e.category || ""));
type WMatch = (o: { news?: News; ev?: Ev; line?: Line }) => boolean;
function worldMatcher(id: string, schoolMap: Map<string, School>): WMatch {
  if (id === "all") return () => true;
  const topic = W_TOPICS.find((t) => t.id === id);
  if (topic) return ({ news, ev, line }) => {
    if (news) return topic.re.test(newsText(news));
    if (ev) return topic.ev ? topic.ev(ev) || topic.re.test(decode(ev.title)) : topic.re.test(decode(ev.title) + " " + decode(ev.category || "") + " " + (ev.tags || []).join(" "));
    if (line) return topic.re.test(line.body) || Boolean(line.world && ("t:" + line.world) === id);
    return false;
  };
  const key = id.startsWith("s:") ? id.slice(2) : id;
  if (METROS.some((m) => m.id === "metro:" + key)) return ({ news, ev, line }) => [news?.schoolId, ev?.school, line?.world, line?.school].some((x) => x && (x === key || x === "metro:" + key || metroOf(x)?.id === "metro:" + key));
  if (key === "nyc" || key === "boston") return ({ news, ev, line }) => [news?.schoolId, ev?.school, line?.world, line?.school].some((s) => s && (s === key || metroOf(s)?.id === "metro:" + key));
  return ({ news, ev, line }) => news?.schoolId === key || ev?.school === key || line?.world === key || line?.school === key ;
}
const placeIds = (ctx: Ctx, news: News[], lines: Line[], events: Ev[]) => {
  const ids = new Set<string>();
  for (const n of news) ids.add(n.schoolId);
  for (const e of events) ids.add(e.school);
  for (const l of lines) { if (l.world) ids.add(l.world); if (l.school) ids.add(l.school); }
  const out = new Set<string>();
  for (const s of ids) {
    if (!s || s === "all") continue;
    const m = metroOf(s);
    if (s === "nyc" || s === "boston") { out.add("s:" + s); continue; }
    if (m && m.id !== "metro:nyc" && m.id !== "metro:boston") out.add("s:" + m.id.slice(6));
    if (s.startsWith("metro:")) out.add("s:" + s.slice(6));
    if (m && (m.id === "metro:nyc" || m.id === "metro:boston")) out.add("s:" + m.id.slice(6));
    if (ctx.schoolMap.has(s) && !s.endsWith("-city")) out.add("s:" + s);
  }
  return [...out];
};
const placeLabel = (key: string, ctx: Ctx) => key === "nyc" ? "NYC" : key === "boston" ? "Boston" : metroById("metro:" + key)?.short ??  ctx.schoolMap.get(key)?.short ?? key;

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
type LineSetter = (f: (a: Line[] | null) => Line[] | null) => void;
/** Like / save a Line and patch every list that shows it. */
function lineActs(token: string | null, onSignIn: () => void, setters: LineSetter[], flash?: (m: string) => void) {
  return async (l: Line, kind: "like" | "save") => {
    if (!token) { onSignIn(); return; }
    try {
      const r = await api<{ on: boolean; count: number }>("/api/line/" + l.id + "/" + kind, { method: "POST", token });
      const patch = (arr: Line[] | null) => arr?.map((x) => (x.id === l.id ? (kind === "like" ? { ...x, liked: r.on, likes: r.count } : { ...x, saved: r.on }) : x)) ?? null;
      setters.forEach((set) => set(patch));
      if (kind === "save") flash?.(r.on ? "Saved to Yours" : "Removed from saved");
    } catch (x) { if (flash) flash((x as Error).message); }
  };
}
function LineTab({ ctx, token, user, mySchool, tick, onSignIn, onDrop, onChain, flash, onEdit, onCreate }: { ctx: Ctx; token: string | null; user: User | null; mySchool: string | null; tick: number; onSignIn: () => void; onDrop: (c: DropCtx) => void; onChain: (l: Line) => void; flash: (m: string) => void; onEdit: () => void; onCreate: () => void }) {
  const [view, setView] = useState<LineView>("ladder");
  const [scope, setScope] = useState("all");
  const [room, setRoom] = useState<string | null>(null);
  const [moreNews, setMoreNews] = useState(false);
  const path = view === "ladder" ? "/api/line?scope=" + (scope === "campus" ? (user ? "campus" : mySchool || "all") : "all") : view === "worlds" ? "/api/line?scope=all" : null;
  const { lines, setLines, error } = useLines(path, token, tick);
  const news = useMemo(() => ctx.news ?? [], [ctx.news]);
  const ranked = useMemo(() => [...news].sort((a, b) => Number(b.schoolId === mySchool || LOCAL.has(b.schoolId)) - Number(a.schoolId === mySchool || LOCAL.has(a.schoolId)) || b.publishedAt.localeCompare(a.publishedAt)), [news, mySchool]);
  const newsCount = useMemo(() => { const m = new Map<string, number>(); for (const n of news) m.set(n.schoolId, (m.get(n.schoolId) ?? 0) + 1); return m; }, [news]);
  const newsFor = (w: string) => (w === "all" ? ranked : w === "nyc" || w === "boston" ? ranked.filter((n) => metroOf(n.schoolId)?.id === "metro:" + w) : ranked.filter((n) => n.schoolId === w));
  const rooms = ROOMS(mySchool, ctx.schoolMap, ctx.loc);
  const act = lineActs(token, onSignIn, [setLines], flash);
  const react = (n: News) => { tel("news_react", { targetId: n.id, value: n.source }); onDrop({ news: n, world: n.schoolId }); };
  const card = (l: Line) => <LineCard key={l.id} line={l} ctx={ctx} user={user} onLike={() => act(l, "like")} onSave={() => act(l, "save")} onChain={() => onChain(l)}
    onAddon={() => onDrop({ parent: l, addon: true })} onSeal={() => onChain(l)} onFork={() => onDrop({ fork: l, world: user?.school || l.world })} />;
  const pool = (scope === "campus" && mySchool ? newsFor(mySchool) : ranked).slice(0, 16);
  const blended: (Line | News)[] = [];
  if (lines) { let j = 0; lines.forEach((l, i) => { blended.push(l); if (i % 2 === 1 && j < pool.length) blended.push(pool[j++]); }); while (blended.length < 12 && j < pool.length) blended.push(pool[j++]); }
  const item = (x: Line | News) => ("url" in x ? <NewsCard key={x.id} n={x} onReact={react} /> : card(x));
  const empty = <div className="line-empty">{I.drop}<p>No Lines here yet. Drop the first one — plans, afterparties, study groups, game-day meetups.</p></div>;
  return (
    <main className="page line-page">
      <div className="line-head"><h1 className="page-title">Line</h1><span className="line-tag">Ladder · Worlds · Yours · Rooms</span></div>
      <div className="seg line-seg">
        {(["ladder", "worlds", "yours", "chains"] as LineView[]).map((v) => <button key={v} className={view === v ? "on" : ""} onClick={() => { setView(v); setRoom(null); }}>{v === "chains" ? "Rooms" : v[0].toUpperCase() + v.slice(1)}</button>)}
      </div>
      {(view === "ladder" || view === "worlds") && (user ? (
        <button className="drop-bar" onClick={() => onDrop({ world: homeWorld(user) })}><Avatar p={user} cls="face" /><span>Drop a Line…</span><i>{I.drop}</i></button>
      ) : <button className="drop-bar out" onClick={onSignIn}><span className="face empty">{I.user}</span><span>Sign in to drop on the Line</span><i>{I.drop}</i></button>)}
      {view === "ladder" && (
        <>
          <div className="pills tight">
            <button className={"pill" + (scope === "all" ? " on" : "")} onClick={() => setScope("all")}>Everyone</button>
            <button className={"pill" + (scope === "campus" ? " on" : "")} onClick={() => setScope("campus")}>{mySchool ? ctx.schoolMap.get(mySchool)?.short ?? "Your Campus" : "Your Campus"}</button>
          </div>
          {error && <p className="empty">{error}</p>}
          {!lines && !error && <div className="boot sm"><div className="spinner" /></div>}
          {lines && (blended.length ? blended.map(item) : empty)}
        </>
      )}
      {view === "worlds" && <WorldsView ctx={ctx} token={token} user={user} mySchool={mySchool} tick={tick} lines={lines} homePlace={!mySchool && ctx.loc ? homeWorld({ school: "local", location: ctx.loc } as User) : null} onSignIn={onSignIn} onChain={onChain} onDrop={onDrop} flash={flash} react={react} />}
      {view === "yours" && (!user ? <div className="cta"><p>Yours is your profile on the Line: your Lines, event photos, hosted events and everything you’re going to.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div> : (
        <ProfileView handle={user.username} ctx={ctx} token={token} user={user} onEdit={onEdit} onCreate={onCreate} withSaved tick={tick} />
      ))}
      {view === "chains" && (room ? (
        <section className="room">
          <button className="link back" onClick={() => setRoom(null)}>‹ All rooms</button>
          <ChatBox roomId={room} title={rooms.find((r) => r.id === room)?.name ?? "Room"} token={token} user={user} schools={ctx.schoolMap} onSignIn={onSignIn} tall />
        </section>
      ) : (
        <div className="rooms">
          <p className="fine">Rooms are live Lines for your campus, your city and the things you’re into. Jump in and drop a Line.</p>
          {rooms.map((r) => <button key={r.id} className="room-card" onClick={() => { setRoom(r.id); tel("room_open", { value: r.id }); }}><span className="room-ic">#</span><span><b>{r.name.replace("#", "")}</b><small>{r.sub} Line · live</small></span><i>›</i></button>)}
        </div>
      ))}
    </main>
  );
}

/** Worlds: pill-first. "All" + your campus, then trending topic/place pills ranked from real campus news, upcoming events and Lines. */
function WorldsView({ ctx, token, user, mySchool, homePlace, tick, lines, onSignIn, onChain, onDrop, flash, react }: { ctx: Ctx; token: string | null; user: User | null; mySchool: string | null; tick: number; lines: Line[] | null; homePlace?: string | null; onSignIn: () => void; onChain: (l: Line) => void; onDrop: (c: DropCtx) => void; flash: (m: string) => void; react: (n: News) => void }) {
  const [world, setWorld] = useState("all");
  const [allLines, setAllLines] = useState<Line[] | null>(null);
  const [more, setMore] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setReady(true), 40); return () => window.clearTimeout(t); }, []);
  useEffect(() => {
    if (!API) return;
    let live = true;
    api<{ lines: Line[] }>("/api/line?scope=all&limit=100", { token }).then((d) => { if (live) setAllLines(d.lines); }).catch(() => { if (live) setAllLines([]); });
    return () => { live = false; };
  }, [token, tick, lines]);
  const news = useMemo(() => ctx.news ?? [], [ctx.news]);
  const ul = useMemo(() => allLines ?? [], [allLines]);
  const upcoming = useMemo(() => upcomingFor(ctx), [ctx.feed, ctx.now]);
  const pills = useMemo<WPill[]>(() => {
    const now = ctx.now;
    const cands: { id: string; label: string; kind: WKind; test: WMatch }[] = [];
    for (const t of W_TOPICS) cands.push({ id: t.id, label: t.label, kind: "topic", test: worldMatcher(t.id, ctx.schoolMap) });
    for (const p of placeIds(ctx, news, ul, upcoming)) { const key = p.slice(2); if (key === mySchool) continue; cands.push({ id: p, label: placeLabel(key, ctx), kind: "place", test: worldMatcher(p, ctx.schoolMap) }); }
    const scored = cands.map((c) => {
      const ns = news.filter((n) => c.test({ news: n })), ls = ul.filter((l) => c.test({ line: l })), es = upcoming.filter((e) => c.test({ ev: e }));
      const nSources = new Set(ns.map((n) => n.source)).size;
      const heat = ns.reduce((a, n) => a + newsHeat(n, now), 0) * 3 + Math.max(0, nSources - 1) * 1.5 + ls.reduce((a, l) => a + lineHeat(l), 0) * 4 + es.reduce((a, e) => a + evHeat(e, now), 0) * 0.12;
      return { id: c.id, label: c.label, kind: c.kind, heat, weight: 1 as 1 | 2 | 3 | 4, stories: ns.length, lines: ls.length, events: es.length };
    }).filter((c) => (c.kind === "place" ? c.stories + c.lines + c.events >= 3 : c.stories >= 2 || c.lines >= 1 || c.events >= 4));
    scored.sort((a, b) => b.heat - a.heat);
    const top: typeof scored = [];
    let places = 0;
    for (const c of scored) { if (c.kind === "place") { if (places >= 5) continue; places++; } top.push(c); if (top.length >= 16) break; }
    const max = Math.max(...top.map((c) => c.heat), 1e-6);
    for (const c of top) { const r = c.heat / max; c.weight = r >= 0.72 ? 4 : r >= 0.42 ? 3 : r >= 0.18 ? 2 : 1; }
    const count = (id: string) => { const t = worldMatcher(id, ctx.schoolMap); return { stories: news.filter((n) => t({ news: n })).length, lines: ul.filter((l) => t({ line: l })).length, events: upcoming.filter((e) => t({ ev: e })).length }; };
    const head: WPill[] = [{ id: "all", label: "All", kind: "all", heat: 0, weight: 2, ...count("all") }];
    if (mySchool) head.push({ id: mySchool, label: ctx.schoolMap.get(mySchool)?.short ?? "Your Campus", kind: "campus", heat: 0, weight: 2, ...count(mySchool) });
    else if (homePlace && homePlace !== "all") head.push({ id: homePlace, label: WORLD_LABEL(homePlace, ctx.schoolMap), kind: "campus", heat: 0, weight: 2, ...count(homePlace) });
    return [...head, ...top];
  }, [news, ul, upcoming, mySchool, homePlace, ctx.schoolMap, ctx.now]);
  const active = pills.find((p) => p.id === world) ?? pills[0];
  const test = useMemo(() => worldMatcher(active.id, ctx.schoolMap), [active.id, ctx.schoolMap]);
  const wNews = useMemo(() => {
    const l = news.filter((n) => test({ news: n }));
    if (active.id === "all") return [...l].sort((a, b) => Number(b.schoolId === mySchool || LOCAL.has(b.schoolId)) - Number(a.schoolId === mySchool || LOCAL.has(a.schoolId)) || b.publishedAt.localeCompare(a.publishedAt));
    return [...l].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [news, test, active.id, mySchool]);
  const wLines = useMemo(() => ul.filter((l) => test({ line: l })).sort((a, b) => lineHeat(b) - lineHeat(a)), [ul, test]);
  const wEvents = useMemo(() => diverse(byScore(upcoming.filter((e) => test({ ev: e }))), active.id === "all" ? 8 : 10, active.kind === "place" || active.kind === "campus" ? 4 : 2), [upcoming, test, active.id, active.kind]);
  const act = lineActs(token, onSignIn, [setAllLines], flash);
  const card = (l: Line) => <LineCard key={l.id} line={l} ctx={ctx} user={user} onLike={() => act(l, "like")} onSave={() => act(l, "save")} onChain={() => onChain(l)}
    onAddon={() => onDrop({ parent: l, addon: true })} onSeal={() => onChain(l)} onFork={() => onDrop({ fork: l, world: user?.school || l.world })} />;
  const n = (k: number, one: string, many: string) => k + " " + (k === 1 ? one : many);
  const parts = [active.stories ? n(active.stories, "story", "stories") : "", active.lines ? n(active.lines, "Line", "Lines") : "", active.events ? n(active.events, "event", "events") : ""].filter(Boolean);
  const summary = parts.length ? parts.join(" · ") + " trending" : "nothing trending right now";
  const title = active.id === "all" ? "All Worlds" : active.kind === "campus" ? active.label + (mySchool ? " · Your Campus" : " · Near You") : active.label;
  return (
    <>
      <section className={"wpills" + (ready ? " is-ready" : "") + (active.id !== "all" ? " has-focus" : "")} aria-label="Trending worlds">
        <p className="wpills-lede">Trending now · tap a pill to open its world</p>
        <div className="wpill-cloud" role="tablist" aria-label="Trending pills">
          {pills.map((p, i) => {
            const on = p.id === active.id;
            const cnt = p.stories + p.lines + p.events;
            return (
              <button key={p.id} role="tab" aria-selected={on} className={"wpill is-w" + p.weight + (on ? " is-on" : "") + (p.kind === "campus" ? " is-mine" : "")} style={{ ["--pill-i" as string]: i }}
                onClick={() => { setWorld(on && p.id !== "all" ? "all" : p.id); setMore(false); }}>
                {p.kind === "campus" && <i className="wpill-pin" aria-hidden>{I.pin}</i>}
                <span className="wpill-text">{p.label}</span>
                {p.kind !== "all" && p.weight >= 3 && <i className="wpill-hot" aria-hidden>▲</i>}
                <small className="wpill-n">{cnt}</small>
              </button>
            );
          })}
        </div>
      </section>
      <div className="ii1-line-worlds__head wsum"><p className="ii1-line-worlds__tag"><b>{title}</b> · {summary}</p></div>
      {wNews.slice(0, more ? 30 : 4).map((x) => <NewsCard key={x.id} n={x} onReact={react} />)}
      {wNews.length > 4 && <button className="link center more-news" onClick={() => setMore(!more)}>{more ? "Fewer stories" : "More from " + title + " (" + wNews.length + ")"}</button>}
      {wEvents.length > 0 && (
        <section className="wevents">
          <h2 className="page-h">Trending events{active.id === "all" ? "" : " · " + active.label}</h2>
          <div className="wevents-row">{wEvents.map((e) => <EvTile key={e.id} ev={e} ctx={ctx} />)}</div>
        </section>
      )}
      <h2 className="page-h">Lines{active.id === "all" ? "" : " in " + active.label}</h2>
      {!allLines && <div className="boot sm"><div className="spinner" /></div>}
      {allLines && (wLines.length ? wLines.map(card) : <div className="line-empty">{I.drop}<p>No Lines here yet. Drop the first one — plans, afterparties, study groups, game-day meetups.</p></div>)}
    </>
  );
}

function LineCard({ line, ctx, user, onLike, onSave, onChain, onAddon, onSeal, onFork, compact, hideEvent, lite }: { line: Line; ctx: Ctx; user: User | null; onLike: () => void; onSave: () => void; onChain: () => void; onAddon: () => void; onSeal: () => void; onFork: () => void; compact?: boolean; hideEvent?: boolean; lite?: boolean }) {
  const isNews = Boolean(line.eventId && line.eventId.startsWith("news-"));
  const ev = line.eventId && !isNews && !hideEvent ? ctx.feed.events.find((e) => e.id === line.eventId) : null;
  const nw = isNews ? ctx.news?.find((n) => n.id === line.eventId) : null;
  const mine = user && user.id === line.userId;
  const s = ctx.schoolMap.get(line.school);
  const worldLabel = line.world === line.school ? s?.short ?? WORLD_LABEL(line.world, ctx.schoolMap) : WORLD_LABEL(line.world, ctx.schoolMap);
  const shareLine = async () => {
    const url = shareLineUrl(SITE + BASE, line.id, line.username);
    const t = "“" + line.body.slice(0, 120) + "” — " + (line.username ? "@" + line.username : line.name) + " on the five Line";
    tel("line_share", { targetId: line.id });
    try { if (navigator.share) await navigator.share({ text: t, url }); else await navigator.clipboard.writeText(t + " " + url); } catch {}
  };
  const evSrc = ev ? evImg(ev) : "";
  return (
    <article className={"ii1-line-card" + (compact ? " is-compact" : "") + (line.isAddon ? " has-work" : "")}>
      {!compact && <div className="ii1-line-card__brand" aria-hidden>Line</div>}
      <header className="ii1-line-card__head">
        <button type="button" className="ii1-line-card__profile" disabled={!line.username} onClick={(e) => { e.stopPropagation(); if (line.username) PROFILE(line.username); }} aria-label={line.username ? line.name + ", view profile" : line.name}>
          <Avatar p={line} cls="face lav" />
          <span className="ii1-line-card__identity">
            <span className="ii1-line-card__name-row"><strong className="ii1-line-card__name">{line.name}</strong></span>
            <span className="ii1-line-card__meta-row">{line.username && <span className="ii1-line-card__handle">@{line.username}</span>}<time className="ii1-line-card__time" dateTime={line.createdAt}>{ago(line.createdAt)}</time></span>
          </span>
        </button>
        <span className="ii1-line-card__badges">
          {line.expiresAt && <span className="ii1-line-card__live">Live 24h</span>}
          {line.isAddon && <span className="ii1-line-card__work-badge">Add on</span>}
          {!line.parentId && <span className="ii1-line-card__work-badge">{worldLabel}</span>}
        </span>
      </header>
      {line.forkFromId && <p className="ii1-line-card__fork">{I.fork} Forked from {line.forkHandle ? "@" + line.forkHandle : line.forkName}</p>}
      <p className={"ii1-line-card__body" + (compact ? " is-compact" : "")}>{line.body}</p>
      {line.imageUrl && <img className="ii1-line-card__photo" src={line.imageUrl} alt="" loading="lazy" />}
      {ev && <button className="lev" onClick={() => ctx.open(ev)}>{evSrc && <img src={evSrc} alt="" />}<span><b>{ev.title}</b><small>{ctx.schoolMap.get(ev.school)?.short ?? "Campus"} · {badge(ev)}</small></span></button>}
      {nw && <a className="lnews" href={nw.url} target="_blank" rel="noopener noreferrer">{nw.image && <img src={nw.image} alt="" referrerPolicy="no-referrer" loading="lazy" />}<span><small>{nw.source} · {nw.schoolName}</small><b>{nw.title}</b></span><i>{I.ext}</i></a>}
      {!compact && (
        <div className="ii1-line-rail"><div className="ii1-line-rail__actions">
          <span className="ii1-line-rail__pair"><button className={"ii1-post__action" + (line.liked ? " is-on" : "")} onClick={onLike} aria-label="Love" aria-pressed={line.liked}>{line.liked ? I.heartOn : I.heart}</button>{line.likes > 0 && <span className="ii1-post__count">{line.likes}</span>}</span>
          {!lite && <span className="ii1-line-rail__pair"><button className="ii1-post__action" onClick={onSeal} aria-label="Seal (reply)">{I.seal}</button>{line.seals > 0 && <span className="ii1-post__count">{line.seals}</span>}</span>}
          {!lite && mine && !line.parentId && <span className="ii1-line-rail__pair"><button className="ii1-post__action" onClick={onAddon} aria-label="Add on">{I.addon}</button>{line.addons > 0 && <span className="ii1-post__count">{line.addons}</span>}</span>}
          {!lite && <span className="ii1-line-rail__pair"><button className="ii1-post__action" onClick={onFork} aria-label="Fork to your Ladder">{I.fork}</button>{line.forks > 0 && <span className="ii1-post__count">{line.forks}</span>}</span>}
          <span className="ii1-line-rail__pair"><button className={"ii1-post__action" + (line.saved ? " is-on" : "")} onClick={onSave} aria-label="Save" aria-pressed={line.saved}>{line.saved ? I.bookmarkOn : I.bookmark}</button></span>
          <span className="ii1-line-rail__pair"><button className="ii1-post__action" onClick={shareLine} aria-label="Share">{I.share}</button></span>
        </div></div>
      )}
      {!compact && !lite && !line.parentId && line.seals + line.addons > 0 && <button className="ii1-line-card__tm-teaser" onClick={onChain}>Chain · {line.seals} {line.seals === 1 ? "seal" : "seals"}{line.addons ? " · " + line.addons + " add-on" + (line.addons > 1 ? "s" : "") : ""} ›</button>}
    </article>
  );
}

/** A real campus news story (from campus-news.json), shown on the Line with attribution + external link. */
function NewsCard({ n, onReact }: { n: News; onReact: (n: News) => void }) {
  const [imgOk, setImgOk] = useState(Boolean(n.image));
  return (
    <article className="ii1-line-card news-card">
      <div className="ii1-line-card__brand">Campus News</div>
      <header className="ii1-line-card__head">
        <span className="ii1-line-card__profile">
          <span className="face lav news-mark" style={{ background: hue(n.schoolId) }}>{initials(n.source.replace(/^The\s+/i, ""))}</span>
          <span className="ii1-line-card__identity">
            <span className="ii1-line-card__name-row"><strong className="ii1-line-card__name">{n.source}</strong></span>
            <span className="ii1-line-card__meta-row"><span className="ii1-line-card__handle">{n.schoolName}</span><time className="ii1-line-card__time" dateTime={n.publishedAt}>{ago(n.publishedAt)}</time></span>
          </span>
        </span>
        <span className="ii1-line-card__badges"><span className="ii1-line-card__work-badge">News</span></span>
      </header>
      <a className="news-link" href={n.url} target="_blank" rel="noopener noreferrer" onClick={() => tel("news_click", { targetId: n.id, value: n.source })}>
        {imgOk && n.image && <img className="ii1-line-card__photo news-img" src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />}
        <b className="news-title">{decode(n.title)}</b>
        {n.summary && <span className="news-sum">{decode(n.summary)}</span>}
      </a>
      <div className="ii1-line-card__actions">
        <a className="ii1-line-card__action" href={n.url} target="_blank" rel="noopener noreferrer">Read on {n.source} {I.ext}</a>
        <button className="ii1-line-card__action is-drop" onClick={() => onReact(n)}>{I.drop} React · Drop a Line</button>
      </div>
    </article>
  );
}

function DropSheet({ ctx, token, user, feed, schoolMap, onClose, onDone }: { ctx: DropCtx; token: string; user: User; feed: Feed; schoolMap: Map<string, School>; onClose: () => void; onDone: () => void }) {
  const [body, setBody] = useState("");
  const [world, setWorld] = useState(ctx.world || (ctx.event ? ctx.event.school : homeWorld(user)));
  const [expiry, setExpiry] = useState<"keep" | "24h">("keep");
  const [photo, setPhoto] = useState<string | null>(null);
  const [event, setEvent] = useState<Ev | null>(ctx.event ?? null);
  const [news, setNews] = useState<News | null>(ctx.news ?? null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const mode = ctx.fork ? "Fork" : ctx.addon ? "Add on" : ctx.parent ? "Seal" : "Drop";
  const worlds = [...new Set([ctx.world, homeWorld(user), user.school, ...BASE_WORLDS, "all"].filter((w): w is string => Boolean(w) && w !== "other" && w !== "local"))];
  const submit = async () => {
    setBusy(true); setError("");
    try {
      await api("/api/line", { method: "POST", token, body: JSON.stringify({ body, world, expiry, image: photo, eventId: event?.id ?? news?.id, parentId: ctx.parent?.id, isAddon: ctx.addon || undefined, forkFromId: ctx.fork?.id }) });
      onDone();
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet dropsheet" role="dialog" aria-modal="true" aria-label={mode + " a Line"} onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>Cancel</button>} center={<b className="drop-title">{I.drop} {mode === "Drop" ? "Drop a Line" : mode}</b>} right={<button className="btn-primary sm" disabled={busy || !body.trim() || body.length > 280} onClick={submit}>{busy ? "Dropping…" : mode}</button>} />
        {(ctx.parent || ctx.fork) && <div className="drop-ctx">{mode === "Fork" ? "Forking to your Ladder from" : mode === "Add on" ? "Adding on to your Line" : "Sealing a chain by"} <b>@{(ctx.fork || ctx.parent)!.username || (ctx.fork || ctx.parent)!.name}</b>: “{(ctx.fork || ctx.parent)!.body.slice(0, 90)}”</div>}
        <div className="drop-compose">
          <Avatar p={user} cls="face lav" />
          <textarea autoFocus value={body} onChange={(e) => setBody(e.target.value.slice(0, 300))} placeholder={mode === "Seal" ? "Seal this chain…" : mode === "Add on" ? "Add on to this Line…" : mode === "Fork" ? "Fork it with your take…" : news ? "Your take on this story…" : "Drop a Line… plans, afterparties, study groups, event photos, who’s going?"} rows={4} />
        </div>
        <div className={"count" + (body.length > 280 ? " over" : "")}>{280 - body.length}</div>
        {photo && <div className="drop-photo"><img src={photo} alt="" /><button onClick={() => setPhoto(null)} aria-label="Remove photo">{I.close}</button></div>}
        {event && <div className="lev static">{(event.img || event.imageUrl) && <img src={evImg(event)} alt="" />}<span><b>{event.title}</b><small>{schoolMap.get(event.school)?.short} · {badge(event)}</small></span><button onClick={() => setEvent(null)} aria-label="Remove event">{I.close}</button></div>}
        {news && <div className="lnews static">{news.image && <img src={news.image} alt="" referrerPolicy="no-referrer" />}<span><small>{news.source} · {news.schoolName}</small><b>{decode(news.title)}</b></span><button onClick={() => setNews(null)} aria-label="Remove story">{I.close}</button></div>}
        <div className="drop-tools">
          <button onClick={() => fileRef.current?.click()}>{I.photo} Photo</button>
          {!event && !news && <EventAttach feed={feed} onPick={setEvent} />}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPhoto(await shrink(f, 900, 130000)); } catch (x) { setError((x as Error).message); } }} />
        </div>
        {!ctx.parent && (
          <>
            <p className="drop-label">World</p>
            <div className="pills tight drop-worlds">{worlds.map((w) => <button key={w} type="button" className={"pill" + (world === w ? " on" : "")} onClick={() => setWorld(w)}>{w === user.school ? "Your Campus" : WORLD_LABEL(w, schoolMap)}</button>)}</div>
            <p className="drop-label">Lasts</p>
            <div className="seg mini"><button type="button" className={expiry === "keep" ? "on" : ""} onClick={() => setExpiry("keep")}>Until archived</button><button type="button" className={expiry === "24h" ? "on" : ""} onClick={() => setExpiry("24h")}>24h · LIVE</button></div>
          </>
        )}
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
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>‹ Back</button>} center={<b className="drop-title">Chain</b>} right={<ShareIconButton label="Share this chain" onClick={() => openShare({ kind: "line", url: shareLineUrl(SITE, head.id, user?.username || head.username), body: head.body, name: head.name, handle: head.username, avatarUrl: head.avatarUrl ?? null, imageUrl: head.imageUrl ?? null, chain: true })} />} />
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

function MyEvents({ ctx, user, onSignIn, onLocation }: { ctx: Ctx; user: User | null; onSignIn: () => void; onLocation: () => void }) {
  const going = ctx.feed.events.filter((e) => ctx.going.has(e.id));
  const saved = ctx.feed.events.filter((e) => ctx.saved.has(e.id) && !ctx.going.has(e.id));
  const curated = curate(ctx.feed.events, ctx.now, ctx.loc, 12);
  return (
    <main className="page">
      <header className="page-hd"><h1 className="page-title">My List</h1><p className="page-sub">{going.length} going · {saved.length} saved{ctx.loc ? " · curated for " + ctx.locShort : ""}</p></header>
      {!user && <div className="cta"><p>Sign in to RSVP, see who else is going, and drop Lines before the event.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div>}
      <h2 className="page-h">Going <small>{going.length}</small></h2>
      {going.length ? <Grid events={going} ctx={ctx} /> : <p className="empty">Tap “I’m Going” on any event and it lands here.</p>}
      <h2 className="page-h">Saved <small>{saved.length}</small></h2>
      {saved.length ? <Grid events={saved} ctx={ctx} /> : <p className="empty">Tap the heart on any card to pin it here.</p>}
      <section className="curated">
        <div className="curated-hd">
          <div><h2 className="page-h">Events Near You{ctx.locShort ? " · " + ctx.locShort : ""}</h2><p className="page-sub">Campus events, city nights, parties, workshops and local college basketball, picked from {ctx.loc ? localSchools(ctx.loc).length : 0} nearby calendars.</p></div>
          <button className="chip-btn" onClick={onLocation}>{I.pin} {ctx.loc ? "Change" : "Set location"}</button>
        </div>
        {!ctx.loc && <button className="loc-cta" onClick={onLocation}>{I.locate}<span><b>Where are you?</b><small>Pick a campus or city, or use your current location</small></span><i>›</i></button>}
        {ctx.loc && !curated.length && <p className="empty">Nothing upcoming near you right now. New events land every weekday morning.</p>}
        <Grid events={curated.slice(0, curated.length - (curated.length % 3))} ctx={ctx} />
      </section>
    </main>
  );
}

/* ------------------------------------------------------------ trending: festive board */
type TTheme = { id: string; label: string; emoji: string; festive: boolean; days: number; re?: RegExp; sn?: RegExp; wid?: string };
/** Festive + seasonal themes are matched against real titles, categories and descriptions in feed.json. A pill only shows when real upcoming events match it. */
const T_THEMES: TTheme[] = [
  { id: "markets", label: "Holiday Markets", emoji: "🛍️", festive: true, days: 28, re: /\b(holiday|christmas|winter) (market|fair|bazaar|pop-?up|shop|village|farmers market)|show (and|&|&amp;) sale|craft (fair|market)|makers? market|artisan market|gift (market|fair)|\bbazaar\b/i },
  { id: "lights", label: "Tree Lightings & Lights", emoji: "🎄", festive: true, days: 28, re: /tree[- ]light|lighting (of|ceremony)|lantern|menorah|illuminat|(holiday|winter) lights|wonderlights|festive friday|light up the night|celebrations? of light|bright lights/i },
  { id: "music", label: "Carols & Winter Concerts", emoji: "🎶", festive: true, days: 28, re: /nutcracker|\bcarols?\b|messiah|(winter|holiday|christmas) (concert|pops|brasstacular|spectacular|sing|music|brass)|candlelight|\brevels\b|sounds of the season|brasstacular|rockettes|holidays at/i, sn: /holiday concert|carols|nutcracker|christmas caroling/i },
  { id: "skating", label: "Ice Skating", emoji: "⛸️", festive: true, days: 28, re: /\bskat(e|es|ing)\b|ice rink|\bglice\b/i },
  { id: "parties", label: "Holiday Parties", emoji: "🎉", festive: true, days: 28, re: /holiday (party|celebration|social|bash|mixer|gathering|reception|open house|get-?together|toy drive)|ugly sweater|secret santa|winter (formal|ball|gala|weekend|party|social|warm-up|reception|welcome)|white elephant|christmas (party|cocoa|mixer)|\bcocoa\b|hot chocolate|friendsgiving|\bfestive\b|interschool mixer|warm bites/i, sn: /holiday party|ugly sweater|hot (cocoa|chocolate)|holiday celebration/i },
  { id: "crafts", label: "Holiday Crafts", emoji: "🎁", festive: true, days: 28, re: /holiday (card|craft|cookies?|centerpiece|gift|book swap)|cookie decorat|ornaments?|gift (making|wrapping)|wreath|macram|candle-making|handmade holiday|winter silhouettes|zine workshop/i },
  { id: "nye", label: "New Year’s", emoji: "🎆", festive: true, days: 28, re: /new year|\bnye\b|countdown|ball drop|first day hike/i },
  { id: "faith", label: "Christmas", emoji: "🕯️", festive: true, days: 28, re: /christmas|xmas|nativity|\badvent\b|hanukkah|chanukah|menorah|kwanzaa|posadas?|lessons and carols|epiphany/i },
  { id: "solstice", label: "Winter Solstice", emoji: "❄️", festive: true, days: 28, re: /solstice|midwinter|winter (lantern|wonder|silhouettes?|walk|art show)/i, sn: /winter solstice/i },
  { id: "finals", label: "Finals Study Breaks", emoji: "📚", festive: true, days: 14, re: /study break|finals? (week|prep|survival|breakfast|party)|de-?stress|stress ?busters?|late night breakfast|primal scream|therapy (dog|animal)s?|pup pop-?up|paws &|coloring|\bpuzzles?\b|body-?doubling|end[- ]of[- ](the[- ])?semester|into finals|study (space|night)|fireplace study|deans and donuts/i },
  { id: "break", label: "Winter Break", emoji: "⛄", festive: true, days: 28, re: /winter (break|recess|session|welcome|warm-up)|wintersession|j-?term|january term|intersession|break trip/i },
  { id: "t:basketball", label: "Basketball", emoji: "🏀", festive: false, days: 10, wid: "t:basketball" },
  { id: "t:arts", label: "Music & Arts", emoji: "🎭", festive: false, days: 10, wid: "t:arts" },
  { id: "t:film", label: "Film & Theater", emoji: "🎬", festive: false, days: 10, wid: "t:film" },
  { id: "t:ai", label: "AI & Tech", emoji: "🤖", festive: false, days: 10, wid: "t:ai" },
  { id: "t:parties", label: "Parties", emoji: "🪩", festive: false, days: 10, wid: "t:parties" },
  { id: "t:workshops", label: "Workshops", emoji: "🛠️", festive: false, days: 10, wid: "t:workshops" },
  { id: "t:talks", label: "Talks & Ideas", emoji: "💬", festive: false, days: 10, wid: "t:talks" },
];
const T_CORE = /christmas|holiday|carol|nutcracker|solstice|hanukkah|menorah|tree[- ]light|new year|festive|cocoa|lantern|candlelight|revels|messiah|winter (wonder|market|show|concert|break)|skate|ugly sweater|wreath|ornament/i;
const T_NOISE = /closing|closes early|clos(ed|ure)|holiday hours|\boffice\b|calendar|deadline|tuition|housing|recess for|commencement|orientation|registration|application|courses? (begin|end)|begins\.?$|ends\.?$|\bdue\b/i;
const tNoise = (e: Ev) => DULL.test(e.title) || DULL.test(e.category || "") || T_NOISE.test(decode(e.title)) || /observance|^holidays?$|religious|academic calendar|dates/i.test(decode(e.category || "")) || (e.allDay && !e.location && e.snippet.length < 100);
/** "Tonight 7pm", "Tomorrow 2pm", "Sat 7pm", "Dec 24 · 7pm". */
function shortWhen(e: Ev, now: number): string {
  const s = new Date(e.start);
  const diff = Math.round((Date.parse(dayKey(s)) - Date.parse(dayKey(new Date(now)))) / 864e5);
  const t = e.allDay ? "" : fmtTime(s).replace(":00", "").replace(/\s/g, "").toLowerCase();
  const hr = Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(s)) % 24;
  if (diff <= 0) return (!e.allDay && hr >= 17 ? "Tonight" : "Today") + (t ? " " + t : "");
  if (diff === 1) return "Tomorrow" + (t ? " " + t : "");
  if (diff < 7) return new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(s) + (t ? " " + t : "");
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(s) + (t ? " · " + t : "");
}
type Act = { going: number; lines: number; faces: Person[] };
const EV_ID_OK = /^[A-Za-z0-9_:-]{1,64}$/;
/** Going counts, Line counts and a few faces for the cards on screen: one batched request, refreshed live. */
function useActivity(ids: string[], going: Set<string>) {
  const [map, setMap] = useState<Record<string, Act>>({});
  const key = ids.filter((i) => EV_ID_OK.test(i)).slice(0, 160).join(",");
  const load = useCallback(() => {
    if (!API || !key) return;
    const all = key.split(",");
    for (let i = 0; i < all.length; i += 80) {
      api<{ items: Record<string, Act> }>("/api/events/activity?ids=" + encodeURIComponent(all.slice(i, i + 80).join(","))).then((d) => setMap((m) => ({ ...m, ...d.items }))).catch(() => {});
    }
  }, [key]);
  useEffect(() => { load(); const t = window.setInterval(load, 25000); return () => window.clearInterval(t); }, [load]);
  const gk = [...going].sort().join(",");
  useEffect(() => { const t = window.setTimeout(load, 900); return () => window.clearTimeout(t); }, [gk]); // eslint-disable-line react-hooks/exhaustive-deps
  return { map, loaded: Object.keys(map).length > 0 };
}
type TPill = { id: string; label: string; emoji: string; n: number; festive: boolean };
function TCard({ ev, idx, ctx, act, ready, menu, setMenu }: { ev: Ev; idx: number; ctx: Ctx; act?: Act; ready: boolean; menu: boolean; setMenu: (id: string | null) => void }) {
  const school = ctx.schoolMap.get(ev.school);
  const isGoing = ctx.going.has(ev.id);
  const place = decode(ev.location).split(" · ")[0].trim();
  const city = school ? (school.city ? school.town : school.short) : "";
  const going = Math.max(act?.going ?? 0, isGoing ? 1 : 0);
  const shape = ["4 / 5", "1 / 1", "5 / 6", "4 / 5", "6 / 5", "1 / 1"][idx % 6];
  const src = evImg(ev);
  const saved = ctx.saved.has(ev.id);
  const where = isAway(ev) ? place : [place, city].filter(Boolean).join(" · ") || city;
  return (
    <article className={"tcard" + (isGoing ? " is-in" : "")} data-ev={ev.id}>
      <button className="tc-poster" style={{ aspectRatio: shape }} onClick={() => ctx.tapSheet?.(ev)} aria-label={"Tap in to " + decode(ev.title)}>
        {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="ph" style={{ background: hue(ev.school) }} />}
      </button>
      <button className="tc-more" aria-label="More options" aria-expanded={menu} onClick={(x) => { x.stopPropagation(); setMenu(menu ? null : ev.id); }}>•••</button>
      {menu && (
        <div className="tc-menu" role="menu" onClick={(x) => x.stopPropagation()}>
          <button role="menuitem" onClick={() => { setMenu(null); ctx.share?.(ev); }}>{I.share}<span>Share Tap-In link</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); ctx.toggleSave(ev); }}>{saved ? I.bookmarkOn : I.bookmark}<span>{saved ? "Saved" : "Save"}</span></button>
        </div>
      )}
      <button className="tc-body" onClick={() => ctx.tapSheet?.(ev)}>
        <small className="tc-when">{shortWhen(ev, ctx.now)}</small>
        <b>{decode(ev.title)}</b>
        {where && <small className="tc-where">{where}</small>}
      </button>
      <div className="tc-social">
        {!ready ? <span className="tc-skel" /> : (
          <>
            {(act?.faces?.length ?? 0) > 0 && <span className="tc-faces">{act!.faces.slice(0, 3).map((f) => <Avatar key={f.id || f.name} p={f} cls="face" />)}</span>}
            <span className="tc-going">{going > 0 ? going + " going" : "Be the first"}</span>
            <span className="tc-lines" title="Lines">{I.chat}{act?.lines ?? 0}</span>
          </>
        )}
      </div>
      {isGoing ? (
        <div className="tc-in"><span className="tc-in-ok">{I.check} You’re in</span><button className="tc-line" onClick={() => ctx.openLine?.(ev)}>Open Line</button></div>
      ) : <button className="tc-tap" onClick={() => ctx.tapIn?.(ev)}>Tap In</button>}
    </article>
  );
}
function TrendingView({ ctx, onLocation }: { ctx: Ctx; onLocation: () => void }) {
  const { feed, now, schoolMap } = ctx;
  const [sel, setSel] = useState("all");
  const [more, setMore] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    if (!API) return;
    let live = true;
    const go = () => api<{ lines: Line[] }>("/api/line?scope=all&limit=100").then((d) => { if (live) setLines(d.lines); }).catch(() => {});
    go(); const t = window.setInterval(go, 60000);
    return () => { live = false; window.clearInterval(t); };
  }, []);
  useEffect(() => { if (!menu) return; const c = () => setMenu(null); window.addEventListener("click", c); return () => window.removeEventListener("click", c); }, [menu]);
  const { map: act, loaded } = useActivity(ids, ctx.going);
  /* Real upcoming events only. The 60s clock re-runs this, so an event leaves Trending the minute it starts or ends. */
  const tagged = useMemo(() => {
    const fns = T_THEMES.map((t) => (t.wid ? worldMatcher(t.wid, schoolMap) : null));
    const out: { e: Ev; tags: number[]; festive: boolean }[] = [];
    for (const e of feed.events) {
      const st = Date.parse(e.start);
      if (!(st > now) || st > now + 28 * 864e5 || endMs(e) <= now || tNoise(e)) continue;
      const head = decode(e.title) + " " + decode(e.category || "");
      const tags: number[] = [];
      let festive = false;
      T_THEMES.forEach((t, i) => {
        if (st > now + t.days * 864e5) return;
        const hit = t.wid ? fns[i]!({ ev: e }) : Boolean(t.re && t.re.test(head)) || Boolean(t.sn && t.sn.test(e.snippet || ""));
        if (hit) { tags.push(i); if (t.festive) festive = true; }
      });
      if (tags.length || st < now + 7 * 864e5) out.push({ e, tags, festive });
    }
    return out;
  }, [feed, now, schoolMap]);
  const model = useMemo(() => {
    const locSet = ctx.loc ? new Set(localSchools(ctx.loc)) : null;
    const lineBy = new Map<string, number>();
    for (const l of lines) if (l.eventId) lineBy.set(l.eventId, (lineBy.get(l.eventId) ?? 0) + 1);
    const heat = (e: Ev) => {
      const h = (Date.parse(e.start) - now) / 36e5;
      const prox = h < 24 ? 1.6 : h < 72 ? 1.3 : h < 168 ? 1.1 : 0.85;
      const a = act[e.id];
      return (Math.max(1, score(e)) * prox + (T_CORE.test(decode(e.title)) ? 6 : 0) + (a ? a.going * 3 + a.lines * 2 : 0) + (lineBy.get(e.id) ?? 0) * 2) * (locSet?.has(e.school) ? 2.2 : 1);
    };
    const rank = (l: Ev[]) => [...l].sort((a, b) => heat(b) - heat(a));
    const fns = T_THEMES.map((t) => (t.wid ? worldMatcher(t.wid, schoolMap) : null));
    const cands = T_THEMES.map((t, i) => {
      const evs = rank(tagged.filter((x) => x.tags.includes(i)).map((x) => x.e));
      const lh = lines.filter((l) => (t.wid ? fns[i]!({ line: l }) : Boolean(t.re && t.re.test(l.body)))).reduce((s, l) => s + lineHeat(l), 0) * 4;
      const h = (evs.slice(0, 8).reduce((s, e) => s + heat(e), 0) + lh) * (t.festive ? 1.7 : 1);
      let label = t.label;
      if (t.id === "faith") {
        const txt = evs.map((e) => decode(e.title) + " " + decode(e.category || "")).join(" ").toLowerCase();
        const w = [/christmas|nativity|advent|xmas/.test(txt) ? "Christmas" : "", /hanukkah|chanukah|menorah/.test(txt) ? "Hanukkah" : "", /kwanzaa/.test(txt) ? "Kwanzaa" : ""].filter(Boolean);
        if (w.length) label = w.slice(0, 2).join(" & ");
      }
      return { i, t, evs, h, label };
    }).filter((c) => c.evs.length >= (c.t.festive ? 1 : 4));
    cands.sort((a, b) => b.h - a.h);
    // Calm and festive: up to four festive themes, then the single hottest everyday theme.
    // Pick festive themes greedily so the pills cover different things, not the same events twice.
    const left = cands.filter((c) => c.t.festive), fest: typeof cands = [], covered = new Set<string>();
    while (fest.length < 4 && left.length) {
      let bi = 0, bh = -1;
      left.forEach((c, i) => { const h = c.evs.filter((e) => !covered.has(e.id)).slice(0, 8).reduce((s, e) => s + heat(e), 0) * (1 + Math.min(1, c.evs.length / 12) * 0.2); if (h > bh) { bh = h; bi = i; } });
      const c = left.splice(bi, 1)[0]; fest.push(c); c.evs.slice(0, 12).forEach((e) => covered.add(e.id));
    }
    const top = [...fest, ...cands.filter((c) => !c.t.festive).slice(0, 1)];
    const pills: TPill[] = top.map((c) => ({ id: c.t.id, label: c.label, emoji: c.t.emoji, n: c.evs.length, festive: c.t.festive }));
    const festiveAll = rank(tagged.filter((x) => x.festive).map((x) => x.e));
    const festiveIds = new Set(festiveAll.map((e) => e.id));
    const general = rank(tagged.filter((x) => !festiveIds.has(x.e.id) && Date.parse(x.e.start) < now + 7 * 864e5).map((x) => x.e));
    let board: { title?: string; sub?: string; list: Ev[]; more: number }[] = [];
    const cur = sel === "all" || (sel === "near" && locSet) || cands.some((c) => c.t.id === sel && top.includes(c)) ? sel : "all";
    if (cur === "all") {
      const f = diverse(festiveAll, 14, 4), g = diverse(general, festiveAll.length ? 8 : 14, 2);
      if (f.length) board.push({ title: "This festive season", sub: festiveAll.length + " coming up · tap in and bring people", list: f, more: 0 });
      board.push({ title: f.length ? "Also happening" : "Trending this week", list: g, more: 0 });
    } else if (cur === "near") {
      const list = locSet ? rank(tagged.filter((x) => locSet.has(x.e.school)).map((x) => x.e)) : [];
      const l = diverse(list, more ? 60 : 24, 8);
      board.push({ title: "Near you" + (ctx.locShort ? " · " + ctx.locShort : ""), list: l, more: Math.max(0, list.length - l.length) });
    } else {
      const c = cands.find((x) => x.t.id === cur);
      const l = c ? diverse(c.evs, more ? 60 : 24, 6) : [];
      if (c) board.push({ title: c.label, sub: c.evs.length + (c.evs.length === 1 ? " event" : " events") + " coming up", list: l, more: Math.max(0, c.evs.length - l.length) });
    }
    board = board.filter((b) => b.list.length);
    const vis = board.flatMap((b) => b.list.map((e) => e.id));
    const rankIds = top.flatMap((c) => c.evs.slice(0, 4).map((e) => e.id));
    return { pills, board, ids: [...new Set([...vis, ...rankIds])].slice(0, 80) };
  }, [tagged, act, lines, sel, more, ctx.loc, ctx.locShort, now, schoolMap]);
  const idsKey = model.ids.join(",");
  useEffect(() => { setIds(model.ids); }, [idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = sel === "all" || (sel === "near" && ctx.loc) || model.pills.some((p) => p.id === sel) ? sel : "all";
  const pick = (id: string) => { setMore(false); setMenu(null); setSel(id); };
  let k = 0;
  return (
    <main className="page trending">
      <header className="page-hd"><h1 className="page-title">Trending</h1><p className="page-sub"><span className="live-dot sm">LIVE</span> What’s coming up, updated as it happens · {fmtTime(new Date(now))} ET</p></header>
      <nav className="tpills" aria-label="Trending themes">
        <button className={"tpill" + (cur === "all" ? " on" : "")} onClick={() => pick("all")}>All</button>
        <button className={"tpill" + (cur === "near" ? " on" : "")} onClick={() => (ctx.loc ? pick("near") : onLocation())}>{I.pin}<span>Near you</span></button>
        {model.pills.map((p) => (
          <button key={p.id} className={"tpill" + (p.festive ? " fest" : "") + (cur === p.id ? " on" : "")} onClick={() => pick(p.id)}>
            <i aria-hidden>{p.emoji}</i><span>{p.label}</span><small>{p.n}</small>
          </button>
        ))}
      </nav>
      {model.board.length === 0 && <p className="empty">{cur === "near" ? "Nothing coming up near you yet. Try All." : "Nothing trending right now. Check back soon."}</p>}
      {model.board.map((b, bi) => (
        <section className="tboard" key={bi + (b.title || "")}>
          {b.title && <div className="tb-hd"><h2>{b.title}</h2>{b.sub && <p>{b.sub}</p>}</div>}
          <div className="tmasonry">{b.list.map((e) => <TCard key={e.id} ev={e} idx={k++} ctx={ctx} act={act[e.id]} ready={loaded || !API} menu={menu === e.id} setMenu={setMenu} />)}</div>
          {b.more > 0 && <button className="tb-more" onClick={() => setMore(true)}>Show more</button>}
        </section>
      ))}
    </main>
  );
}

/* ------------------------------------------------------------ trending: Top 10 by category (preview) */
const TOP10 = true;
const T10_PARTY = /\bpart(y|ies)\b|mixer|nightlife|\bdj\b|club night|karaoke|happy hour|after ?party|dance (night|party)|\bformal\b|\bgala\b|\bball\b|\brave\b|soir[eé]e|open mic|trivia|game night|bar crawl|comedy|late night/i;
const T10_COMM = /volunteer|community (service|garden|meal)|yoga|fitness|meditat|\bwalk\b|\bhike\b|\btour\b|outdoor|garden|\bpark\b|wellness|run club|climb|skat(e|ing)|\bswim\b|rec(reation)? (night|center)/i;
const T10_FOOD = /\bfood\b|dinner|brunch|lunch|breakfast|cookies?|cocoa|hot chocolate|donuts?|pizza|snacks?|coffee|tasting|\bbak(e|ing)\b|feast|potluck|dining|farmers market|wine|dessert|cider/i;
type T10Def = { id: string; label: string; days: number; test: (e: Ev, head: string, festive: boolean, study: boolean) => boolean };
// First match wins, so an event shows up in one row only. Every test runs on real titles, categories and tags from feed.json.
const T10_ROWS: T10Def[] = [
  { id: "festive", label: "Tinsel-tied picks", days: 28, test: (_e, _h, f) => f },
  { id: "study", label: "Study Breaks", days: 14, test: (_e, _h, _f, s) => s },
  { id: "food", label: "Food", days: 14, test: (e, h) => T10_FOOD.test(h) && genre(e) !== "Sports" },
  { id: "parties", label: "Parties & Nightlife", days: 14, test: (e, h) => T10_PARTY.test(decode(e.title)) || /party|nightlife|dance|social event/i.test(decode(e.category || "")) },
  { id: "sports", label: "Sports", days: 14, test: (e) => genre(e) === "Sports" },
  { id: "arts", label: "Music & Arts", days: 14, test: (e) => genre(e) === "Shows & Music" || genre(e) === "Art & Exhibits" },
  { id: "talks", label: "Talks & Career", days: 14, test: (e) => genre(e) === "Talks & Ideas" || genre(e) === "Workshops & Hackathons" },
  { id: "community", label: "Community & Outdoors", days: 14, test: (e, h) => T10_COMM.test(h) },
];
function T10Card({ ev, rank, ctx, act, ready, menu, setMenu }: { ev: Ev; rank: number; ctx: Ctx; act?: Act; ready: boolean; menu: boolean; setMenu: (id: string | null) => void }) {
  const school = ctx.schoolMap.get(ev.school);
  const isGoing = ctx.going.has(ev.id);
  const place = decode(ev.location).split(" · ")[0].trim();
  const city = school ? (school.city ? school.town : school.short) : "";
  const going = Math.max(act?.going ?? 0, isGoing ? 1 : 0);
  const src = evImg(ev);
  const saved = ctx.saved.has(ev.id);
  const where = isAway(ev) ? place : [place, city].filter(Boolean).join(" · ") || city;
  return (
    <article className={"t10-item" + (rank === 10 ? " ten" : "") + (isGoing ? " is-in" : "")} data-ev={ev.id}>
      <div className="t10-stage">
        <span className="t10-num" aria-hidden>{rank}</span>
        <button className="t10-poster" onClick={() => ctx.tapSheet?.(ev)} aria-label={"Number " + rank + ": " + decode(ev.title)}>
          {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="ph" style={{ background: hue(ev.school) }} />}
        </button>
        <button className="tc-more" aria-label="More options" aria-expanded={menu} onClick={(x) => { x.stopPropagation(); setMenu(menu ? null : ev.id); }}>•••</button>
        {menu && (
          <div className="tc-menu" role="menu" onClick={(x) => x.stopPropagation()}>
            <button role="menuitem" onClick={() => { setMenu(null); ctx.share?.(ev); }}>{I.share}<span>Share Tap-In link</span></button>
            <button role="menuitem" onClick={() => { setMenu(null); ctx.toggleSave(ev); }}>{saved ? I.bookmarkOn : I.bookmark}<span>{saved ? "Saved" : "Save"}</span></button>
          </div>
        )}
      </div>
      <div className="t10-info">
        <button className="tc-body" onClick={() => ctx.tapSheet?.(ev)}>
          <small className="tc-when">{shortWhen(ev, ctx.now)}</small>
          <b>{decode(ev.title)}</b>
          {where && <small className="tc-where">{where}</small>}
        </button>
        <div className="tc-social">
          {!ready ? <span className="tc-skel" /> : (
            <>
              {(act?.faces?.length ?? 0) > 0 && <span className="tc-faces">{act!.faces.slice(0, 3).map((f) => <Avatar key={f.id || f.name} p={f} cls="face" />)}</span>}
              <span className="tc-going">{going > 0 ? going + " going" : "Be the first"}</span>
              <span className="tc-lines" title="Lines">{I.chat}{act?.lines ?? 0}</span>
            </>
          )}
        </div>
        {isGoing ? (
          <div className="tc-in"><span className="tc-in-ok">{I.check} You’re in</span><button className="tc-line" onClick={() => ctx.openLine?.(ev)}>Open Line</button></div>
        ) : <button className="tc-tap" onClick={() => ctx.tapIn?.(ev)}>Tap In</button>}
      </div>
    </article>
  );
}
function Top10View({ ctx, onLocation }: { ctx: Ctx; onLocation: () => void }) {
  const { feed, now } = ctx;
  const [menu, setMenu] = useState<string | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { if (!menu) return; const c = () => setMenu(null); window.addEventListener("click", c); return () => window.removeEventListener("click", c); }, [menu]);
  const { map: act, loaded } = useActivity(ids, ctx.going);
  /* Real upcoming events only: the 60s clock re-runs this, so an event leaves the list the minute it starts or ends. */
  const cands = useMemo(() => {
    const festiveIdx = new Set(T_THEMES.map((t, i) => (t.festive && t.id !== "finals" && t.id !== "break" ? i : -1)).filter((i) => i >= 0));
    const studyIdx = T_THEMES.findIndex((t) => t.id === "finals");
    const rows = new Map<string, Ev[]>();
    for (const e of feed.events) {
      const st = Date.parse(e.start);
      if (!(st > now) || st > now + 28 * 864e5 || endMs(e) <= now || tNoise(e)) continue;
      const head = decode(e.title) + " " + decode(e.category || "");
      let festive = false, study = false;
      T_THEMES.forEach((t, i) => {
        if (!t.re || st > now + t.days * 864e5) return;
        if (t.re.test(head) || (t.sn && t.sn.test(e.snippet || ""))) { if (festiveIdx.has(i)) festive = true; if (i === studyIdx) study = true; }
      });
      const row = T10_ROWS.find((r) => st <= now + r.days * 864e5 && r.test(e, head, festive, study));
      if (row) { const l = rows.get(row.id) ?? []; l.push(e); rows.set(row.id, l); }
    }
    return rows;
  }, [feed, now]);
  const model = useMemo(() => {
    const here = centerOf(ctx.loc);
    // Ranking uses real signals only: going / RSVP count, Line count, your saves, how soon it starts and how near it is to you.
    // A small event-quality term (has a time, venue and description) only breaks ties while engagement is still low.
    const odd = (e: Ev) => { const hr = Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date(e.start))) % 24; return !e.allDay && hr < 7 ? 0.45 : 1; };
    const soon = (e: Ev) => { const h = (Date.parse(e.start) - now) / 36e5; return h < 6 ? 1.5 : h < 24 ? 1.35 : h < 72 ? 1.15 : h < 168 ? 1 : h < 336 ? 0.8 : 0.65; };
    const near = (e: Ev) => { if (!here) return 1; const c = CAMPUS[e.school] ?? metroOf(e.school)?.center; if (!c) return 0.8; return 0.3 + 1.7 / (1 + km(here, c) / 80); };
    const rank = (e: Ev, withAct: boolean) => { const a = withAct ? act[e.id] : undefined; const engage = (a ? a.going * 3 + a.lines * 2 : 0) + (ctx.saved.has(e.id) ? 1.5 : 0); return (engage + Math.max(0, score(e)) * 0.35) * soon(e) * near(e) * odd(e); };
    const out: { def: T10Def; list: Ev[]; heat: number }[] = [];
    const allIds: string[] = [];
    for (const def of T10_ROWS) {
      const pool = cands.get(def.id) ?? [];
      if (pool.length < 4) continue;
      const pre = [...pool].sort((a, b) => rank(b, false) - rank(a, false)).slice(0, 16);
      pre.forEach((e) => allIds.push(e.id));
      const fin = diverse([...pre].sort((a, b) => rank(b, true) - rank(a, true)), 10, 4).slice(0, 10);
      out.push({ def, list: fin, heat: fin.slice(0, 3).reduce((s, e) => s + rank(e, true), 0) });
    }
    out.sort((a, b) => (a.def.id === "festive" ? -1 : b.def.id === "festive" ? 1 : b.heat - a.heat));
    return { rows: out, ids: allIds.slice(0, 160) };
  }, [cands, act, ctx.loc, ctx.saved, now]);
  const idsKey = model.ids.join(",");
  useEffect(() => { setIds(model.ids); }, [idsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const jump = (id: string) => document.getElementById("t10-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <main className="page trending top10pg">
      <header className="page-hd"><h1 className="page-title">Trending</h1><p className="page-sub"><span className="live-dot sm">LIVE</span> Top 10 by category, updated as it happens · {fmtTime(new Date(now))} ET</p></header>
      {model.rows.length > 1 && (
        <nav className="tpills" aria-label="Jump to a category">
          {model.rows.map((r) => <button key={r.def.id} className={"tpill" + (r.def.id === "festive" ? " fest" : "")} onClick={() => jump(r.def.id)}><span>{r.def.label}</span></button>)}
        </nav>
      )}
      <p className="t10-how">Ranked by who’s tapped in, Lines, how soon it starts{ctx.loc ? " and how close it is to " + (ctx.locShort || "you") : ""}.{!ctx.loc && <> <button className="link" onClick={onLocation}>Set your location</button> to rank by distance.</>}</p>
      {model.rows.length === 0 && <p className="empty">Nothing trending right now. Check back soon.</p>}
      {model.rows.map((r) => (
        <section className="t10-row" id={"t10-" + r.def.id} key={r.def.id}>
          <h2 className="t10-hd">{r.def.id === "festive" ? <><Bow />tinsel-tied picks <span>top {r.list.length}</span></> : <>top {r.list.length} <span>in {r.def.label}</span></>}</h2>
          <div className="t10-rail">{r.list.map((e, i) => <T10Card key={e.id} ev={e} rank={i + 1} ctx={ctx} act={act[e.id]} ready={loaded || !API} menu={menu === e.id} setMenu={setMenu} />)}</div>
        </section>
      ))}
    </main>
  );
}

/* --------------------------------------------------------------- rooms */
/* Pine home (live): quiet # bars backed by the same real rooms the live Pine screen lists (ROOMS),
   with activity from the live API (/api/events/<roomId>/social messages). Popping = rooms with Lines in the last 7 days,
   most Lines first; the rest keep the live order. Tapping a row opens the same room chat as before. */
const PINE_POP_WINDOW_MS = 7 * 24 * 3600 * 1000;
function PineQuietHome({ ctx, token, user, mySchool, onSignIn }: { ctx: Ctx; token: string | null; user: User | null; mySchool: string | null; onSignIn: () => void }) {
  const [room, setRoom] = useState<string | null>(null);
  const rooms = ROOMS(mySchool, ctx.schoolMap, ctx.loc);
  const [heat, setHeat] = useState<Record<string, number>>({});
  const ids = rooms.map((r) => r.id).join(",");
  useEffect(() => {
    if (!API) return;
    let stop = false;
    const since = Date.now() - PINE_POP_WINDOW_MS;
    Promise.all(ids.split(",").map((id) => api<Social>("/api/events/" + encodeURIComponent(id) + "/social", { token }).then((sc) => [id, (sc.messages ?? []).filter((m) => Date.parse(m.createdAt) >= since).length] as [string, number]).catch(() => [id, 0] as [string, number]))).then((pairs) => { if (!stop) setHeat(Object.fromEntries(pairs)); });
    return () => { stop = true; };
  }, [ids, token]);
  const popping = rooms.filter((r) => (heat[r.id] ?? 0) > 0).sort((a, b) => (heat[b.id] ?? 0) - (heat[a.id] ?? 0));
  const rest = rooms.filter((r) => !((heat[r.id] ?? 0) > 0));
  const bar = (r: Room, pop: boolean) => (
    <button key={r.id} className="room-card pc-row pc-bar" onClick={() => { setRoom(r.id); tel("room_open", { value: r.id }); }}>
      <span className={"room-ic pc-hash" + (pop ? " pc-pop" : "")}>#</span>
      <span><b>{r.name.replace("#", "")}</b></span>
      <i>&#8250;</i>
    </button>
  );
  return (
    <main className="page pc-pine-home">
      {room ? (
        <section className="room">
          <button className="link back" onClick={() => setRoom(null)}>&#8249; All rooms</button>
          <ChatBox roomId={room} title={rooms.find((r) => r.id === room)?.name ?? "Room"} token={token} user={user} schools={ctx.schoolMap} onSignIn={onSignIn} tall />
        </section>
      ) : (
        <div className="rooms pc-bars">
          {popping.map((r) => bar(r, true))}
          {rest.map((r) => bar(r, false))}
        </div>
      )}
    </main>
  );
}

function RoomsView({ ctx, token, user, mySchool, onSignIn, onLocation }: { ctx: Ctx; token: string | null; user: User | null; mySchool: string | null; onSignIn: () => void; onLocation: () => void }) {
  const [room, setRoom] = useState<string | null>(null);
  const rooms = ROOMS(mySchool, ctx.schoolMap, ctx.loc);
  const local = rooms.filter((r) => r.local), rest = rooms.filter((r) => !r.local);
  const card = (r: Room) => <button key={r.id} className={"room-card" + (r.local ? " local" : "")} onClick={() => { setRoom(r.id); tel("room_open", { value: r.id }); }}><span className="room-ic">#</span><span><b>{r.name.replace("#", "")}</b><small>{r.sub} · live</small></span><i>›</i></button>;
  return (
    <main className="page">
      <header className="page-hd"><h1 className="page-title">Rooms</h1><p className="page-sub">Live Lines for your campus, your city and the things you’re into.</p></header>
      {room ? (
        <section className="room">
          <button className="link back" onClick={() => setRoom(null)}>‹ All rooms</button>
          <ChatBox roomId={room} title={rooms.find((r) => r.id === room)?.name ?? "Room"} token={token} user={user} schools={ctx.schoolMap} onSignIn={onSignIn} tall />
        </section>
      ) : (
        <div className="rooms">
          {local.length ? <><p className="region-h">Near you · {ctx.locShort}</p>{local.map(card)}</> : <button className="loc-cta" onClick={onLocation}>{I.locate}<span><b>Get your campus & city Rooms</b><small>Set your location</small></span><i>›</i></button>}
          <p className="region-h">Everywhere</p>
          {rest.map(card)}
        </div>
      )}
    </main>
  );
}

/* ------------------------------------------------------ location picker */
type Approx = { id: string; label: string; campus: string; campusKm: number; km: number; city: string | null };
type Geo =
  | { state: "idle" | "busy" | "approx-busy" }
  | { state: "found"; campus: string; metro?: string; km: number }
  | { state: "approx"; place: Approx; auto: boolean }
  | { state: "far"; place: Approx }
  | { state: "failed" };
/** Instagram, Facebook, Snapchat, TikTok, LinkedIn and X in-app browsers often block geolocation. */
const inAppBrowser = (): string | null => {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  if (/Barcelona/i.test(ua) && /Instagram/i.test(ua)) return "Threads";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/Messenger|MessengerForiOS|Orca-Android/i.test(ua)) return "Messenger";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/WhatsApp/i.test(ua)) return "WhatsApp";
  if (/Snapchat/i.test(ua)) return "Snapchat";
  if (/TikTok|BytedanceWebview|musical_ly/i.test(ua)) return "TikTok";
  if (/LinkedInApp/i.test(ua)) return "LinkedIn";
  if (/Twitter/i.test(ua)) return "X";
  return null;
};
let approxCache: Promise<Approx | null> | null = null;
/** Coarse location from the API's Cloudflare edge data (no permission prompt). Cached per page load. */
function fetchApprox(): Promise<Approx | null> {
  if (!approxCache) approxCache = (async () => {
    if (!API) return null;
    try {
      const r = await fetch(API + "/api/geo", { cache: "no-store" });
      if (!r.ok) return null;
      const d = (await r.json()) as { city: string | null; latitude: number | null; longitude: number | null };
      if (typeof d.latitude !== "number" || typeof d.longitude !== "number") return null;
      const p: LatLng = [d.latitude, d.longitude];
      const m = nearestMetro(p), n = nearest(p);
      return { id: m.metro.id, label: m.metro.short, campus: n.campus, campusKm: Math.round(n.distanceKm), km: Math.round(m.distanceKm), city: d.city };
    } catch { return null; }
  })();
  return approxCache;
}
type LatLng = [number, number];
const FAR_KM = 250;
function useGeo(): [Geo, () => void, (auto: boolean) => void] {
  const [g, setG] = useState<Geo>({ state: "idle" });
  const fallback = async (auto: boolean) => {
    setG({ state: "approx-busy" });
    const a = await fetchApprox();
    if (!a) { setG({ state: "failed" }); return; }
    setG(a.km > FAR_KM ? { state: "far", place: a } : { state: "approx", place: a, auto });
  };
  const run = () => {
    if (inAppBrowser() || !("geolocation" in navigator)) { void fallback(false); return; }
    setG({ state: "busy" });
    navigator.geolocation.getCurrentPosition(
      (p) => { const n = nearest([p.coords.latitude, p.coords.longitude]); setG({ state: "found", campus: n.campus, metro: n.metro?.id, km: Math.round(n.distanceKm) }); },
      () => { void fallback(false); },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
    );
  };
  return [g, run, (auto: boolean) => { void fallback(auto); }];
}
function GeoNote({ g, schools, onUse, onChange }: { g: Geo; schools: School[]; onUse: (id: string) => void; onChange?: () => void }) {
  const name = (id: string) => schools.find((s) => s.id === id)?.name ?? id;
  if (g.state === "busy") return <p className="fine">Finding where you are…</p>;
  if (g.state === "approx-busy") return <p className="fine">Finding your nearest city…</p>;
  if (g.state === "failed") return <p className="fine geo-soft">We couldn’t detect your location. Pick your city or campus from the list below.</p>;
  if (g.state === "far") return <p className="fine geo-soft">You seem to be outside the East Coast{g.place.city ? " (near " + g.place.city + ")" : ""}. Pick the city or campus you want from the list below.</p>;
  if (g.state === "approx") {
    const a = g.place;
    return (
      <div className="geo-hit geo-approx" role="status">
        <p>{g.auto ? "Looks like you’re near " : "We placed you near "}<b>{a.label}</b> (approximate){onChange ? <> · <button type="button" className="link" onClick={onChange}>Change</button></> : null}</p>
        {g.auto && <div className="pills tight wrap"><button type="button" className="pill on" onClick={() => onUse(a.id)}>Use {a.label}</button></div>}
      </div>
    );
  }
  if (g.state !== "found") return null;
  const m = g.metro ? metroById(g.metro) : undefined;
  return (
    <div className="geo-hit">
      <p>{g.km > FAR_KM ? "You’re " + g.km + " km from our closest East Coast city:" : "Nearest" + (m ? " city & campus" : " campus") + " · " + g.km + " km away"}</p>
      <div className="pills tight wrap">
        {m && <button type="button" className="pill on" onClick={() => onUse(m.id)}>{m.name}</button>}
        <button type="button" className={"pill" + (m ? "" : " on")} onClick={() => onUse(g.campus)}>{name(g.campus)}</button>
      </div>
    </div>
  );
}
function InAppHint({ lead = "For precise location, open in Safari:" }: { lead?: string }) {
  const app = inAppBrowser();
  if (!app) return null;
  return <p className="fine inapp-hint">{lead} tap <b>•••</b> in {app}, then <b>Open in browser</b>.</p>;
}
function LocationPicker({ schools, value, onClose, onPick, onPlace, suggest }: { schools: School[]; value: string | null; onClose: () => void; onPick: (l: string) => void; onPlace: (l: string) => void; suggest: boolean }) {
  const [g, run, approx] = useGeo();
  const listRef = useRef<HTMLParagraphElement>(null);
  // First open for a guest with no location: quietly suggest the approximate city (no prompt, one tap to use).
  useEffect(() => { if (suggest && !value) approx(true); /* eslint-disable-next-line */ }, []);
  // Approximate fallback: place them in that city right away, keep the sheet open so they can change it.
  useEffect(() => { if (g.state === "approx" && !g.auto) onPlace(g.place.id); }, [g]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet locsheet" role="dialog" aria-modal="true" aria-label="Your location" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x flat" onClick={onClose} aria-label="Close">{I.close}</button>
        <h2>Where are you?</h2>
        <p className="signin-sub">five curates Events Near You, Trending, My List and Rooms to your city and the campuses around it. Browse all 35 anytime.</p>
        <button className="btn-geo" onClick={run} disabled={g.state === "busy" || g.state === "approx-busy"}>{I.locate} {g.state === "busy" || g.state === "approx-busy" ? "Locating…" : "Use my current location"}</button>
        <InAppHint />
        <GeoNote g={g} schools={schools} onUse={onPick} onChange={() => listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} />
        <p className="region-h" ref={listRef}>Cities &amp; areas</p>
        <div className="loc-grid">{METROS.map((m) => <button key={m.id} className={"loc-chip" + (value === m.id ? " on" : "")} onClick={() => onPick(m.id)}><b>{m.short}</b><small>{(() => { const n = m.schools.filter((s) => !s.endsWith("-city")).length; return n + (n === 1 ? " campus" : " campuses"); })()}</small></button>)}</div>
        {REGION_GROUPS.filter(([r]) => r !== "city").map(([r, label]) => {
          const list = schools.filter((s) => s.region === r);
          return list.length ? <div key={r}><p className="region-h">{label}</p><div className="loc-grid">{list.map((s) => <button key={s.id} className={"loc-chip" + (value === s.id ? " on" : "")} onClick={() => onPick(s.id)}><i style={{ background: s.color }} /><b>{s.short}</b><small>{s.town}</small></button>)}</div></div> : null;
        })}
      </div>
    </div>
  );
}
/** Compact location field for Signup / Edit profile: campus or city select + GPS detect. */
function LocationSelect({ schools, value, onChange }: { schools: School[]; value: string; onChange: (v: string) => void }) {
  const [g, run] = useGeo();
  useEffect(() => { if (g.state === "approx" && !g.auto) onChange(g.place.id); }, [g]);
  return (
    <div className="locfield">
      <label className="field-l">Location <small>curates My List, Events &amp; Rooms</small></label>
      <div className="loc-row">
        <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Location">
          <option value="">Pick your campus or city</option>
          <optgroup label="Cities & areas">{METROS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>
          {REGION_GROUPS.filter(([r]) => r !== "city").map(([r, label]) => <optgroup key={r} label={label}>{schools.filter((s) => s.region === r).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        </select>
        <button type="button" className="btn-geo sm" onClick={run} aria-label="Use my current location">{I.locate}<span>{g.state === "busy" ? "…" : "GPS"}</span></button>
      </div>
      <GeoNote g={g} schools={schools} onUse={onChange} />
      <InAppHint />
    </div>
  );
}

function Account({ compact, ctx, user, goingCount, savedCount, mySchool, theme, onTheme, onLocation, onSignIn, onSignOut, onEdit, onAdmin, onPickSchool }: { compact?: boolean; ctx: Ctx; user: User | null; goingCount: number; savedCount: number; mySchool: string | null; theme: Theme; onTheme: (t: Theme) => void; onLocation: () => void; onSignIn: () => void; onSignOut: () => void; onEdit: () => void; onAdmin: () => void; onPickSchool: (s: string) => void }) {
  const { feed, schoolMap, follows } = ctx;
  return (
    <main className={"page" + (compact ? " acct-compact" : "")}>
      {compact ? <h2 className="page-h">Settings</h2> : <h1 className="page-title">Account</h1>}
      {compact ? null : user ? (
        <div className="profile">
          <Avatar p={user} cls="av big" />
          <div>
            <h2>{user.name} {user.isAdmin && <span className="admin-badge">{I.shield} Admin</span>}</h2>
            <p>{user.username ? "@" + user.username + " · " : ""}{schoolMap.get(user.school)?.name ?? (user.school === "local" ? (user.location ? locLabel(user.location, (id) => schoolMap.get(id)?.name, true) + " local" : "East Coast local") : "Visitor")}</p>
            <p className="mute">{user.email}</p>
            <button className="link" onClick={onEdit}>Edit profile, @username &amp; photo</button>
          </div>
        </div>
      ) : (
        <div className="cta"><p>One account for every campus: RSVP, drop Lines and chat with people going to the same events.</p><button className="btn-primary" onClick={onSignIn}>Sign in or create account</button></div>
      )}
      {user?.isAdmin && <button className="admin-open" onClick={onAdmin}>{I.shield}<span><b>Admin Dashboard</b><small>Live KPIs, activity feed &amp; AI training export</small></span><i>›</i></button>}
      <div className="set-card">
        <div className="set-row"><span><b>Location</b><small>{ctx.locName || "Not set · pick a campus or city"}</small></span><button className="chip-btn" onClick={onLocation}>{I.pin} {ctx.loc ? "Change" : "Set"}</button></div>
        <div className="set-row"><span><b>Appearance</b><small>Follows your device until you pick</small></span>
          <div className="seg mini theme-seg"><button className={theme === "light" ? "on" : ""} onClick={() => onTheme("light")}>{I.sun} Light</button><button className={theme === "dark" ? "on" : ""} onClick={() => onTheme("dark")}>{I.moon} Dark</button></div></div>
      </div>
      {user && !compact && <div className="stats"><div><b>{goingCount}</b><span>Going</span></div><div><b>{savedCount}</b><span>Saved</span></div><div><b>{follows.size}</b><span>Following</span></div></div>}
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
      <h2 className="page-h">Schools on five <small>{feed.schools.length}</small></h2>
      {REGION_GROUPS.map(([r, label]) => {
        const list = feed.schools.filter((s) => s.region === r);
        return list.length ? (
          <div key={r}><p className="region-h">{label}</p><ul className="school-list">{list.map((s) => <li key={s.id}><i style={{ background: hue(s.id) }} />{s.name}<small>{s.count} upcoming</small><FollowBtn small on={follows.has("school:" + s.id)} onClick={() => ctx.toggleFollow("school:" + s.id, s.short)} /></li>)}</ul></div>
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
function ProfileAdmin({ token }: { token: string }) {
  const [board, setBoard] = useState<{ profiles: { id: string; name: string; type: string; claimed: boolean }[]; requests: { id: string; source_id: string; kind: string; email: string | null; status: string; note: string | null; created_at: string }[] } | null>(null);
  const load = useCallback(() => api<NonNullable<typeof board>>("/api/admin/sources", { token }).then(setBoard).catch(() => setBoard(null)), [token]);
  useEffect(() => { load(); }, [load]);
  if (!board) return null;
  const reports = board.requests.filter((r) => r.kind === "takedown" && r.status === "pending");
  return (
    <>
      <h3>Profiles</h3>
      <ul className="admin-profiles">
        {board.profiles.map((p) => <ClaimRow key={p.id} profile={p} token={token} onDone={load} />)}
      </ul>
      <h3>Reports</h3>
      <ul className="admin-profiles">
        {reports.map((r) => <li key={r.id}><b>@{r.source_id}</b><span>{r.note}</span><small>{r.email}</small><button type="button" className="btn-primary" onClick={() => api("/api/admin/sources/review", { method: "POST", token, body: JSON.stringify({ id: r.id, approve: false }) }).then(load)}>Dismiss</button></li>)}
        {!reports.length && <li>None</li>}
      </ul>
    </>
  );
}
function ClaimRow({ profile, token, onDone }: { profile: { id: string; name: string; type: string; claimed: boolean }; token: string; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const claim = async () => {
    setErr("");
    try { await api("/api/admin/sources/claim", { method: "POST", token, body: JSON.stringify({ sourceId: profile.id, email }) }); setEmail(""); onDone(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <li>
      <b>{profile.name}</b>
      <small>@{profile.id} · {profile.type} · {profile.claimed ? "claimed" : "unclaimed"}</small>
      {!profile.claimed && <form onSubmit={(e) => { e.preventDefault(); void claim(); }} style={{ display: "inline-flex", gap: "0.35rem" }}><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="Owner email" aria-label={"Owner email for " + profile.name} /><button type="submit" className="btn-primary">Mark claimed</button></form>}
      {err && <span>{err}</span>}
    </li>
  );
}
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
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "five-training-data.jsonl"; a.click();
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
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>‹ Close</button>} center={<b className="drop-title">{I.shield} Admin Dashboard</b>} right={<span className="live-dot">LIVE</span>} />
        {error && <p className="form-err">{error}</p>}
        {!d && !error && <div className="boot sm"><div className="spinner" /></div>}
        {d && (
          <>
            <div className="kpis">
              {([["Users", d.counts.users], ["RSVPs", d.counts.rsvps], ["Event Chats", d.counts.messages], ["Line Posts", d.counts.linePosts], ["Recorded Interactions", d.counts.activityEvents], ["Sessions", d.counts.sessions]] as const).map(([k, v]) => <div key={k} className="kpi"><b>{v}</b><span>{k}</span></div>)}
            </div>
            <button className="btn-primary big dl" disabled={busy} onClick={download}>{I.download} {busy ? "Preparing…" : "Download JSONL (AI Training Data)"}</button>
            <ProfileAdmin token={token} />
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

/* ------------------------------------------------- Instagram-style profiles (yours + any @username) */
type PTab = "posts" | "events" | "lines" | "saved";
function ProfileView({ handle, ctx, token, user, onEdit, onCreate, withSaved, tick = 0 }: { handle: string | null; ctx: Ctx; token: string | null; user: User | null; onEdit?: () => void; onCreate?: () => void; withSaved?: boolean; tick?: number }) {
  const self = Boolean(user && (!handle || user.username === handle));
  const [data, setData] = useState<PublicProfile | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<PTab>("posts");
  const [view, setView] = useState<Line | null>(null);
  const [adding, setAdding] = useState(false);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!API) return;
    const h = handle || (self ? user?.username : null);
    if (h) { api<PublicProfile>("/api/users/" + encodeURIComponent(h), { token }).then((d) => { setData(d); setErr(""); }).catch((x) => setErr((x as Error).message)); return; }
    if (user && token) api<{ lines: Line[] }>("/api/line?view=yours", { token }).then((d) => setData({ user: { name: user.name, username: "", avatarUrl: user.avatarUrl, school: user.school, location: user.location ?? null, createdAt: user.createdAt ?? "", isYou: true }, lines: d.lines, lineCount: d.lines.length, goingEventIds: [], hostedEvents: [] })).catch((x) => setErr((x as Error).message));
  }, [handle, self, user, token, t, tick]);
  const saved = useLines(withSaved && self ? "/api/line?view=saved" : null, token, tick + t);
  const setLines: LineSetter = (f) => setData((d) => (d ? { ...d, lines: f(d.lines) ?? [] } : d));
  const act = lineActs(token, () => {}, [setLines, saved.setLines]);
  useEffect(() => {
    const u = data?.user;
    PROFILE_SHARE = u && u.username ? () => { tel("profile_share", { value: u.username }); openShare({ kind: "profile", url: shareProfileUrl(SITE + BASE, u.username, user?.username), name: u.name, handle: u.username, bio: u.bio ?? null, avatarUrl: u.avatarUrl }); } : null;
    return () => { PROFILE_SHARE = null; };
  }, [data, user]);
  if (err) return <div className="cta"><p>{err}</p></div>;
  if (!data) return <div className="boot sm"><div className="spinner" /></div>;
  const p = data.user;
  const now = Date.now();
  const byId = new Map(ctx.feed.events.map((e) => [e.id, e]));
  const goingIds = self ? [...ctx.going] : data.goingEventIds;
  const going = goingIds.map((id) => byId.get(id)).filter((e): e is Ev => Boolean(e)).sort((a, b) => a.start.localeCompare(b.start));
  const hosted = (data.hostedEvents ?? []).filter((e) => endMs(e) > now - 864e5);
  const photos = data.lines.filter((l) => l.imageUrl);
  const schoolName = ctx.schoolMap.get(p.school)?.name ?? (p.school === "local" ? (p.location ? locLabel(p.location, (id) => ctx.schoolMap.get(id)?.name, true) + " local" : "East Coast local") : p.school && p.school !== "other" ? CAMPUS_NAMES[p.school] ?? "" : "");
  const where = p.location ? locLabel(p.location, (id) => ctx.schoolMap.get(id)?.name ?? CAMPUS_NAMES[id]) : "";
  const joined = p.createdAt ? new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(p.createdAt)) : "";
  const shareProfile = () => {
    tel("profile_share", { value: p.username });
    openShare({ kind: "profile", url: shareProfileUrl(SITE + BASE, p.username, user?.username), name: p.name, handle: p.username, bio: p.bio ?? null, avatarUrl: p.avatarUrl });
  };
  const del = async (e: Ev) => {
    if (!token || !confirm("Delete “" + e.title + "”? Tap-In links stop working.")) return;
    try { await api("/api/events/" + e.id, { method: "DELETE", token }); setT((x) => x + 1); ctx.onEventsChanged?.(); } catch (x) { alert((x as Error).message); }
  };
  const tabs: [PTab, string, React.ReactNode][] = [["posts", "Posts", I.grid], ["events", "Events", I.cal], ["lines", "Lines", I.line]];
  if (withSaved && self) tabs.push(["saved", "Saved", I.bookmark]);
  const noop = () => {};
  const lc = (l: Line) => <LineCard key={l.id} line={l} ctx={ctx} user={user} lite onLike={() => act(l, "like")} onSave={() => act(l, "save")} onChain={noop} onAddon={noop} onSeal={noop} onFork={noop} />;
  return (
    <section className="ig">
      <div className="ig-head">
        {self ? <button className="ig-av-btn" onClick={onEdit} aria-label="Edit profile picture"><Avatar p={p} cls="face ig-av" /><i>{I.plus}</i></button> : <Avatar p={p} cls="face ig-av" />}
        <div className="ig-stats">
          <button onClick={() => setTab("events")}><b>{hosted.length}</b><span>Hosted</span></button>
          <button onClick={() => setTab("events")}><b>{going.length}</b><span>Going</span></button>
          <button onClick={() => setTab("lines")}><b>{data.lineCount}</b><span>Lines</span></button>
        </div>
      </div>
      <div className="ig-id">
        <h2>{p.name}</h2>
        {p.username ? <span className="ig-handle">@{p.username}</span> : self && <button className="link" onClick={onEdit}>Pick your @username</button>}
        {p.bio && <p className="ig-bio ig-bio-text">{p.bio}</p>}
        <p className="ig-bio mute">{[schoolName, where && where !== schoolName ? where : ""].filter(Boolean).join(" · ") || "On five"}</p>
        <p className="ig-bio mute">{photos.length} event {photos.length === 1 ? "photo" : "photos"}{joined ? " · Joined " + joined : ""}</p>
      </div>
      <div className="ig-actions">
        {self && <button className="ig-btn" onClick={onEdit}>Edit profile</button>}
        {self && <button className="ig-btn" onClick={() => setAdding(true)}>{I.photo} Photo</button>}
        {self && <button className="ig-btn primary" onClick={onCreate}>{I.plus} Event</button>}
        {p.username && <button className="ig-btn" onClick={shareProfile}>Share profile</button>}
        {p.username && <ProfileMenu username={p.username} api={api} flash={(m) => alert(m)} email={user?.email || ""} />}
      </div>
      <div className="ig-tabs" role="tablist">
        {tabs.map(([k, label, icon]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{icon}<span>{label}</span></button>)}
      </div>
      {tab === "posts" && (photos.length ? <div className="ig-grid">{photos.map((l) => <button key={l.id} onClick={() => setView(l)} aria-label="Open post"><img src={l.imageUrl || ""} alt="" loading="lazy" /></button>)}</div>
        : self ? <div className="ig-empty"><span>{I.photo}</span><b>Add your first event photo</b><p>Share moments from events you go to or host. They land here.</p><button className="btn-primary" onClick={() => setAdding(true)}>{I.plus} Add photo</button></div> : <p className="empty">No event photos yet.</p>)}
      {tab === "posts" && photos.length > 0 && self && <button className="ig-add-tile" onClick={() => setAdding(true)}>{I.plus} Add photo</button>}
      {tab === "events" && (
        <>
          <h3 className="ig-h">Hosted by {p.username ? "@" + p.username : p.name.split(" ")[0]}</h3>
          {hosted.length ? <div className="ig-evs">{hosted.map((e) => <EvTile key={e.id} ev={byId.get(e.id) ?? e} ctx={ctx} onDelete={self ? () => del(e) : undefined} />)}</div>
            : <p className="empty sm">{self ? "Host something: tap + Create Event." : "No hosted events yet."}</p>}
          <h3 className="ig-h">Going</h3>
          {going.length ? <div className="ig-evs">{going.map((e) => <EvTile key={e.id} ev={e} ctx={ctx} />)}</div>
            : <p className="empty sm">{self ? "Tap I’m Going on any event and it shows up here." : "Not tapped in to anything yet."}</p>}
        </>
      )}
      {tab === "lines" && (data.lines.length ? data.lines.map(lc) : <p className="empty">No Lines yet.</p>)}
      {tab === "saved" && (saved.lines?.length ? saved.lines.map(lc) : <p className="empty">Tap the bookmark on any Line to keep it here.</p>)}
      {view && <PhotoView line={data.lines.find((l) => l.id === view.id) ?? view} ctx={ctx} user={user} mine={Boolean(user && view.userId === user.id)}
        onClose={() => setView(null)} onLike={() => act(view, "like")} onSave={() => act(view, "save")}
        onDelete={async () => { if (!token || !confirm("Delete this post?")) return; try { await api("/api/line/" + view.id + "/delete", { method: "POST", token }); setView(null); setT((x) => x + 1); } catch (x) { alert((x as Error).message); } }} />}
      {adding && token && user && <NewPhotoSheet ctx={ctx} user={user} token={token} onClose={() => setAdding(false)} onPosted={() => { setAdding(false); setTab("posts"); setT((x) => x + 1); }} />}
    </section>
  );
}
function EvTile({ ev, ctx, onDelete }: { ev: Ev; ctx: Ctx; onDelete?: () => void }) {
  const src = evImg(ev);
  return (
    <div className="ev-tile">
      <button className="ev-tile-main" onClick={() => ctx.open(ev)}>
        {src ? <img src={src} alt="" loading="lazy" /> : <span className="ev-ph" style={{ background: hue(ev.school) }}>{I.cal}</span>}
        <span className="ev-tile-txt"><b>{decode(ev.title)}</b><small>{badge(ev)} · {ctx.schoolMap.get(ev.school)?.short ?? "Campus"}</small></span>
        {ctx.going.has(ev.id) && <i className="ev-tile-going">{I.check}</i>}
      </button>
      {onDelete && <button className="ev-tile-del" onClick={onDelete} aria-label="Delete event">{I.close}</button>}
    </div>
  );
}
function ProfileSheet({ handle, ctx, token, user, onClose, onEdit, onCreate }: { handle: string; ctx: Ctx; token: string | null; user: User | null; onClose: () => void; onEdit: () => void; onCreate: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="sheet-back prof-back" onClick={onClose}>
      <div className="sheet profsheet" role="dialog" aria-modal="true" aria-label={"@" + handle} onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>‹ Back</button>} center={<b className="drop-title">@{handle}</b>} right={<ShareIconButton label="Share profile" onClick={() => PROFILE_SHARE?.()} />} />
        <ProfileView handle={handle} ctx={ctx} token={token} user={user} onEdit={onEdit} onCreate={onCreate} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Tap In */
function TapInSheet({ ev, from, ctx, token, user, isGoing, onTapIn, onClose, onShare, onOpenLine, onDetails }: { ev: Ev; from: string | null; ctx: Ctx; token: string | null; user: User | null; isGoing: boolean; onTapIn: (e: Ev) => void; onClose: () => void; onShare: (e: Ev) => void; onOpenLine: () => void; onDetails: () => void }) {
  const [social, setSocial] = useState<Social | null>(null);
  const load = useCallback(() => { if (API) api<Social>("/api/events/" + encodeURIComponent(ev.id) + "/social", { token }).then(setSocial).catch(() => {}); }, [ev.id, token]);
  useEffect(() => { load(); const t = window.setInterval(load, 5000); return () => window.clearInterval(t); }, [load]);
  useEffect(() => { load(); }, [isGoing]); // eslint-disable-line react-hooks/exhaustive-deps
  const school = ctx.schoolMap.get(ev.school);
  const count = social?.goingCount ?? 0;
  const people = social?.attendees ?? [];
  const src = evImg(ev, "h");
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet tapsheet" role="dialog" aria-modal="true" aria-label={"Tap in to " + ev.title} onClick={(e) => e.stopPropagation()}>
        <div className="tap-poster">
          {src ? <img src={src} alt="" /> : <div className="ph" style={{ background: hue(ev.school) }} />}
          <div className="sheet-hero-scrim" />
          <button className="sheet-x" onClick={onClose} aria-label="Close">{I.close}</button>
          <ShareIconButton overlay label="Share Tap In" onClick={() => onShare(ev)} />
          {from && <button className="tap-invite" onClick={() => PROFILE(from)}><span className="tap-dot" />@{from} invited you to tap in</button>}
          <span className="sheet-school" style={{ background: hue(ev.school) }}>{school?.name ?? "Campus"}{ev.sub && ev.sub !== "Harvard College" ? " · " + ev.sub : ""}</span>
        </div>
        <div className="sheet-body tap-body">
          <p className="tap-kicker">Tap In</p>
          <h2 className="sheet-title">{decode(ev.title)}</h2>
          <div className="meta">
            <p>{I.clock}<span>{longWhen(ev)}</span></p>
            <p>{I.pin}<span>{venue(ev, school) || (isAway(ev) ? "Venue on the official page" : school?.town) || "See event details"}</span></p>
            {ev.host && <p>{I.user}<span>Hosted by {ev.host.username ? "@" + ev.host.username : ev.host.name}</span></p>}
          </div>
          <section className="tap-who">
            <div className="tap-who-hd"><h3>Who’s Going</h3><span className="tap-count">{count === 0 ? "Be the first" : count + " tapped in"}</span></div>
            {people.length > 0 ? (
              <>
                <div className="faces big">{people.slice(0, 7).map((a) => <button key={(a.id || a.userId || a.name) + "f"} className="face-btn" onClick={() => a.username && PROFILE(a.username)} aria-label={a.username ? "@" + a.username : a.name}><Avatar p={a} /></button>)}{count > 7 && <span className="face more">+{count - 7}</span>}</div>
                <div className="who-list">{people.slice(0, 12).map((a) => <WhoChip key={a.id || a.userId || a.name} p={a} schools={ctx.schoolMap} />)}</div>
              </>
            ) : <p className="fine">Nobody has tapped in yet. Be the first and bring your people.</p>}
          </section>
          {isGoing ? (
            <div className="tapped">
              <p className="tapped-hd">{I.check}<span>You’re in</span></p>
              <div className="tapped-actions">
                <button className="btn-primary" onClick={onOpenLine}>{I.line} Open Line</button>
                <button className="btn-soft" onClick={() => onShare(ev)}>{I.share} Share your Tap-In link</button>
              </div>
            </div>
          ) : <button className="btn-tapin" onClick={() => onTapIn(ev)}>Tap In · I’m Going</button>}
          {!user && !isGoing && <p className="fine center">New here? Sign up in seconds — your Tap In completes automatically.</p>}
          <div className="tap-foot"><button className="link" onClick={onDetails}>Details, rides, split &amp; the Line ›</button><button className="link" onClick={() => onShare(ev)}>Share</button></div>
        </div>
      </div>
    </div>
  );
}

/** 1080×1920 story card for Instagram / Snap / TikTok stories. */
async function storyCard(ev: Ev, school: School | undefined, count: number, tagline: string): Promise<Blob> {
  const W = 1080, H = 1920;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  if (!g) throw new Error("Canvas isn’t available");
  const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#f7f7f5"); bg.addColorStop(1, "#e3e3e1"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const px = 60, py = 190, pw = W - 120, ph = 1040;
  const src = evImg(ev, "h");
  g.save(); rr(px, py, pw, ph, 56); g.clip();
  g.fillStyle = hue(ev.school); g.fillRect(px, py, pw, ph);
  if (src) {
    try {
      const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode();
      const k = Math.max(pw / im.naturalWidth, ph / im.naturalHeight); const iw = im.naturalWidth * k, ih = im.naturalHeight * k;
      g.drawImage(im, px + (pw - iw) / 2, py + (ph - ih) / 2, iw, ih);
    } catch { /* poster unavailable: keep the soft color block */ }
  }
  const sc = g.createLinearGradient(0, py + ph * 0.5, 0, py + ph); sc.addColorStop(0, "rgba(0,0,0,0)"); sc.addColorStop(1, "rgba(0,0,0,0.5)"); g.fillStyle = sc; g.fillRect(px, py, pw, ph);
  g.restore();
  g.textBaseline = "alphabetic";
  g.fillStyle = "#161616"; g.font = "900 52px " + font; g.fillText("five", px, 124);
  g.font = "800 34px " + font; g.fillStyle = "#161616"; const tl = "tap in"; g.fillText(tl, W - px - g.measureText(tl).width, 122);
  let y = py + ph + 96;
  g.font = "700 32px " + font;
  const sn = (school?.name ?? "Campus") + (ev.sub && ev.sub !== "Harvard College" ? " · " + ev.sub : "");
  const sw = Math.min(pw, g.measureText(sn).width + 56);
  g.fillStyle = hue(ev.school); rr(px, y - 46, sw, 64, 32); g.fill(); g.fillStyle = "#fff"; g.fillText(sn, px + 28, y - 3, sw - 56);
  y += 104;
  g.fillStyle = "#161616"; g.font = "800 70px " + font;
  const words = decode(ev.title).split(/\s+/); const out: string[] = []; let cur = "";
  for (const wd of words) { const t = cur ? cur + " " + wd : wd; if (g.measureText(t).width > pw && cur) { out.push(cur); cur = wd; } else cur = t; }
  if (cur) out.push(cur);
  const shown = out.slice(0, 3); if (out.length > 3) shown[2] = shown[2].replace(/\s*\S*$/, "") + "…";
  for (const l of shown) { g.fillText(l, px, y, pw); y += 82; }
  y += 8;
  g.font = "500 38px " + font; g.fillStyle = "rgba(22,22,22,0.62)"; g.fillText(badge(ev), px, y, pw); y += 54;
  const v = venue(ev, school); if (v) g.fillText(v, px, y, pw);
  const pill = "tap in · " + (count === 1 ? "1 going" : count + " going");
  g.font = "800 42px " + font; const pwid = g.measureText(pill).width + 80;
  g.fillStyle = "#161616"; rr(px, H - 252, pwid, 92, 46); g.fill(); g.fillStyle = "#fff"; g.fillText(pill, px + 40, H - 191);
  if (tagline) { g.font = "600 34px " + font; g.fillStyle = "#161616"; g.fillText(tagline, px + pwid + 28, H - 193, W - px * 2 - pwid - 28); }
  g.font = "600 32px " + font; g.fillStyle = "rgba(22,22,22,0.5)"; g.fillText("five.omanano.com", px, H - 82);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  if (!blob) throw new Error("Couldn’t render the story card");
  (window as unknown as { __fsStory?: unknown }).__fsStory = { w: W, h: H, bytes: blob.size };
  return blob;
}

/** The Tap In share now opens the shared five share sheet (share-sheet.tsx): event card, Story card, background styles and the round targets. */
function TapShareOpen({ ev, user, school, onDone }: { ev: Ev; user: User | null; school?: School; onDone: () => void }) {
  useEffect(() => {
    openShare({ kind: "event", url: tapUrl(ev, user?.username || null), title: decode(ev.title), when: badge(ev), where: venue(ev, school), imageUrl: evImg(ev) || null });
    onDone();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/* --------------------------------------------------------- Create Event station */
const CATS = ["Party", "Meetup", "Workshop", "Talk", "Sports", "Study", "Music", "Other"];
function CreateEventSheet({ schools, user, token, onClose, onCreated }: { schools: School[]; user: User; token: string; onClose: () => void; onCreated: (e: Ev) => void }) {
  const [title, setTitle] = useState(""); const [start, setStart] = useState(""); const [endT, setEndT] = useState("");
  const [school, setSchool] = useState(user.school && user.school !== "other" && user.school !== "local" ? user.school : "local");
  const [venueText, setVenueText] = useState(""); const [cat, setCat] = useState("Party"); const [paid, setPaid] = useState(false); const [price, setPrice] = useState("");
  const [desc, setDesc] = useState(""); const [link, setLink] = useState(""); const [poster, setPoster] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    const st = new Date(start); if (isNaN(st.getTime())) { setError("Pick a date and time"); return; }
    let end: string | undefined;
    if (endT) { const [h, m] = endT.split(":").map(Number); const d = new Date(st); d.setHours(h, m, 0, 0); if (d <= st) d.setDate(d.getDate() + 1); end = d.toISOString(); }
    setBusy(true);
    try {
      const r = await api<{ event: Ev }>("/api/events", { method: "POST", token, body: JSON.stringify({ title, start: st.toISOString(), end, school: school && school !== "other" ? school : "local", venue: venueText, locationLabel: schools.find((x) => x.id === school)?.town ?? (user.location ? locLabel(user.location, (id) => schools.find((x) => x.id === id)?.name, true) : undefined), category: cat, price: paid && price ? "$" + price : "Free", description: desc, url: link || undefined, image: poster || undefined }) });
      tel("event_create", { targetId: r.event.id, title });
      onCreated(r.event);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const minStart = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet createsheet" role="dialog" aria-modal="true" aria-label="Create an event" onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>Cancel</button>} center={<b className="drop-title">{I.cal} Create Event</b>} />
        <form className="form ce-form" onSubmit={submit}>
          <button type="button" className={"ce-poster" + (poster ? " has" : "")} onClick={() => fileRef.current?.click()}>
            {poster ? <img src={poster} alt="" /> : <span>{I.photo}<b>Add a poster</b><small>We shrink it for you</small></span>}
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPoster(await shrink(f, 1080, 260000)); } catch (x) { setError((x as Error).message); } }} />
          <input required value={title} onChange={(e) => setTitle(e.target.value.slice(0, 140))} placeholder="Event title" aria-label="Event title" />
          <div className="ce-two">
            <label><span>Starts</span><input required type="datetime-local" min={minStart} value={start} onChange={(e) => setStart(e.target.value)} aria-label="Starts" /></label>
            <label><span>Ends (optional)</span><input type="time" value={endT} onChange={(e) => setEndT(e.target.value)} aria-label="Ends" /></label>
          </div>
          <SchoolSelect optional schools={schools} value={school || "local"} onChange={setSchool} />
          <input value={venueText} onChange={(e) => setVenueText(e.target.value.slice(0, 140))} placeholder="Venue or address (e.g. Lamont Library, 3rd floor)" aria-label="Venue" />
          <p className="drop-label">Category</p>
          <div className="pills tight wrap">{CATS.map((c) => <button type="button" key={c} className={"pill" + (cat === c ? " on" : "")} onClick={() => setCat(c)}>{c}</button>)}</div>
          <p className="drop-label">Tickets</p>
          <div className="ce-two">
            <div className="seg mini"><button type="button" className={!paid ? "on" : ""} onClick={() => setPaid(false)}>Free</button><button type="button" className={paid ? "on" : ""} onClick={() => setPaid(true)}>Paid</button></div>
            {paid && <label className="pay-in amt"><span>$</span><input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, "").slice(0, 7))} inputMode="decimal" placeholder="15" aria-label="Price" /></label>}
          </div>
          <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 2000))} placeholder="What’s happening? Who should come?" rows={4} aria-label="Description" />
          <input value={link} onChange={(e) => setLink(e.target.value.trim())} placeholder="Link (optional, https://…)" type="url" aria-label="Link" />
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn-primary big" disabled={busy || title.trim().length < 3 || !start}>{busy ? "Creating…" : "Create Event"}</button>
          <p className="fine">Your event lands on your profile and in Events, with its own Tap In link, Who’s Going and Line.</p>
        </form>
      </div>
    </div>
  );
}


/* --------------------------------------------- Instagram-style photo posts */
function PhotoView({ line, ctx, user, mine, onClose, onLike, onSave, onDelete }: { line: Line; ctx: Ctx; user: User | null; mine: boolean; onClose: () => void; onLike: () => void; onSave: () => void; onDelete: () => void }) {
  const ev = line.eventId && !line.eventId.startsWith("news-") ? ctx.feed.events.find((e) => e.id === line.eventId) : null;
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const src = ev ? evImg(ev) : "";
  return (
    <div className="ig-view" onClick={onClose}>
      <article className="ig-photo" role="dialog" aria-modal="true" aria-label="Photo post" onClick={(e) => e.stopPropagation()}>
        <header>
          <button className="ig-photo-who" onClick={() => line.username && PROFILE(line.username)}><Avatar p={line} cls="face sm" /><span><b>{line.username ? "@" + line.username : line.name}</b><small>{ago(line.createdAt)} ago</small></span></button>
          <div className="ig-photo-tools">
            {mine && <button className="ig-del" onClick={onDelete} aria-label="Delete post">Delete</button>}
            <button className="ig-x" onClick={onClose} aria-label="Close">{I.close}</button>
          </div>
        </header>
        {line.imageUrl && <img className="ig-photo-img" src={line.imageUrl} alt="" />}
        <div className="ig-photo-rail">
          <button className={line.liked ? "on" : ""} onClick={onLike} aria-label="Like">{line.liked ? I.heartOn : I.heart}{line.likes > 0 && <span>{line.likes}</span>}</button>
          <button className={line.saved ? "on" : ""} onClick={onSave} aria-label="Save">{line.saved ? I.bookmarkOn : I.bookmark}</button>
        </div>
        {line.body && <p className="ig-photo-cap"><b>{line.username ? line.username : line.name}</b> {line.body}</p>}
        {ev && <button className="lev" onClick={() => ctx.open(ev)}>{src && <img src={src} alt="" />}<span><b>{decode(ev.title)}</b><small>{ctx.schoolMap.get(ev.school)?.short ?? "Campus"} · {badge(ev)}</small></span></button>}
        {!user && <p className="fine">Sign in to like or save.</p>}
      </article>
    </div>
  );
}

function NewPhotoSheet({ ctx, user, token, onClose, onPosted }: { ctx: Ctx; user: User; token: string; onClose: () => void; onPosted: () => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [ev, setEv] = useState<Ev | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [resizing, setResizing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mine = useMemo(() => {
    const seen = new Set<string>(); const out: { e: Ev; tag: string }[] = [];
    for (const e of ctx.feed.events) if (ctx.going.has(e.id) && !seen.has(e.id)) { seen.add(e.id); out.push({ e, tag: e.host?.username === user.username && e.userEvent ? "Hosting" : "Going" }); }
    for (const e of ctx.feed.events) if (e.userEvent && e.host?.username && e.host.username === user.username && !seen.has(e.id)) { seen.add(e.id); out.push({ e, tag: "Hosting" }); }
    return out.sort((a, b) => a.e.start.localeCompare(b.e.start));
  }, [ctx.feed.events, ctx.going, user.username]);
  const choose = async (f: File | undefined) => { if (!f) return; setResizing(true); setError(""); try { setPhoto(await shrink(f, 1080, 135000)); } catch (x) { setError((x as Error).message); } setResizing(false); };
  const share = async () => {
    if (!photo || busy) return; setBusy(true); setError("");
    try {
      await api("/api/line", { method: "POST", token, body: JSON.stringify({ body: caption.trim(), image: photo, eventId: ev?.id, world: ev && /^[a-z0-9-]{2,32}$/.test(ev.school) ? ev.school : user.school && user.school !== "other" ? user.school : "all" }) });
      tel("photo_post", { targetId: ev?.id }); onPosted();
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet photosheet" role="dialog" aria-modal="true" aria-label="New photo post" onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>Cancel</button>} center={<b className="drop-title">New photo post</b>} right={<button className="ig-save" disabled={!photo || busy} onClick={share}>{busy ? "Sharing…" : "Share"}</button>} />
        <div className="photo-body">
          <button type="button" className={"photo-pick" + (photo ? " has" : "")} onClick={() => fileRef.current?.click()} aria-label="Choose a photo">
            {photo ? <img src={photo} alt="Preview" /> : <span>{I.photo}<b>{resizing ? "Resizing…" : "Choose a photo"}</b><small>From your camera roll. We shrink it so it’s fast.</small></span>}
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; choose(f); }} />
          {photo && <button className="link center" onClick={() => fileRef.current?.click()}>Change photo</button>}
          <div className="photo-cap">
            <Avatar p={user} cls="face sm" />
            <textarea value={caption} onChange={(e) => setCaption(e.target.value.slice(0, 280))} placeholder="Write a caption..." rows={3} aria-label="Caption" />
          </div>
          <p className="drop-label">Tag an event</p>
          {ev ? <div className="lev static">{evImg(ev) && <img src={evImg(ev)} alt="" />}<span><b>{decode(ev.title)}</b><small>{ctx.schoolMap.get(ev.school)?.short ?? "Campus"} · {badge(ev)}</small></span><button onClick={() => setEv(null)} aria-label="Remove tag">{I.close}</button></div>
            : <>
              <div className="pills tight wrap">
                {mine.slice(0, 8).map(({ e, tag }) => <button key={e.id} className="pill" onClick={() => setEv(e)}>{tag} · {decode(e.title).slice(0, 26)}{e.title.length > 26 ? "…" : ""}</button>)}
                {!mine.length && <span className="fine">Tap I’m Going on an event to tag it quickly.</span>}
                <button className="pill" onClick={() => setPick(!pick)}>{I.tag} Search events</button>
              </div>
              {pick && <EventAttach feed={ctx.feed} onPick={(e) => { setEv(e); setPick(false); }} />}
            </>}
          {error && <p className="form-err" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  );
}


/* ====================================================== Tap Ins for music + games (each gets a Chain) */
type Tapin = { kind: "music" | "game"; provider: string | null; mediaType: string | null; mediaUrl: string | null; embedUrl: string | null; art: string | null; game: string | null; platform: string | null; crew: string | null; inviteCode: string | null; link: string | null; chainRoot: string | null };
const PLATFORMS = ["PS5", "Xbox", "PC"] as const;
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
function SessionSheet({ user, token, initial, onClose, onCreated }: { user: User; token: string; initial: "music" | "game"; onClose: () => void; onCreated: (e: Ev) => void }) {
  const [kind, setKind] = useState<"music" | "game">(initial);
  const [link, setLink] = useState(""); const [track, setTrack] = useState<{ title: string; art: string | null; provider: string } | null>(null);
  const [game, setGame] = useState(""); const [platform, setPlatform] = useState<string>("PS5"); const [crew, setCrew] = useState(""); const [code, setCode] = useState(""); const [gLink, setGLink] = useState(""); const [title, setTitle] = useState("");
  const [when, setWhen] = useState(() => localInput(new Date(Date.now() + 3600e3)));
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const preview = async () => {
    setError(""); setTrack(null); if (!link.trim()) return; setBusy(true);
    try { const r = await api<{ track: { title: string; art: string | null; provider: string } }>("/api/music/resolve?url=" + encodeURIComponent(link.trim())); setTrack(r.track); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      const st = new Date(when); if (isNaN(st.getTime())) throw new Error("Pick a time");
      const r = await api<{ event: Ev }>("/api/sessions", { method: "POST", token, body: JSON.stringify(kind === "music" ? { kind, link: link.trim(), start: st.toISOString(), title: title.trim() || undefined } : { kind, game, platform, start: st.toISOString(), crew, inviteCode: code, link: gLink.trim() || undefined, title: title.trim() || undefined }) });
      tel("event_create", { targetId: r.event.id, title: r.event.title }); onCreated(r.event);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet createsheet" role="dialog" aria-modal="true" aria-label="Start a Tap In" onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>Cancel</button>} center={<b className="drop-title">{kind === "music" ? "Listening Tap In" : "Game session"}</b>} />
        <form className="form ce-form" onSubmit={submit}>
          <div className="seg mini"><button type="button" className={kind === "music" ? "on" : ""} onClick={() => setKind("music")}>Listening</button><button type="button" className={kind === "game" ? "on" : ""} onClick={() => setKind("game")}>Game</button></div>
          {kind === "music" ? (
            <>
              <input value={link} onChange={(e) => { setLink(e.target.value.trim()); setTrack(null); }} onBlur={() => void preview()} placeholder="Paste a Spotify or Apple Music link" type="url" aria-label="Music link" />
              <p className="fine">Track, album or playlist. Title and art come from Spotify's public oEmbed or the Apple Music page. Nothing is made up.</p>
              {track && <div className="five-track">{track.art && <img src={track.art} alt="" />}<span><b>{track.title}</b><small>{track.provider === "spotify" ? "Spotify" : "Apple Music"}</small></span></div>}
            </>
          ) : (
            <>
              <input required value={game} onChange={(e) => setGame(e.target.value.slice(0, 60))} placeholder="Game (e.g. GTA Online)" aria-label="Game" />
              <div className="pills tight wrap">{PLATFORMS.map((p) => <button type="button" key={p} className={"pill" + (platform === p ? " on" : "")} onClick={() => setPlatform(p)}>{p}</button>)}</div>
              <input value={crew} onChange={(e) => setCrew(e.target.value.slice(0, 60))} placeholder="Crew name (optional)" aria-label="Crew" />
              <input value={code} onChange={(e) => setCode(e.target.value.slice(0, 40))} placeholder="Invite code (optional)" aria-label="Invite code" />
              <input value={gLink} onChange={(e) => setGLink(e.target.value.trim())} placeholder="Link, e.g. a Discord invite (optional)" type="url" aria-label="Link" />
            </>
          )}
          <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 100))} placeholder={kind === "game" ? "Name it, e.g. GTA Online heist tonight (optional)" : "Name it (optional)"} aria-label="Title" />
          <label className="ce-two"><span>{kind === "music" ? "Listening at" : "Starts"}</span><input required type="datetime-local" min={localInput(new Date(Date.now() - 36e5))} value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Time" /></label>
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn-primary big" disabled={busy || (kind === "music" ? !link : game.trim().length < 2)}>{busy ? "Working…" : kind === "music" ? "Start Listening Tap In" : "Start session"}</button>
          <p className="fine">People tap in to join. Joining adds them to the session's Chain, a small chain of lines for everyone in it.</p>
        </form>
      </div>
    </div>
  );
}
/** Embed + deep links + crew details for a music / game Tap In, shown at the top of the event sheet. */
function SessionPanel({ ev, onChain, flash }: { ev: Ev; onChain: () => void; flash: (m: string) => void }) {
  const t = ev.tapin; if (!t) return null;
  const copy = (s: string, m: string) => { navigator.clipboard?.writeText(s).then(() => flash(m)).catch(() => flash(s)); };
  return (
    <section className="five-session">
      {t.kind === "music" && t.embedUrl && (
        <iframe className={"five-embed " + t.provider} src={t.embedUrl} title="Music player" loading="lazy" height={t.provider === "spotify" ? 152 : 175} allow="autoplay *; encrypted-media *; clipboard-write" sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-top-navigation-by-user-activation" />
      )}
      {t.kind === "music" && t.mediaUrl && (
        <div className="gt-strip">
          <a className="gt" href={t.mediaUrl} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_trip", { targetId: ev.id, value: t.provider || "" })}>{Ico.share}<span>{t.provider === "spotify" ? "Open in Spotify" : "Open in Apple Music"}</span></a>
          {t.provider === "apple" && <a className="gt" href={t.mediaUrl.replace(/^https:/, "music:")}>{Ico.share}<span>Music app</span></a>}
          {t.provider === "spotify" && t.mediaType && <a className="gt" href={"spotify:" + t.mediaType + ":" + t.mediaUrl.split("/").pop()}>{Ico.share}<span>Spotify app</span></a>}
        </div>
      )}
      {t.kind === "game" && (
        <div className="five-facts">
          <p><b>{t.game}</b><span>{t.platform}</span></p>
          {t.crew && <p><b>Crew</b><span>{t.crew}</span></p>}
          {t.inviteCode && <p><b>Invite code</b><button className="chip-btn" onClick={() => copy(t.inviteCode!, "Invite code copied")}>{t.inviteCode} · copy</button></p>}
          {t.link && <a className="btn-official" href={t.link} target="_blank" rel="noopener noreferrer">{/discord\./.test(t.link) ? "Open Discord invite" : "Open link"} {I.ext}</a>}
        </div>
      )}
      {t.chainRoot && <button className="btn-primary five-chain-btn" onClick={onChain}>{Ico.chains}<span>Open the Chain</span></button>}
    </section>
  );
}


/* ====================================================== Mine: nana's profile / Mine feed style */
type PinItem = { id: string; title: string; img: string; ev?: Ev; line?: Line; sub: string };
type MineTab = "grid" | "masonry" | "feed" | "list" | "branch";
type PeopleRow = { id: string; name: string; username: string; school: string; avatarUrl: string | null; iFollow: boolean; followsMe: boolean };
const IC = (children: React.ReactNode) => <svg width="23" height="23" viewBox="0 0 24 24" fill="none" aria-hidden>{children}</svg>;
const MINE_ICONS: Record<MineTab, React.ReactNode> = {
  /* Tab icons ported from nanaabat/nana new/esi/components/feed/Ii1ProfileView.tsx (ProfileTabIcon): feed, lines, pulse, forks. */
  grid: <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="2" y="2" width="12.9" height="12.9" rx="0.4" /><rect x="16.1" y="2" width="5.9" height="5.9" rx="0.4" /><rect x="16.1" y="9.1" width="5.9" height="5.9" rx="0.4" /><rect x="2" y="16.1" width="5.9" height="5.9" rx="0.4" /><rect x="9.1" y="16.1" width="12.9" height="5.9" rx="0.4" /></svg>,
  masonry: <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><circle cx="7.6" cy="7.6" r="3.1" /><circle cx="16.4" cy="7.6" r="3.1" /><circle cx="7.6" cy="16.4" r="3.1" /><circle cx="16.4" cy="16.4" r="3.1" /></svg>,
  feed: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 7.5h14M5 12h10M5 16.5h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>,
  list: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 6.5h16M4 12h10M4 17.5h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><circle cx="18.2" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.6" /></svg>,
  branch: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="6" cy="6" r="2" stroke="currentColor" strokeWidth="1.5" /><circle cx="18" cy="6" r="2" stroke="currentColor" strokeWidth="1.5" /><circle cx="6" cy="18" r="2" stroke="currentColor" strokeWidth="1.5" /><path d="M6 8v8M18 8v1.25A5 5 0 0 1 13 14.25H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};
const PINE_PREVIEW = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("pinepreview") === "1";
const PINE_TAB_ICON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 3.5v17M15 3.5v17M4 9h16M4 15h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
function MineView({ ctx, env, user, token, tick, onSignIn, onDrop, onSettings, onEdit, onCreateEvent, onSession, onLine }: { ctx: Ctx; env: LineEnv; user: User | null; token: string | null; tick: number; onSignIn: () => void; onDrop: (c: DropCtx) => void; onSettings: () => void; onEdit: () => void; onCreateEvent: () => void; onSession: (k: "music" | "game") => void; onLine: () => void }) {
  const [tab, setTab] = useState<MineTab>("masonry");
  // Pine mock: ?minetab=pine opens the repurposed Pine tab (only with ?pinepreview=1).
  useEffect(() => { const q = new URLSearchParams(window.location.search); if (q.get("minetab") === "pine" || q.get("minetab") === "pines") setTab("branch"); }, []);
  const [data, setData] = useState<PublicProfile | null>(null);
  const [people, setPeople] = useState<PeopleRow[]>([]);
  const [fol, setFol] = useState<{ followers: number; following: number }>({ followers: 0, following: 0 });
  const [menu, setMenu] = useState(false), [acctOpen, setAcctOpen] = useState(false), [statsOpen, setStatsOpen] = useState(false), [pinMenu, setPinMenu] = useState<string | null>(null), [photoOpen, setPhotoOpen] = useState(false), [bump, setBump] = useState(0);
  useEffect(() => {
    if (!user?.username || !API) return;
    api<PublicProfile & { user: PublicProfile["user"] & { followers?: number; following?: number } }>("/api/users/" + user.username, { token }).then((d) => { setData(d); setFol({ followers: d.user.followers ?? 0, following: d.user.following ?? 0 }); }).catch(() => {});
    if (token) api<{ people: PeopleRow[] }>("/api/me/following", { token }).then((d) => setPeople(d.people)).catch(() => {});
  }, [user?.username, token, tick, bump]);
  const lines = data?.lines ?? [];
  const friends = people.filter((p) => p.followsMe).length;
  const lovers = lines.reduce((n, l) => n + l.likes, 0);
  /* "Forks" now counts what you are going to (events you tapped in / RSVP'd to). It used to be the total times other people forked your Lines. */
  const forks = ctx.going.size;
  const evs = useMemo(() => {
    const seen = new Set<string>(); const out: Ev[] = [];
    for (const e of [...(data?.hostedEvents ?? []), ...ctx.feed.events.filter((x) => ctx.going.has(x.id)), ...ctx.feed.events.filter((x) => ctx.saved.has(x.id))]) { if (!seen.has(e.id)) { seen.add(e.id); out.push(e); } }
    return out;
  }, [data, ctx.feed.events, ctx.going, ctx.saved]);
  const pins: PinItem[] = useMemo(() => [
    ...lines.filter((l) => l.imageUrl && !l.parentId).map((l) => ({ id: "l" + l.id, title: l.body || "Photo", img: l.imageUrl!, line: l, sub: "Photo" })),
    ...evs.map((e) => ({ id: "e" + e.id, title: decode(e.title), img: evImg(e), ev: e, sub: badge(e) })),
  ], [lines, evs]);
  // five Wrapped: "Your 2026 Wrapped" shows on Mine in December and January; ?wrapped=1 (or =2026) opens it any time
  const [wrYear, setWrYear] = useState<number | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("wrapped");
    const y = !wrappedAvailable() ? null : q && /^\d{4}$/.test(q) ? Number(q) : q ? new Date().getFullYear() : wrappedSeason();
    setWrYear(y); if (q && user && y != null) { openWrapped(y); try { const u = new URL(window.location.href); u.searchParams.delete("wrapped"); window.history.replaceState(null, "", u.pathname + u.search); } catch {} }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user) return (
    <main className="five-mine"><FiveBar className="fs-bar--mine" center={<b className="five-handle">Mine</b>} />
      <div className="five-empty"><p>Sign in to see your profile, your events and your Lines.</p><button className="btn-primary big" onClick={onSignIn}>Sign in</button></div></main>
  );
  const shareProfile = () => { openShare({ kind: "profile", url: shareProfileUrl(SITE, user.username), name: user.name, handle: user.username || "", bio: user.bio ?? null, avatarUrl: user.avatarUrl }); };
  const open = (p: PinItem) => { if (p.ev) ctx.open(p.ev); else if (p.line?.eventId) { const e = ctx.feed.events.find((x) => x.id === p.line!.eventId); if (e) ctx.open(e); else onLine(); } else onLine(); };
  const Thumb = ({ p, cls }: { p: PinItem; cls?: string }) => p.img ? <img className={cls} src={p.img} alt="" loading="lazy" /> : <span className={"five-ph " + (cls || "")}>{p.title}</span>;
  return (
    <main className="five-mine">
      <FiveBar className="fs-bar--mine"
        left={<button className="five-top-btn" aria-label="Create" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="4" y="4" width="16" height="16" rx="0" stroke="currentColor" strokeWidth="2.15" /><path d="M12 8v8M8 12h8" stroke="currentColor" strokeWidth="2.15" strokeLinecap="round" /></svg></button>}
        center={<button className="five-top-handle" aria-haspopup="dialog" aria-expanded={acctOpen} onClick={() => setAcctOpen(true)}><span className="five-top-at">{user.username || user.name.split(" ")[0].toLowerCase()}</span>{(user.verified || data?.user.verified) && <TimeMachineMark variant="dial" className="five-top-dial" />}<svg className="five-top-chev" width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden><path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
        right={<button className="five-top-btn" aria-label="Settings and activity" aria-haspopup="dialog" onClick={onSettings}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></button>} />
      {/* Header ported from nanaabat/nana new/esi/components/feed/Ii1ProfileView.tsx (hero, identity, stat grid, icon actions) */}
      <section className="ii1-profile ii1-profile--stacked ii1-profile--tight five-mine-profile" aria-label="Profile">
        <div className="ii1-profile__hero">
          <div className="ii1-profile__avatar-wrap"><div className="ii1-profile__avatar" aria-hidden><img src={user.avatarUrl || defAv(user.name)} alt="" /></div></div>
          <div className="ii1-profile__identity">
            <div className="ii1-profile__name-row">
              <h1 className="ii1-profile__name">{user.name}</h1>
              {(user.verified || data?.user.verified) && <TimeMachineMark variant="dial" />}
            </div>
            <div className="ii1-profile__metrics"><div className="ii1-social">
              <div className="ii1-profile__stat-grid" aria-label="Profile stats">
                {([["followers", fol.followers], ["following", fol.following], ["forks", forks], ["friends", friends], ["haters", 0], ["lovers", lovers]] as const).map(([k, v]) => <span key={k} className="ii1-social__stat ii1-social__stat--static"><strong>{v}</strong><span>{k}</span></span>)}
              </div>
            </div></div>
            <div className="ii1-profile__actions ii1-profile__actions--icons">
              <button type="button" className="ii1-profile__btn ii1-profile__btn--circle ii1-profile__btn--icon ii1-profile__btn--primary" aria-label="New post" title="New post" onClick={() => setMenu(true)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
              <button type="button" className="ii1-profile__btn ii1-profile__btn--circle ii1-profile__btn--icon ii1-profile__btn--icon-surface" aria-label="Insights" title="Insights" aria-pressed={statsOpen} onClick={() => setStatsOpen(!statsOpen)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 19V5M4 19h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><path d="M8 15V9M12 17V7M16 13v-2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></button>
              <button type="button" className="ii1-profile__btn ii1-profile__btn--circle ii1-profile__btn--icon ii1-profile__btn--icon-surface" aria-label="Edit profile" title="Edit profile" onClick={onEdit}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
              <button type="button" className="ii1-profile__btn ii1-profile__btn--circle ii1-profile__btn--icon ii1-profile__btn--icon-surface" aria-label="Share profile" title="Share profile" onClick={() => void shareProfile()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
            </div>
          </div>
        </div>
      </section>
      {(user.bio || (user.eduConfirmed && user.showSchool && ctx.schoolMap.get(user.school))) && <div className="five-about">{user.bio && <p>{user.bio}</p>}{user.eduConfirmed && user.showSchool && ctx.schoolMap.get(user.school) && <p className="mute">{ctx.schoolMap.get(user.school)!.name}</p>}</div>}
      {wrYear != null && token && <WrappedEntry year={wrYear} onOpen={() => openWrapped(wrYear)} />}
      {statsOpen && <div className="five-statbox"><p><b>{lines.length}</b> Lines</p><p><b>{lines.reduce((n, l) => n + l.seals, 0)}</b> seals on your Lines</p><p><b>{ctx.going.size}</b> going</p><p><b>{ctx.saved.size}</b> saved</p><p><b>{data?.hostedEvents?.length ?? 0}</b> events hosted</p></div>}
      <div className="ii1-profile ii1-profile--tight five-mine-tabs"><div className="ii1-profile__tabs-row"><nav className="ii1-profile__tabs ii1-profile__tabs--phone" aria-label="Mine views">{(Object.keys(MINE_ICONS) as MineTab[]).map((t) => <button key={t} type="button" className={"ii1-profile__tab" + (tab === t ? " is-active" : "")} aria-label={t === "branch" ? "Pine" : t} aria-pressed={tab === t} onClick={() => setTab(t)}><span className="ii1-profile__tab--icon">{t === "branch" ? PINE_TAB_ICON : MINE_ICONS[t]}</span></button>)}</nav></div></div>
      {tab === "grid" && (pins.length ? <div className="ig3">{pins.map((p) => <button key={p.id} className={"g-tile" + (p.img ? "" : " noimg")} onClick={() => open(p)} aria-label={p.title}>{p.img ? <img src={p.img} alt="" loading="lazy" /> : <span className="g-type">{p.title}</span>}{p.ev && <span className="g-when">{badge(p.ev)}</span>}</button>)}</div> : <div className="ig3 five-skel" aria-label="Nothing here yet">{[0,1,2,3,4,5,6,7,8].map((i) => <span key={i} className="g-tile sk" />)}</div>)}
      {tab === "masonry" && (<>{pins.length ? <div className="five-masonry">{pins.map((p) => (
        <div key={p.id} className="five-pin"><button className="five-pin-img" onClick={() => open(p)}><Thumb p={p} /></button>
          <div className="five-pin-meta"><span>{p.title}</span><button aria-label="More" onClick={() => setPinMenu(pinMenu === p.id ? null : p.id)}>…</button></div>
          {pinMenu === p.id && <div className="five-menu small" role="menu"><button onClick={() => { setPinMenu(null); open(p); }}>Open</button>{p.ev && <button onClick={() => { setPinMenu(null); ctx.share?.(p.ev!); }}>Share</button>}{p.ev && ctx.saved.has(p.ev.id) && <button onClick={() => { setPinMenu(null); ctx.toggleSave(p.ev!); }}>Unsave</button>}{p.ev && ctx.going.has(p.ev.id) && <button onClick={() => { setPinMenu(null); void ctx.toggleGoing?.(p.ev!); }}>Not going</button>}{p.line && <button onClick={async () => { setPinMenu(null); try { await api("/api/line/" + p.line!.id + "/delete", { method: "POST", token }); setBump((b) => b + 1); } catch (x) { env.flash((x as Error).message); } }}>Delete</button>}</div>}
        </div>))}</div> : <div className="five-masonry five-skel" aria-hidden>{[0,1,2,3,4,5].map((i) => <div key={i} className={"five-pin"}><span className={"five-pin-img sk h" + (i % 3)} /></div>)}</div>}</>)}
      {tab === "feed" && (pins.length ? <div className="five-feed">{pins.map((p, i) => (
        <article key={p.id} className="five-fcard">
          <div className="five-fimg"><button className="five-fmain" onClick={() => open(p)}><Thumb p={p} /></button>
            <div className="five-rail" aria-hidden>{pins.filter((_, j) => j !== i).slice(0, 3).map((q) => <span key={q.id}>{q.img ? <img src={q.img} alt="" /> : null}</span>)}</div></div>
          <h3>{p.title}</h3><p className="mute">{p.sub}{p.ev ? " · " + (ctx.schoolMap.get(p.ev.school)?.short ?? "") : ""}</p>
          <div className="five-facts-row">
            <span>{Ico.stats}</span>
            <button aria-label="Love">{p.line ? Ico.heart(p.line.liked) : p.ev ? Ico.heart(ctx.saved.has(p.ev.id)) : null}<small>{p.line ? p.line.likes : ""}</small></button>
            <button aria-label="Fork" onClick={() => p.ev ? ctx.openLine?.(p.ev) : onLine()}>{Ico.fork}<small>{p.line ? p.line.forks : ""}</small></button>
            <button aria-label="Send" onClick={() => p.ev ? ctx.share?.(p.ev) : void shareProfile()}>{Ico.share}</button>
          </div>
        </article>))}</div> : <p className="empty">Nothing in your feed yet.</p>)}
      {tab === "list" && (pins.length ? <ul className="five-list">{pins.map((p) => <li key={p.id}><button onClick={() => open(p)}><Thumb p={p} cls="five-lt" /><span><b>{p.title}</b><small>{p.sub}</small></span>{p.ev && ctx.going.has(p.ev.id) && <i className="ev-tile-going">{I.check}</i>}</button></li>)}</ul> : <p className="empty">Your list is empty.</p>)}
      {tab === "branch" && (
        <div className="pc-mine-pines">
          <p className="empty pc-mine-empty">Pines you join show up here.</p>
        </div>
      )}
      {menu && <div className="sheet-back" onClick={() => setMenu(false)}><div className="sheet five-opt-sheet" role="dialog" aria-modal="true" aria-label="Create" onClick={(e) => e.stopPropagation()}>
        <i className="five-grab" aria-hidden /><h2 className="five-opt-h">Create</h2>
        <ul className="five-opts">
          <li><button onClick={() => { setMenu(false); onDrop({ world: homeWorld(user) }); }}><span className="five-opt-ic">{I.drop}</span><span className="five-opt-tx"><b>Line</b><small>One line, with a photo or an event attached</small></span><i>›</i></button></li>
          <li><button onClick={() => { setMenu(false); setPhotoOpen(true); }}><span className="five-opt-ic">{I.photo}</span><span className="five-opt-tx"><b>Photo post</b><small>Share a moment from an event you went to</small></span><i>›</i></button></li>
          <li><button onClick={() => { setMenu(false); onCreateEvent(); }}><span className="five-opt-ic">{I.cal}</span><span className="five-opt-tx"><b>Event</b><small>Host something and get a Tap In link</small></span><i>›</i></button></li>
          <li><button onClick={() => { setMenu(false); onSession("music"); }}><span className="five-opt-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 18V6l10-2v12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><circle cx="6.5" cy="18" r="2.5" stroke="currentColor" strokeWidth="1.8" /><circle cx="16.5" cy="16" r="2.5" stroke="currentColor" strokeWidth="1.8" /></svg></span><span className="five-opt-tx"><b>Listening Tap In</b><small>Listen together and chat in a Chain</small></span><i>›</i></button></li>
          <li><button onClick={() => { setMenu(false); onSession("game"); }}><span className="five-opt-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3" y="8" width="18" height="9" rx="4.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8 10.5v4M6 12.5h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><circle cx="15.5" cy="11.8" r="1" fill="currentColor" /><circle cx="17.8" cy="13.6" r="1" fill="currentColor" /></svg></span><span className="five-opt-tx"><b>Game session</b><small>Play together and chat in a Chain</small></span><i>›</i></button></li>
        </ul></div></div>}
      {acctOpen && <div className="sheet-back" onClick={() => setAcctOpen(false)}><div className="sheet five-opt-sheet" role="dialog" aria-modal="true" aria-label="Switch account" onClick={(e) => e.stopPropagation()}>
        <i className="five-grab" aria-hidden /><h2 className="five-opt-h">Switch account</h2>
        <ul className="five-opts">
          <li><button className="five-acct-cur" aria-current="true" onClick={() => setAcctOpen(false)}><Avatar p={user} cls="five-acct-av" /><span className="five-opt-tx"><b>{user.name}</b><small>@{user.username || user.name.split(" ")[0].toLowerCase()}</small></span><span className="five-acct-check" aria-label="Current account">{I.check}</span></button></li>
          <li><button onClick={() => { setAcctOpen(false); onSignIn(); }}><span className="five-opt-ic">{I.plus}</span><span className="five-opt-tx"><b>Add account</b><small>Sign in or create another account</small></span><i>›</i></button></li>
        </ul></div></div>}
      {photoOpen && token && <NewPhotoSheet ctx={ctx} user={user} token={token} onClose={() => setPhotoOpen(false)} onPosted={() => { setPhotoOpen(false); setBump((b) => b + 1); }} />}
    </main>
  );
}

/* ====================================================== Pine: groups + friends */
function PineView({ ctx, env, user, token, mySchool, onSignIn, onLocation }: { ctx: Ctx; env: LineEnv; user: User | null; token: string | null; mySchool: string | null; onSignIn: () => void; onLocation: () => void }) {
  const [room, setRoom] = useState<"groups" | "friends" | "followers" | "find">("groups");
  const [rows, setRows] = useState<PeopleRow[]>([]); const [q, setQ] = useState(""); const [loading, setLoading] = useState(false);
  const loadList = useCallback(async () => {
    if (!token || (room !== "friends" && room !== "followers")) return; setLoading(true);
    try { const r = await api<{ people: PeopleRow[] }>(room === "friends" ? "/api/me/following" : "/api/me/followers", { token }); setRows(r.people); } catch { setRows([]); }
    setLoading(false);
  }, [token, room]);
  useEffect(() => { void loadList(); }, [loadList]);
  useEffect(() => {
    if (room !== "find") return; const s = q.trim(); if (s.replace(/^@/, "").length < 2) { setRows([]); return; }
    const t = window.setTimeout(() => api<{ people: PeopleRow[] }>("/api/users?q=" + encodeURIComponent(s), { token }).then((r) => setRows(r.people)).catch(() => setRows([])), 250);
    return () => window.clearTimeout(t);
  }, [q, room, token]);
  const follow = async (p: PeopleRow) => {
    if (!token) { onSignIn(); return; }
    try { const r = await api<{ following: boolean }>("/api/users/" + p.username + "/follow", { method: "POST", token }); setRows((x) => x.map((y) => y.id === p.id ? { ...y, iFollow: r.following } : y)); env.flash(r.following ? "Following @" + p.username : "Unfollowed"); } catch (x) { env.flash((x as Error).message); }
  };
  const items = [{ id: "groups", label: "Verse", icon: Ico.pineVerse }, { id: "friends", label: "Vaurs", icon: Ico.pineVaurs }, { id: "followers", label: "Vous", icon: Ico.pineVous }, { id: "find", label: "Vault", icon: Ico.pineVault }];
  return (
    <section className="five-pine ii1-line-surface">
      <FiveBar center={<h1 className="fs-bar__title">{room === "groups" ? "Groups" : room === "friends" ? "Friends" : room === "followers" ? "Followers" : "Find people"}</h1>} right={<ShareIconButton label="Share Pine" onClick={() => sharePage("pine", SITE, user?.username)} />} />
      {room === "groups" && <PineQuietHome ctx={ctx} token={token} user={user} mySchool={mySchool} onSignIn={onSignIn} />}
      {room !== "groups" && (
        <div className="five-people">
          {room === "find" && <label className="ii1-line-worlds__search"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search @username or name" autoFocus aria-label="Find people" /></label>}
          {!token && room !== "find" && <div className="five-empty"><p>Sign in to see who you follow.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div>}
          {loading && <p className="ii1-line-feed__hint">Loading…</p>}
          {token && !loading && rows.length === 0 && <p className="ii1-line-feed__hint">{room === "find" ? "Type at least 2 letters." : room === "friends" ? "You aren't following anyone yet. Use Find to add people." : "No followers yet. Share your profile."}</p>}
          <ul className="five-list">{rows.map((p) => (
            <li key={p.id}><button className="five-prow" onClick={() => PROFILE(p.username)}><Avatar p={{ name: p.name, school: p.school, avatarUrl: p.avatarUrl }} cls="face" /><span><b>{p.name}</b><small>@{p.username}{p.followsMe ? " · follows you" : ""}</small></span></button>
              <button className={"chip-btn" + (p.iFollow ? " on" : "")} onClick={() => void follow(p)}>{p.iFollow ? "Following" : "Follow"}</button></li>))}</ul>
        </div>
      )}
      <FloatDock items={items} active={room} onSelect={(id) => { setRows([]); setRoom(id as typeof room); window.scrollTo(0, 0); }} pill="Add a friend" onPill={() => { setRows([]); setRoom("find"); }} ariaLabel="Pine navigation" circleSlide />
    </section>
  );
}


/* ====================================================== Dine: plans, eat, trips, rides + the cart */
type CartItem = { id: string; eventId: string | null; list: "event" | "tonight"; label: string; qty: number; storeName: string | null; storeKind: "eat" | "shop" | null; storeLat: number | null; storeLon: number | null; storeSite: string | null; source: "overpass" | "user"; note: string | null; createdAt: string };
type Place = { id: string; name: string; kind: "eat" | "shop"; type: string; cuisine: string | null; lat: number; lon: number; address: string | null; website: string | null; phone: string | null; hours: string | null; delivery: boolean | null; distanceM: number };
type NearbyRes = { source: string; fetchedAt: string; cached: boolean; items: Place[] };
let ORDER_FOR: (e: Ev | null) => void = () => {};
function useCart(token: string | null) {
  const [items, setItems] = useState<CartItem[]>([]);
  const load = useCallback(() => { if (!token || !API) { setItems([]); return; } api<{ items: CartItem[] }>("/api/cart", { token }).then((d) => setItems(d.items)).catch(() => {}); }, [token]);
  useEffect(() => { load(); }, [load]);
  const add = useCallback(async (it: Partial<CartItem> & { label: string }) => { const r = await api<{ item: CartItem }>("/api/cart", { method: "POST", token, body: JSON.stringify(it) }); setItems((x) => [r.item, ...x]); return r.item; }, [token]);
  const del = useCallback(async (id: string) => { setItems((x) => x.filter((y) => y.id !== id)); await api("/api/cart/" + id + "/delete", { method: "POST", token }).catch(() => {}); }, [token]);
  const qty = useCallback(async (id: string, q: number) => { const n = Math.min(99, Math.max(1, q)); setItems((x) => x.map((y) => y.id === id ? { ...y, qty: n } : y)); await api("/api/cart/" + id + "/qty", { method: "POST", token, body: JSON.stringify({ qty: n }) }).catch(() => {}); }, [token]);
  const clear = useCallback(async (eventId: string | null) => { setItems((x) => x.filter((y) => y.eventId !== eventId)); await api("/api/cart/clear", { method: "POST", token, body: JSON.stringify(eventId ? { eventId } : { list: "tonight" }) }).catch(() => {}); }, [token]);
  return { items, add, del, qty, clear, reload: load };
}
type CartApi = ReturnType<typeof useCart>;
const mi = (m: number) => (m < 160 ? Math.round(m * 3.28) + " ft" : (m / 1609).toFixed(m < 1609 ? 2 : 1) + " mi");
const ALCOHOL = /wine|beer|vodka|whisk|liquor|rum|gin|tequila|champagne|prosecco|spirits|seltzer|cider|bourbon|alcohol|mixer/i;
const evCoords = new Map<string, { ll: LatLng; approx: boolean } | null>();
const metroCity: Record<string, string> = { "metro:valley": "Amherst, MA", "metro:boston": "Boston, MA", "metro:nyc": "New York, NY", "metro:ct": "New Haven, CT", "metro:ri": "Providence, RI", "metro:vt": "Burlington, VT", "metro:upstate": "Ithaca, NY", "metro:pgh": "Pittsburgh, PA", "metro:philly": "Philadelphia, PA", "metro:dc": "Washington, DC", "metro:nc": "Durham, NC", "metro:atl": "Atlanta, GA", "metro:fl": "Tallahassee, FL" };
const schoolLL = (e: Ev): LatLng | null => CAMPUS[e.school] ?? metroOf(e.school)?.center ?? null;
async function eventLL(e: Ev, school?: School): Promise<{ ll: LatLng; approx: boolean } | null> {
  if (evCoords.has(e.id)) return evCoords.get(e.id)!;
  let out: { ll: LatLng; approx: boolean } | null = null;
  const base = schoolLL(e);
  if (e.location && API && !e.tapin) {
    try { const g = await api<{ found: boolean; lat: number; lon: number }>("/api/geocode?q=" + encodeURIComponent(venue(e, school))); if (g.found) { const p: LatLng = [g.lat, g.lon]; if (!base || km(p, base) < 120) out = { ll: p, approx: false }; } } catch {}
  }
  if (!out && base) out = { ll: base, approx: true };
  evCoords.set(e.id, out); return out;
}
function useNearby(ll: LatLng | null, kind: "eat" | "shop", on: boolean) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; data: NearbyRes | null }>({ loading: false, error: null, data: null });
  const key = ll ? ll[0].toFixed(3) + "," + ll[1].toFixed(3) : "";
  useEffect(() => {
    if (!ll || !on || !API) return; let live = true; setState({ loading: true, error: null, data: null });
    api<NearbyRes>("/api/nearby?lat=" + ll[0] + "&lon=" + ll[1] + "&kind=" + kind + "&radius=1600").then((d) => { if (live) setState({ loading: false, error: null, data: d }); }).catch((x) => { if (live) setState({ loading: false, error: (x as Error).message, data: null }); });
    return () => { live = false; };
  }, [key, kind, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const goUrl = (ll: LatLng | null, name: string) => ({
  google: ll ? "https://www.google.com/maps/dir/?api=1&destination=" + ll[0] + "," + ll[1] : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name),
  apple: ll ? "https://maps.apple.com/?daddr=" + ll[0] + "," + ll[1] + "&q=" + encodeURIComponent(name) : "https://maps.apple.com/?q=" + encodeURIComponent(name),
  uber: ll ? "https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=" + ll[0] + "&dropoff[longitude]=" + ll[1] + "&dropoff[nickname]=" + encodeURIComponent(name.slice(0, 60)) : "https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[formatted_address]=" + encodeURIComponent(name),
  lyft: ll ? "https://ride.lyft.com/ridetype?id=lyft&destination[latitude]=" + ll[0] + "&destination[longitude]=" + ll[1] : "https://ride.lyft.com/ridetype?id=lyft&destination[address]=" + encodeURIComponent(name),
});
const reserveUrl = (name: string) => "https://www.opentable.com/s?term=" + encodeURIComponent(name) + "&covers=2";

/* ---- the cart sheet */
function CartSheet({ cart, ctx, scope, userLL, address, onClose, flash, token }: { cart: CartApi; ctx: Ctx; scope: Ev | null; userLL: LatLng | null; address: string; onClose: () => void; flash: (m: string) => void; token: string | null }) {
  const [label, setLabel] = useState(""); const [q, setQ] = useState(1); const [store, setStore] = useState<Place | null>(null); const [err, setErr] = useState("");
  const [evLL, setEvLL] = useState<LatLng | null>(null);
  useEffect(() => { if (scope) eventLL(scope, ctx.schoolMap.get(scope.school)).then((r) => setEvLL(r?.ll ?? null)); }, [scope, ctx.schoolMap]);
  const anchor = scope ? evLL : userLL;
  const shops = useNearby(anchor, "shop", true);
  const eats = useNearby(anchor, "eat", true);
  const eid = scope ? scope.id : null;
  const mine = cart.items.filter((i) => (scope ? i.eventId === eid : true));
  const addItem = async (e: React.FormEvent) => {
    e.preventDefault(); const l = label.trim(); if (l.length < 2) return; setErr("");
    try { await cart.add({ label: l, qty: q, eventId: eid, list: eid ? "event" : "tonight", source: "user", ...(store ? { storeName: store.name, storeKind: store.kind, storeLat: store.lat, storeLon: store.lon, storeSite: store.website ?? undefined } : {}) } as Partial<CartItem> & { label: string }); setLabel(""); setQ(1); } catch (x) { setErr((x as Error).message); }
  };
  const addStore = async (p: Place) => { try { await cart.add({ label: (p.kind === "eat" ? "Order from " : "Shop at ") + p.name, qty: 1, eventId: eid, list: eid ? "event" : "tonight", source: "overpass", storeName: p.name, storeKind: p.kind, storeLat: p.lat, storeLon: p.lon, storeSite: p.website ?? undefined } as Partial<CartItem> & { label: string }); flash("Added " + p.name); } catch (x) { setErr((x as Error).message); } };
  const typed = mine.filter((i) => i.source === "user");
  const stores = [...new Set(mine.map((i) => i.storeName).filter(Boolean) as string[])];
  const term = (typed.length ? typed.slice(0, 3).map((i) => i.label).join(" ") : stores[0] || "").slice(0, 80);
  const qs = encodeURIComponent(term || "party supplies");
  const alc = mine.some((i) => ALCOHOL.test(i.label) || i.storeKind === "shop" && /liquor|wine|alcohol|beer/i.test(i.storeName || ""));
  const pl = anchor ? btoa(encodeURIComponent(JSON.stringify({ address: address || "", latitude: anchor[0], longitude: anchor[1] }))) : "";
  const hand: [string, string][] = [
    ["DoorDash", "https://www.doordash.com/search/store/" + qs + "/"],
    ["Uber Eats", "https://www.ubereats.com/search?q=" + qs + (pl ? "&pl=" + encodeURIComponent(pl) : "")],
    ["Instacart", "https://www.instacart.com/store/s?k=" + qs],
    ["GoPuff", "https://www.gopuff.com/search?q=" + qs],
    ...(alc ? [["Drizly", "https://drizly.com/search?q=" + qs] as [string, string]] : []),
  ];
  const go = (n: string) => { tel("cart_checkout", { targetId: eid || undefined, value: n }); if (address) navigator.clipboard?.writeText(address).then(() => flash("Delivery address copied · paste it at checkout")).catch(() => {}); };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet five-cart" role="dialog" aria-modal="true" aria-label="Cart" onClick={(e) => e.stopPropagation()}>
        <FiveBar className="fs-bar--sheet" left={<button className="link" onClick={onClose}>Done</button>} center={<b className="drop-title">{scope ? "Order for " + decode(scope.title).slice(0, 28) : "Your cart"}</b>} />
        <div className="five-cart-body">
          {!token && <div className="five-empty"><p>Sign in to keep a cart.</p></div>}
          {token && <>
            <p className="five-sub">{scope ? "Bring to this event" : "For tonight"} · {mine.length} {mine.length === 1 ? "item" : "items"}</p>
            <div className="five-tiles">
              {mine.map((i) => (
                <div className="five-ctile" key={i.id}>
                  <span className="five-pill">{i.label}</span>
                  <small>{i.storeName ? (i.source === "overpass" ? "OpenStreetMap · " : "from ") + i.storeName : "your item"}</small>
                  <div className="five-qty"><button aria-label="Less" onClick={() => void cart.qty(i.id, i.qty - 1)}>−</button><b>{i.qty}</b><button aria-label="More" onClick={() => void cart.qty(i.id, i.qty + 1)}>+</button></div>
                  <button className="five-x" aria-label={"Remove " + i.label} onClick={() => void cart.del(i.id)}>{I.close}</button>
                </div>))}
              {mine.length === 0 && <p className="empty">Nothing yet. Type what you're bringing, or add a store below.</p>}
            </div>
            <form className="five-add" onSubmit={addItem}>
              <input value={label} onChange={(e) => setLabel(e.target.value.slice(0, 80))} placeholder="Add an item (e.g. wine, chips, cups)" aria-label="Item" />
              <div className="five-qty"><button type="button" aria-label="Less" onClick={() => setQ(Math.max(1, q - 1))}>−</button><b>{q}</b><button type="button" aria-label="More" onClick={() => setQ(q + 1)}>+</button></div>
              <button className="btn-primary" disabled={label.trim().length < 2}>Add</button>
            </form>
            {store && <p className="fine">Tagging items from <b>{store.name}</b> · <button className="link" onClick={() => setStore(null)}>clear</button></p>}
            {err && <p className="form-err">{err}</p>}
            <h3 className="five-h2">Stores &amp; spots {anchor ? "near " + (scope ? "the venue" : "you") : ""}</h3>
            {!anchor && <p className="empty">Set your location to see real stores nearby.</p>}
            {(shops.loading || eats.loading) && <p className="empty">Loading from OpenStreetMap…</p>}
            {(shops.error || eats.error) && <p className="empty">{shops.error || eats.error}</p>}
            <div className="five-hrow">
              {[...(shops.data?.items ?? []).slice(0, 8), ...(eats.data?.items ?? []).slice(0, 6)].map((p) => (
                <div className={"five-ctile place" + (store?.id === p.id ? " on" : "")} key={p.id}>
                  <span className="five-pill">{p.name}</span><small>{p.type.replace(/_/g, " ")} · {mi(p.distanceM)}</small>
                  <div className="five-mini"><button onClick={() => setStore(store?.id === p.id ? null : p)}>{store?.id === p.id ? "Selected" : "Tag items"}</button><button onClick={() => void addStore(p)}>+ Cart</button></div>
                </div>))}
            </div>
            {mine.length > 0 && <>
              <h3 className="five-h2">Check out with</h3>
              <p className="fine">Deliver to: <b>{address || "set your location"}</b>. Opens the service with your items searched. Payment and ordering happen there, not in five.</p>
              <div className="five-hand">{hand.map(([n, u]) => <a key={n} className="btn-primary" href={u} target="_blank" rel="noopener noreferrer" onClick={() => go(n)}>{n}</a>)}</div>
              <button className="link" onClick={() => void cart.clear(eid)}>Clear this list</button>
            </>}
          </>}
        </div>
      </div>
    </div>
  );
}

/* ---- ranking: real signals only */
type Loved = { ev: Ev; score: number; why: string };
function rankLoved(events: Ev[], act: Record<string, Act>, ctx: Ctx, userLL: LatLng | null, festive: Set<string>, top10: Map<string, number>): Loved[] {
  return events.map((ev) => {
    const a = act[ev.id]; const parts: [number, string][] = [];
    if (a?.going) parts.push([a.going * 3, a.going + " going"]);
    if (a?.lines) parts.push([a.lines * 2, a.lines + (a.lines === 1 ? " Line" : " Lines")]);
    if (ctx.saved.has(ev.id)) parts.push([2, "saved by you"]);
    if (top10.has(ev.id)) parts.push([8 - top10.get(ev.id)! * 0.5, "Top 10 · #" + (top10.get(ev.id)! + 1)]);
    if (festive.has(ev.id)) parts.push([4, "festive pick"]);
    if (matches("following", ev, ctx.schoolMap, ctx.follows)) parts.push([5, "you follow"]);
    const ll = schoolLL(ev); if (userLL && ll) { const d = km(userLL, ll); if (d < 60) parts.push([Math.max(0.5, 6 - d / 12), d < 3 ? "near you" : Math.round(d * 0.621) + " mi away"]); }
    parts.sort((x, y) => y[0] - x[0]);
    return { ev, score: parts.reduce((n, p) => n + p[0], 0) + score(ev) / 40, why: parts.slice(0, 2).map((p) => p[1]).join(" · ") };
  }).sort((x, y) => y.score - x.score);
}
function PlaceTile({ p, cart, flash, onCart }: { p: Place; cart: CartApi; flash: (m: string) => void; onCart: () => void }) {
  const [go, setGo] = useState(false); const u = goUrl([p.lat, p.lon], p.name);
  const add = async () => { try { await cart.add({ label: (p.kind === "eat" ? "Order from " : "Shop at ") + p.name, qty: 1, source: "overpass", list: "tonight", storeName: p.name, storeKind: p.kind, storeLat: p.lat, storeLon: p.lon, storeSite: p.website ?? undefined } as Partial<CartItem> & { label: string }); flash("Added to your cart"); onCart(); } catch (x) { flash((x as Error).message); } };
  return (
    <div className="five-card">
      <div className="five-poster plain"><span className="five-type">{p.cuisine || p.type.replace(/_/g, " ")}</span><span className="five-pill">{p.name}</span></div>
      <p className="five-meta">{p.type.replace(/_/g, " ")}{p.cuisine ? " · " + p.cuisine : ""} · {mi(p.distanceM)}</p>
      <div className="five-quick">
        {p.kind === "eat" && <a href={reserveUrl(p.name)} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_reserve", { value: p.name.slice(0, 60) })}>Reserve</a>}
        {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer">Site</a>}
        <button onClick={() => setGo(!go)} aria-expanded={go}>Go</button>
        <button aria-label="Share spot" onClick={() => openShare({ kind: "place", url: sharePlaceUrl(SITE, { name: p.name, lat: p.lat, lon: p.lon, type: p.cuisine || p.type, address: p.address }, ME), title: p.name, when: [p.cuisine || p.type.replace(/_/g, " "), mi(p.distanceM)].filter(Boolean).join(" · "), where: p.address || "", imageUrl: null })}>{I.share}</button>
        <button onClick={() => void add()}>+ Cart</button>
      </div>
      {go && <div className="five-quick sub"><a href={u.google} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_directions", { value: "google" })}>Google Maps</a><a href={u.apple} target="_blank" rel="noopener noreferrer">Apple Maps</a><a href={u.uber} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_ride", { value: "uber" })}>Uber</a><a href={u.lyft} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_ride", { value: "lyft" })}>Lyft</a></div>}
    </div>
  );
}

/* ===== Verse feed (nana Verse layout, built from the spec + nana's VerseVaultPost structure) ===== */
type VSide = { key: string; badge: string; img: string | null; label: string; open: () => void };
type VItem = { key: string; kind: "place" | "event" | "trip" | "music"; badge: string; title: string; img: string | null; site?: string | null; sub: string; place?: Place; ev?: Ev; sides: VSide[]; who?: { name: string; school?: boolean } };
const verseImgCache = new Map<string, string | null>();
function useVerseImg(site: string | null | undefined): string | null {
  const [src, setSrc] = useState<string | null>(site ? verseImgCache.get(site) ?? null : null);
  useEffect(() => {
    if (!site) return;
    if (verseImgCache.has(site)) { setSrc(verseImgCache.get(site) ?? null); return; }
    let live = true;
    fetch(API + "/api/place-image?url=" + encodeURIComponent(site)).then((r) => r.json()).then((d: { image: string | null }) => { verseImgCache.set(site, d.image || null); if (live) setSrc(d.image || null); }).catch(() => { verseImgCache.set(site, null); });
    return () => { live = false; };
  }, [site]);
  return src;
}
function VerseImg({ src, site, label, cls }: { src: string | null; site?: string | null; label: string; cls: string }) {
  const og = useVerseImg(src ? null : site);
  const [bad, setBad] = useState(false);
  const use = !bad ? (src || og) : null;
  return use ? <img className={cls} src={use} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <span className={cls + " verse-neutral"} aria-hidden><i>{label.slice(0, 1).toUpperCase()}</i></span>;
}
function VersePost({ it, first, ctx, cartOpen, flash, onOpenPlace, onSettings }: { it: VItem; first: boolean; ctx: Ctx; flash: (m: string) => void; onOpenPlace: (p: Place) => void; onSettings: () => void; cartOpen: () => void }) {
  const [cur, setCur] = useState<VSide | null>(null);
  const [liked, setLiked] = useState(false), [forked, setForked] = useState(false), [sent, setSent] = useState(0);
  useEffect(() => { try { setLiked(localStorage.getItem("five_v_like_" + it.key) === "1"); } catch {} }, [it.key]);
  const mainImg = cur ? cur.img : it.img;
  const mainSite = cur ? null : it.site;
  const title = cur ? cur.label : it.title;
  const openMain = () => { if (cur) { cur.open(); return; } if (it.place) onOpenPlace(it.place); else if (it.ev) ctx.open(it.ev); };
  const like = () => { const n = !liked; setLiked(n); try { localStorage.setItem("five_v_like_" + it.key, n ? "1" : "0"); } catch {} };
  const share = () => {
    if (it.ev) { ctx.share?.(it.ev); setSent((n) => n + 1); return; }
    if (it.place) { const pl = it.place; openShare({ kind: "place", url: sharePlaceUrl(SITE, { name: pl.name, lat: pl.lat, lon: pl.lon, type: pl.cuisine || pl.type, address: pl.address }, ME), title: pl.name, when: [pl.cuisine || pl.type, pl.distanceM ? (pl.distanceM / 1609.34).toFixed(1) + " mi away" : ""].filter(Boolean).join(" · "), where: pl.address || "", imageUrl: it.img || null }); setSent((n) => n + 1); return; }
    openShare({ kind: "place", url: SITE, title, when: "", where: "", imageUrl: null });
  };
  const saved = it.ev ? ctx.saved.has(it.ev.id) : false;
  return (
    <article className="verse-post">
      {it.who && <header className="verse-who"><span className="verse-who__av">{it.img || it.site ? <VerseImg src={it.img} site={it.site} label={it.who.name} cls="verse-who__img" /> : null}</span><b>{it.who.name}</b>{it.who.school && <VerifiedSeal size={15} title="Official school source" />}</header>}
      <div className="verse-stage">
        <div className="verse-card" onClick={openMain} role="button" tabIndex={0} aria-label={title}>
          <VerseImg key={mainImg || mainSite || "n"} src={mainImg} site={mainSite} label={title} cls="verse-card__img" />
          <span className="verse-card__name">{title}</span>
          {first && <button className="verse-float verse-float--l" aria-label="Settings" onClick={(e) => { e.stopPropagation(); onSettings(); }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></button>}
        </div>
        <div className="verse-rail" aria-label="Related">
          {first && <button className="verse-float verse-float--r" aria-label="Add to cart" onClick={() => cartOpen()}>+</button>}
          {it.sides.slice(0, 3).map((sd, k) => (
            <button key={sd.key} className={"verse-thumb" + ((cur ? cur.key === sd.key : k === 0 && false) ? " is-on" : "")} aria-label={sd.label} onClick={() => setCur(cur && cur.key === sd.key ? null : sd)}>
              <VerseImg src={sd.img} label={sd.label} cls="verse-thumb__img" />
              <span className="verse-thumb__badge">{sd.badge}</span>
            </button>
          ))}
        </div>
      </div>
      <h3 className="verse-title">{title}</h3>
      <p className="verse-sub">{it.sub}</p>
      <div className="verse-acts">
        <span className="verse-act" aria-label="Stats">{Ico.stats}</span>
        <button className={"verse-act" + (liked ? " on" : "")} aria-label="Heart" aria-pressed={liked} onClick={like}>{Ico.heart(liked)}{liked && <small>1</small>}</button>
        <button className={"verse-act" + (it.ev && saved ? " on" : forked ? " on" : "")} aria-label={it.ev ? "Save" : "Fork"} onClick={() => { if (it.ev) ctx.toggleSave(it.ev); else setForked(!forked); }}>{Ico.fork}</button>
        <button className="verse-act" aria-label="Send" onClick={() => void share()}>{Ico.share}{sent > 0 && <small>{sent}</small>}</button>
      </div>
    </article>
  );
}

function VerseWine({ ctx, cart, eat, shop, trips, sessions, plans, loved, onLocation, flash, openCart }: { ctx: Ctx; cart: CartApi; eat: Place[]; shop: Place[]; trips: Loved[]; sessions: Ev[]; plans: Ev[]; loved: Loved[]; userMetro: unknown; onLocation: () => void; flash: (m: string) => void; openCart: (e: Ev | null) => void; }) {
  const [detail, setDetail] = useState<Place | null>(null);
  const items = useMemo(() => {
    const out: VItem[] = [];
    const evSide = (e: Ev, badge = "E"): VSide => ({ key: "e" + e.id, badge, img: evImg(e) || null, label: decode(e.title), open: () => ctx.open(e) });
    const placeSide = (p: Place): VSide => ({ key: "p" + p.id, badge: p.kind === "eat" ? "R" : "S", img: null, label: p.name, open: () => setDetail(p) });
    const near = plans[0] ?? loved[0]?.ev ?? null;
    eat.slice(0, 10).forEach((p, i) => {
      const sides: VSide[] = [];
      if (near) sides.push(evSide(near));
      if (sessions.length) sides.push(evSide(sessions[i % sessions.length], "M"));
      const other = eat[(i + 1) % Math.max(1, eat.length)]; if (other && other.id !== p.id) sides.push(placeSide(other));
      out.push({ key: "eat" + p.id, kind: "place", badge: "R", title: p.name, img: null, site: p.website, sub: [p.cuisine || p.type.replace(/_/g, " "), mi(p.distanceM)].filter(Boolean).join(" · "), place: p, sides, who: { name: p.name } });
    });
    trips.slice(0, 4).forEach((t) => {
      const e = t.ev; const sides: VSide[] = [];
      if (eat[0]) sides.push(placeSide(eat[0]));
      out.push({ key: "trip" + e.id, kind: "trip", badge: "T", title: decode(e.title), img: evImg(e) || null, sub: "Trip · " + badge(e), ev: e, sides, who: { name: ctx.schoolMap.get(e.school)?.short || "Trip", school: !e.userEvent && !e.tapin } });
    });
    shop.slice(0, 4).forEach((p) => out.push({ key: "shop" + p.id, kind: "place", badge: "S", title: p.name, img: null, site: p.website, sub: [p.type.replace(/_/g, " "), mi(p.distanceM)].filter(Boolean).join(" · "), place: p, sides: eat[0] ? [placeSide(eat[0])] : [], who: { name: p.name } }));
    return out;
  }, [eat, shop, trips, sessions, plans, loved, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="verse-feed" aria-label="Verse">
      {items.length === 0 && <p className="verse-empty">Finding places and plans near you…</p>}
      {items.map((it, i) => <VersePost key={it.key} it={it} first={i === 0} ctx={ctx} flash={flash} onOpenPlace={setDetail} onSettings={onLocation} cartOpen={() => openCart(null)} />)}
      {detail && <PlaceDetail p={detail} cart={cart} flash={flash} onClose={() => setDetail(null)} openCart={openCart} />}
    </section>
  );
}
function PlaceDetail({ p, cart, flash, onClose, openCart }: { p: Place; cart: CartApi; flash: (m: string) => void; onClose: () => void; openCart: (e: Ev | null) => void }) {
  const u = goUrl([p.lat, p.lon], p.name);
  const q = encodeURIComponent(p.name);
  const add = async () => { try { await cart.add({ label: (p.kind === "eat" ? "Order from " : "Shop at ") + p.name, qty: 1, source: "overpass", list: "tonight", storeName: p.name, storeKind: p.kind, storeLat: p.lat, storeLon: p.lon, storeSite: p.website ?? undefined } as Partial<CartItem> & { label: string }); flash("Added to your cart"); openCart(null); } catch (x) { flash((x as Error).message); } };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet verse-detail" role="dialog" aria-modal="true" aria-label={p.name} onClick={(e) => e.stopPropagation()}>
        <div className="verse-detail__img"><VerseImg src={null} site={p.website} label={p.name} cls="verse-card__img" /></div>
        <h2>{p.name}</h2>
        <p className="verse-sub">{[p.cuisine || p.type.replace(/_/g, " "), p.address, mi(p.distanceM)].filter(Boolean).join(" · ")}</p>
        <div className="verse-detail__acts">
          {p.kind === "eat" && <a href={reserveUrl(p.name)} target="_blank" rel="noopener noreferrer">Reserve</a>}
          <a href={u.google} target="_blank" rel="noopener noreferrer">Directions</a>
          <a href={"https://www.doordash.com/search/store/" + q + "/"} target="_blank" rel="noopener noreferrer">Order</a>
          {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer">Site</a>}
          <button onClick={() => void add()}>+ Cart</button>
        </div>
        <button className="verse-detail__done" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

function DineView({ ctx, user, token, cart, onSignIn, onLocation, openCart, flash }: { ctx: Ctx; user: User | null; token: string | null; cart: CartApi; onSignIn: () => void; onLocation: () => void; openCart: (e: Ev | null) => void; flash: (m: string) => void }) {
  const { feed, now } = ctx;
  const [myLL, setMyLL] = useState<LatLng | null>(null);
  const baseLL = myLL ?? centerOf(ctx.loc);
  const upcoming = useMemo(() => feed.events.filter((e) => endMs(e) > now && Date.parse(e.start) < now + 45 * 864e5 && !DULL.test(e.title) && !DULL.test(e.category || "")), [feed, now]);
  const plans = useMemo(() => upcoming.filter((e) => ctx.going.has(e.id) || ctx.saved.has(e.id)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 12), [upcoming, ctx.going, ctx.saved]);
  const shortlist = useMemo(() => byScore(upcoming.filter((e) => Date.parse(e.start) < now + 14 * 864e5)).slice(0, 60), [upcoming, now]);
  const ids = useMemo(() => [...new Set([...shortlist.map((e) => e.id), ...plans.map((e) => e.id), ...upcoming.filter((e) => e.tapin).map((e) => e.id)])], [shortlist, plans, upcoming]);
  const { map: act } = useActivity(ids, ctx.going);
  const festive = useMemo(() => new Set(festivePicks(feed.events, now).map((e) => e.id)), [feed, now]);
  const top10 = useMemo(() => new Map(byScore(upcoming.filter((e) => Date.parse(e.start) < now + 14 * 864e5)).slice(0, 10).map((e, i) => [e.id, i] as const)), [upcoming, now]);
  const loved = useMemo(() => rankLoved(shortlist, act, ctx, baseLL, festive, top10).slice(0, 14), [shortlist, act, ctx, baseLL, festive, top10]); // eslint-disable-line react-hooks/exhaustive-deps
  const [anchorId, setAnchorId] = useState<string>("me");
  const anchorEv = anchorId === "me" ? null : feed.events.find((e) => e.id === anchorId) ?? null;
  const [anchorLL, setAnchorLL] = useState<{ ll: LatLng; approx: boolean } | null>(null);
  useEffect(() => { if (!anchorEv) { setAnchorLL(baseLL ? { ll: baseLL, approx: false } : null); return; } let live = true; eventLL(anchorEv, ctx.schoolMap.get(anchorEv.school)).then((r) => { if (live) setAnchorLL(r); }); return () => { live = false; }; }, [anchorEv, baseLL?.[0], baseLL?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const eat = useNearby(anchorLL?.ll ?? null, "eat", true);
  const shop = useNearby(anchorLL?.ll ?? null, "shop", true);
  const locate = () => { if (!("geolocation" in navigator)) { flash("Location isn't available here"); return; } navigator.geolocation.getCurrentPosition((p) => { setMyLL([p.coords.latitude, p.coords.longitude]); setAnchorId("me"); flash("Using your location (not saved)"); }, () => flash("Couldn't get your location"), { timeout: 8000, maximumAge: 600000 }); };
  const userMetro = baseLL ? nearestMetro(baseLL).metro : null;
  const trips = useMemo(() => {
    if (!userMetro) return [] as Loved[];
    return rankLoved(upcoming.filter((e) => { const m = metroOf(e.school); return m && m.id !== userMetro.id && Date.parse(e.start) > now + 36e5 * 20 && !e.tapin; }).slice(0, 400), act, ctx, baseLL, festive, top10).slice(0, 8);
  }, [upcoming, userMetro, act, ctx, baseLL, festive, top10, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const sessions = useMemo(() => upcoming.filter((e) => e.tapin && Date.parse(e.start) < now + 14 * 864e5).sort((a, b) => (act[b.id]?.going ?? 0) - (act[a.id]?.going ?? 0) || Date.parse(a.start) - Date.parse(b.start)), [upcoming, act, now]);
  const [pay, setPay] = useState<null | "venmo" | "cash">(null);
  const rideEv = plans[0] ?? loved[0]?.ev ?? null;
  const [rideLL, setRideLL] = useState<LatLng | null>(null);
  useEffect(() => { if (rideEv) eventLL(rideEv, ctx.schoolMap.get(rideEv.school)).then((r) => setRideLL(r?.ll ?? null)); }, [rideEv?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const jump = (id: string) => { document.getElementById("dine-" + id)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const cartN = cart.items.reduce((n, i) => n + i.qty, 0);
  const planTile = (ev: Ev, why?: string) => {
    const src = evImg(ev); const school = ctx.schoolMap.get(ev.school); const u = goUrl(schoolLL(ev), venue(ev, school) || ev.title);
    return (
      <div className="five-card" key={ev.id}>
        <button className={"five-poster" + (src ? "" : " plain")} onClick={() => ctx.open(ev)} aria-label={decode(ev.title)}>
          {src ? <img src={src} alt="" loading="lazy" /> : <span className="five-type">{decode(ev.title)}</span>}
          <span className="five-pill">{decode(ev.title).slice(0, 36)}</span>
          {ctx.going.has(ev.id) && <i className="g-in">{I.check}</i>}
        </button>
        <p className="five-meta">{badge(ev)}{why ? " · " + why : ""}</p>
        <div className="five-quick">
          <a href={u.google} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_directions", { targetId: ev.id })}>Maps</a>
          <a href={u.uber} target="_blank" rel="noopener noreferrer" onClick={() => tel("dine_ride", { targetId: ev.id, value: "uber" })}>Ride</a>
          <button onClick={() => { setAnchorId(ev.id); jump("eat"); }}>Eat nearby</button>
          <button onClick={() => { tel("order_for_event", { targetId: ev.id }); openCart(ev); }}>Order</button>
        </div>
      </div>
    );
  };
  const tripCard = (t: Loved) => {
    const ev = t.ev; const dm = metroOf(ev.school)!; const src = evImg(ev); const d = new Date(ev.start); const out = ymd(d), back = ymd(new Date(d.getTime() + 864e5));
    const from = metroCity[userMetro!.id] || userMetro!.short, to = metroCity[dm.id] || dm.short;
    const flights = "https://www.google.com/travel/flights?q=" + encodeURIComponent("Flights from " + from + " to " + to + " on " + out + " through " + back);
    const train = "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(from) + "&destination=" + encodeURIComponent(to) + "&travelmode=transit";
    const amtrak = "https://www.google.com/search?q=" + encodeURIComponent("Amtrak " + from + " to " + to + " " + out);
    const booking = "https://www.booking.com/searchresults.html?ss=" + encodeURIComponent(to) + "&checkin=" + out + "&checkout=" + back + "&group_adults=2";
    const airbnb = "https://www.airbnb.com/s/" + encodeURIComponent(to.replace(/, /g, "--")) + "/homes?checkin=" + out + "&checkout=" + back + "&adults=2";
    const t1 = (k: string) => tel("dine_trip", { targetId: ev.id, value: k });
    return (
      <div className="five-card wide" key={ev.id}>
        <button className={"five-poster" + (src ? "" : " plain")} onClick={() => ctx.open(ev)}>{src ? <img src={src} alt="" loading="lazy" /> : <span className="five-type">{decode(ev.title)}</span>}<span className="five-pill">{dm.short} · {fmtDay(d)}</span></button>
        <p className="five-meta">{decode(ev.title).slice(0, 48)}{t.why ? " · " + t.why : ""}</p>
        <div className="five-quick">
          <a href={flights} target="_blank" rel="noopener noreferrer" onClick={() => t1("flights")}>Flights</a>
          <a href={train} target="_blank" rel="noopener noreferrer" onClick={() => t1("transit")}>Train / bus</a>
          <a href={amtrak} target="_blank" rel="noopener noreferrer" onClick={() => t1("amtrak")}>Amtrak</a>
          <a href={booking} target="_blank" rel="noopener noreferrer" onClick={() => t1("booking")}>Booking.com</a>
          <a href={airbnb} target="_blank" rel="noopener noreferrer" onClick={() => t1("airbnb")}>Airbnb</a>
        </div>
      </div>
    );
  };
  useEffect(() => { setPageItems("dine", [...sessions.slice(0, 4).map((e) => ({ imageUrl: evImg(e, "h") || null, label: decode(e.title), sub: badge(e) })), ...(eat.data?.items ?? []).slice(0, 4).map((p) => ({ imageUrl: null, label: p.name, sub: [p.cuisine || p.type.replace(/_/g, " "), mi(p.distanceM)].filter(Boolean).join(" · ") }))]); }, [sessions, eat.data]);
  const items = [{ id: "plans", label: "Plans", icon: Ico.ticket }, { id: "eat", label: "Eat", icon: Ico.fork2 }, { id: "trips", label: "Trips", icon: Ico.plane }, { id: "pay", label: "Pay", icon: Ico.split }];
  const anchorLabel = anchorEv ? "near " + decode(anchorEv.title).slice(0, 30) + (anchorLL?.approx ? " (campus area)" : "") : "near you";
  return (
    <section className="five-dine ii1-line-surface">
      <WineFeed onMenu={onLocation} onPlus={() => openCart(null)} locationLabel={myLL ? "Using GPS" : ctx.locShort || "Set location"} onLocation={() => (baseLL ? locate() : onLocation())} />
      {(plans.length > 0 || !user) && <section id="dine-plans" className="five-sec">
        <h2 className="five-h">Your plans<small>Tickets and going</small></h2>
        {!user && <div className="five-empty slim"><p>Sign in to keep plans, a cart and Tap Ins.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div>}
        {plans.length > 0 && <div className="five-hrow">{plans.map((e) => planTile(e))}</div>}
      </section>}
      {loved.length > 0 && <section id="dine-loved" className="five-sec"><h2 className="five-h">People are into<small>Going, Lines, Top 10, who you follow</small></h2>
        <div className="five-hrow">{loved.slice(0, 10).map((l) => planTile(l.ev, l.why))}</div></section>}
      {sessions.length > 0 && <section className="five-sec"><h2 className="five-h">Music &amp; games<small>Ranked by real joins</small></h2><div className="five-hrow">{sessions.slice(0, 10).map((e) => planTile(e, (act[e.id]?.going ?? 0) + " in"))}</div></section>}
      <section id="dine-eat" className="five-sec">
        <h2 className="five-h">Eat {anchorLabel}<small>Real places from OpenStreetMap</small></h2>
        <div className="pills tight">{[{ id: "me", label: "Near me" }, ...plans.slice(0, 6).map((e) => ({ id: e.id, label: decode(e.title).slice(0, 22) }))].map((c) => <button key={c.id} className={"pill" + (anchorId === c.id ? " on" : "")} onClick={() => setAnchorId(c.id)}>{c.label}</button>)}</div>
        {!anchorLL && <button className="loc-cta" onClick={onLocation}>{I.locate}<span><b>Where are you?</b><small>Set a location to see real restaurants, cafes and bars</small></span><i>›</i></button>}
        {eat.loading && <p className="empty">Loading places…</p>}
        {eat.error && <p className="empty">{eat.error}</p>}
        {eat.data && eat.data.items.length === 0 && <p className="empty">OpenStreetMap lists no named restaurants, cafes or bars within a mile here.</p>}
        <div className="five-hrow">{(eat.data?.items ?? []).slice(0, 14).map((p) => <PlaceTile key={p.id} p={p} cart={cart} flash={flash} onCart={() => {}} />)}</div>
        {eat.data && <p className="fine pad">{eat.data.source}{eat.data.cached ? " · cached" : ""}</p>}
      </section>
      <section id="dine-shop" className="five-sec">
        <h2 className="five-h">Grab for the night<small>Wine, snacks, party supplies {anchorLabel}</small></h2>
        {shop.loading && <p className="empty">Loading stores…</p>}
        {shop.error && <p className="empty">{shop.error}</p>}
        <div className="five-hrow">{(shop.data?.items ?? []).slice(0, 12).map((p) => <PlaceTile key={p.id} p={p} cart={cart} flash={flash} onCart={() => openCart(anchorEv)} />)}</div>
      </section>
      <section id="dine-trips" className="five-sec">
        <h2 className="five-h">Trips<small>{userMetro ? "From " + userMetro.short + " to events in other cities" : "Set your location for trips from your city"}</small></h2>
        {!userMetro && <button className="loc-cta" onClick={onLocation}>{I.locate}<span><b>Set your location</b><small>We pre-fill flights, trains and stays from your nearest city</small></span><i>›</i></button>}
        {userMetro && trips.length === 0 && <p className="empty">No upcoming events in other cities right now.</p>}
        <div className="five-hrow">{trips.map(tripCard)}</div>
      </section>
      <section id="dine-pay" className="five-sec">
        <h2 className="five-h">Rides, pay &amp; split<small>{rideEv ? decode(rideEv.title).slice(0, 40) : ""}</small></h2>
        {rideEv ? <div className="five-ride">
          <div className="five-quick big"><a href={goUrl(rideLL, venue(rideEv, ctx.schoolMap.get(rideEv.school)) || rideEv.title).uber} target="_blank" rel="noopener noreferrer" onClick={() => tel("get_there_uber", { targetId: rideEv.id })}>Uber</a><a href={goUrl(rideLL, venue(rideEv, ctx.schoolMap.get(rideEv.school)) || rideEv.title).lyft} target="_blank" rel="noopener noreferrer" onClick={() => tel("get_there_lyft", { targetId: rideEv.id })}>Lyft</a>
            <button className={pay === "venmo" ? "on" : ""} onClick={() => setPay(pay === "venmo" ? null : "venmo")}>Venmo</button><button className={pay === "cash" ? "on" : ""} onClick={() => setPay(pay === "cash" ? null : "cash")}>Cash App</button></div>
          {pay && <PayDrawer app={pay} ev={rideEv} price={rideEv.price ? priceOf(rideEv.price) : priceOf(rideEv.title, rideEv.snippet, rideEv.category)} onApp={setPay} flash={flash} />}
          <p className="fine">Split the bill with Venmo or Cash App: pick who and how much, five opens the app with the note filled in. No payments happen in five.</p>
        </div> : <p className="empty">Tap in to an event to get rides and split costs.</p>}
      </section>
    </section>
  );
}

