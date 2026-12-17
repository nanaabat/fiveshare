"use client";
/**
 * Chains: the chains tab for everyone (the old Line chains view stays reachable with ?chainproto=0).
 * List (pinned circles, Primary / General / Requests, open chains to ask into), an iMessage-style direct chat,
 * a group layout for crews and group chains (names + small avatars on received bubbles), and show mode for private
 * chains (cast, season, one episode per calendar day in America/New_York, Previously on…, reactions) with a one-tap
 * toggle to plain chat. Sent bubbles stay black; the UI is black, white and grey only.
 *
 * Real data when signed in: /api/chains, /api/chains/discover, /api/chains/:id (+ messages, episodes, recap, react),
 * /api/event-chains/:id/request, /api/event-chains/:id/keep, /api/chains/media (photo/video uploads to KV).
 * Sample data only on localhost (&chainsample=1, chainview, chainempty) for screenshots; production shows real data and real empty states.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { lineFallbackAv } from "./avatar";

export function chainProtoOn(): boolean {
  try { return !/[?&]chainproto=0/.test(location.search); } catch { return true; }
}
/** Sample data is for local screenshots only, never in production. */
function sampleOk(): boolean {
  try { return /^(localhost|127\.0\.0\.1)$/.test(location.hostname); } catch { return false; }
}
/** The parts of the Line env this needs (kept structural so nana-line can pass its env without an import cycle). */
export type ChainsEnv = { api: <T>(path: string, init?: RequestInit & { token?: string | null }) => Promise<T>; shrink?: (f: File) => Promise<string>; token: string | null; me: { id: string; username: string | null; name: string; avatarUrl: string | null } | null };

type Person = { id: string; name: string; handle: string; av: string | null };
type Kind = "direct" | "private" | "crew" | "group" | "community" | "line";
type Folder = "primary" | "general" | "requests";
type Row = {
  id: string; kind: Kind; name: string; handle?: string; people: Person[]; count?: number; limit?: number | null;
  last: string; lastBy?: string; at: number; unread: number; fresh?: boolean; typing?: boolean; poster?: string; episode?: string; pinned?: boolean; folder?: Folder;
  event?: string; closesAt?: number; readOnly?: boolean; real?: boolean; season?: number; pair?: boolean;
};
type Msg = { id: string; from: string; body?: string; img?: string; video?: boolean; at: number; reactions?: Record<string, number>; mine?: Record<string, boolean>; ep?: string | null };
/** A real video file (uploaded or local blob); sample "videos" are posters with a play badge. */
const isVid = (m: { img?: string; video?: boolean }) => Boolean(m.video && m.img && !/\.(jpe?g|png|webp|gif)(\?|$)/i.test(m.img) && !m.img.startsWith("data:image"));
type Open = { id: string; name: string; by: string; img: string; count: number; limit: number | null; privacy: string; when: string; asked?: boolean; member?: boolean };
type Recap = { title: string; text: string; photos: string[] } | null;

const M = 60000, H = 60 * M, D = 24 * H;
const NOW = Date.now();
const REACTIONS = ["❤️", "😂", "🔥", "😍", "🪩", "😭", "👀"];


/* monochrome outline reaction icons (no colored emoji in the UI) */
const RX_ICON: Record<string, React.ReactNode> = {
  "❤️": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20s-7-4.4-7-9.3A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.7C19 15.6 12 20 12 20z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>,
  "😂": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8 14c1 1.8 2.3 2.6 4 2.6s3-.8 4-2.6M8.5 9.5h1.5M14 9.5h1.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  "🔥": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 3.5c.6 3 3.8 4.2 3.8 8.2A3.8 3.8 0 0 1 12 15.5a3.8 3.8 0 0 1-3.8-3.8c0-1.6.7-2.6 1.5-3.6.3 1 .9 1.6 1.6 1.8C11 7.6 11.3 5.4 12 3.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M6.5 14.5A6 6 0 0 0 12 20.5a6 6 0 0 0 5.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  "😍": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8 14.5c1 1.3 2.3 2 4 2s3-.7 4-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><path d="M9.3 8.6c-.8-.6-1.8.2-1.3 1l1 1.2 1-1.2c.5-.8-.5-1.6-1.3-1zM15.3 8.6c-.8-.6-1.8.2-1.3 1l1 1.2 1-1.2c.5-.8-.5-1.6-1.3-1z" fill="currentColor" /></svg>,
  "🪩": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" /><path d="M5 11h14M12 4v14M8 5.6c2 3.4 2 7.4 0 10.8M16 5.6c-2 3.4-2 7.4 0 10.8M12 18v3" stroke="currentColor" strokeWidth="1.3" /></svg>,
  "😭": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" /><path d="M8.5 16c1-1 2.2-1.5 3.5-1.5s2.5.5 3.5 1.5M8 9.5h2M14 9.5h2M9 11.5v3M15 11.5v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  "👀": <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" /></svg>,
};
const rxIcon = (e: string) => RX_ICON[e] || RX_ICON["❤️"];
const icoShow = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3" y="5" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" /><path d="M8 20h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const icoChat = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;

/* ------------------------------------------------------------ people registry (sample + real) */
const reg = new Map<string, Person>();
let ME = "me";
const addP = (p: Person) => { reg.set(p.id, p); return p; };
const me = addP({ id: "me", name: "nana aba", handle: "nanaaba", av: "/line/avatars/proto-nanaaba.jpg" });
const aba = addP({ id: "aba", name: "nana aba", handle: "aba", av: null });
const amara = addP({ id: "amara", name: "amara", handle: "amara", av: "/line/avatars/thedettyrave.jpg" });
const theo = addP({ id: "theo", name: "theo", handle: "theo", av: "/line/avatars/kithtreats.jpg" });
const lina = addP({ id: "lina", name: "lina", handle: "lina", av: "/line/avatars/pianopeopleofficial.jpg" });
const kofi = addP({ id: "kofi", name: "kofi", handle: "kofi", av: "/line/avatars/madeinjozi.sa.jpg" });
const zoe = addP({ id: "zoe", name: "zoe", handle: "zoe", av: "/line/avatars/dettydecfest.jpg" });
const byId = (id: string) => (id === ME ? reg.get(ME) || me : reg.get(id)) || { id, name: "someone", handle: "", av: null };
const isMine = (m: Msg) => m.from === ME;

/* ------------------------------------------------------------ sample data */
const sampleRows: Row[] = [
  { id: "detty", kind: "private", name: "detty december diaries", people: [me, amara, theo, lina], count: 4, limit: 8, last: "ep 6 · the afterparty", lastBy: "amara", at: NOW - 4 * M, unread: 3, fresh: true, poster: "/line/seed/seed-ev-detty-dec-boston.jpg", episode: "ep 6", pinned: true, folder: "primary" },
  { id: "jazz", kind: "crew", event: "jazzwrld · sat dec 20", closesAt: NOW + 4 * D, name: "jazzwrld crew", people: [theo, lina, kofi], count: 3, limit: 8, last: "doors at 8, meet by the side entrance", lastBy: "theo", at: NOW - 18 * M, unread: 1, poster: "/line/seed/featured-afrofuture.jpg", folder: "primary" },
  { id: "aba", kind: "direct", name: "nana aba", handle: "aba", people: [aba], last: "Hi", at: NOW - 1 * M, unread: 0, folder: "primary" },
  { id: "fits", kind: "private", name: "fits of the week", people: [me, zoe, kofi], count: 3, limit: 4, last: "ep 3 · the coat debate", lastBy: "zoe", at: NOW - 5 * H, unread: 0, poster: "/line/seed/seed-kith-kithmas-mms.jpg", episode: "ep 3", typing: true, folder: "primary" },
  { id: "nye", kind: "crew", event: "nye at fabric · ended", closesAt: NOW + 15 * H, name: "nye at fabric", people: [amara, zoe, theo, kofi, lina], count: 6, limit: 12, last: "same people again?", lastBy: "lina", at: NOW - 9 * H, unread: 0, poster: "/line/seed/seed-ev-fabric-nye.jpg", folder: "primary" },
  { id: "kofi", kind: "direct", name: "kofi", handle: "kofi", people: [kofi], last: "you: sent the pics", at: NOW - 26 * H, unread: 0, folder: "primary" },
  { id: "seal1", kind: "line", name: "the set from last time", people: [theo], last: "3 seals · wait for the drop", at: NOW - 2 * D, unread: 0, folder: "general" },
  { id: "req1", kind: "direct", name: "zoe", handle: "zoe", people: [zoe], last: "wants to start a chain", at: NOW - 3 * H, unread: 1, folder: "requests" },
];

const openChains: Open[] = [
  { id: "o1", name: "front row for dune", by: "lina", img: "/line/seed/seed-mv-dune-part-three.jpg", count: 5, limit: 8, privacy: "public", when: "sat · amc boston" },
  { id: "o2", name: "knicks on christmas", by: "kofi", img: "/line/seed/seed-knicks-spurs-xmas.jpg", count: 9, limit: 12, privacy: "public", when: "dec 25 · msg" },
  { id: "o3", name: "rhode holiday pop-up", by: "amara", img: "/line/seed/featured-rhode.jpg", count: 3, limit: 4, privacy: "followers", when: "sun · soho" },
  { id: "o4", name: "nye rooftop", by: "zoe", img: "/line/seed/seed-ev-nyela-la.jpg", count: 24, limit: 24, privacy: "public", when: "dec 31 · la" },
];

const convo: Msg[] = [
  { id: "c1", from: "aba", body: "Hi", at: NOW - 3 * D - 2 * H },
  { id: "c2", from: "me", body: "hey!! you going to jazzwrld on the 20th?", at: NOW - 3 * D - 2 * H + 2 * M },
  { id: "c3", from: "aba", body: "yes been waiting all year", at: NOW - 3 * D - 2 * H + 3 * M },
  { id: "c4", from: "aba", body: "should we start a crew?", at: NOW - 3 * D - 2 * H + 3 * M + 20000 },
  { id: "c4p", from: "aba", img: "/line/seed/featured-kaicollective.jpg", at: NOW - 3 * D - 2 * H + 4 * M },
  { id: "c4q", from: "me", img: "/line/seed/seed-landbar-tanaka-open.jpg", at: NOW - D - 5 * H },
  { id: "c5", from: "me", body: "yes. 8 people max, I'll ask theo and lina", at: NOW - D - 5 * H },
  { id: "c6", from: "me", img: "/line/seed/featured-afrofuture.jpg", at: NOW - D - 5 * H + M },
  { id: "c7", from: "aba", body: "ok this flyer is everything", at: NOW - D - 5 * H + 4 * M, reactions: { "🔥": 1 } },
  { id: "c8", from: "aba", body: "Hi", at: NOW - 1 * M },
];

const crewConvo: Msg[] = [
  { id: "k1", from: "theo", body: "ok who's actually going on the 20th", at: NOW - D - 3 * H },
  { id: "k2", from: "lina", body: "me!!", at: NOW - D - 3 * H + M },
  { id: "k3", from: "lina", body: "first time going solo so glad this exists", at: NOW - D - 3 * H + 2 * M },
  { id: "k4", from: "me", body: "same, I'm in", at: NOW - D - 3 * H + 5 * M },
  { id: "k5", from: "kofi", img: "/line/seed/featured-afrofuture.jpg", at: NOW - 2 * H, reactions: { "🔥": 3 } },
  { id: "k6", from: "kofi", body: "lineup just dropped", at: NOW - 2 * H + 20000 },
  { id: "k7", from: "theo", body: "pregame at mine? 10 min walk", at: NOW - 40 * M },
  { id: "k8", from: "lina", body: "say less", at: NOW - 38 * M, reactions: { "😂": 1 } },
  { id: "k9", from: "theo", body: "doors at 8, meet by the side entrance", at: NOW - 18 * M },
];
const sampleLines: Msg[] = [
  { id: "s1", from: "theo", body: "the set from last time", at: NOW - 3 * D },
  { id: "s2", from: "lina", body: "wait for the drop", at: NOW - 2 * D - 2 * H },
  { id: "s3", from: "me", body: "sealed this one", at: NOW - 2 * D },
];
const cast: Person[] = [me, amara, theo, lina];
const sampleShow: Msg[] = [
    { id: "e4a", from: "amara", img: "/line/seed/featured-kaicollective.jpg", at: NOW - 5 * D - 6 * H, reactions: { "🔥": 3, "😍": 2 } },
    { id: "e4b", from: "theo", body: "who let amara pick the playlist", at: NOW - 5 * D - 6 * H + 4 * M },
    { id: "e4c", from: "me", body: "it's giving opening credits", at: NOW - 5 * D - 6 * H + 6 * M, reactions: { "😂": 2 } },
    { id: "e5a", from: "lina", video: true, img: "/line/seed/seed-landbar-tanaka-open.jpg", at: NOW - 4 * D - 3 * H, reactions: { "😂": 4 } },
    { id: "e5b", from: "theo", body: "we took the wrong train twice", at: NOW - 4 * D - 3 * H + 9 * M },
    { id: "e5c", from: "amara", body: "worth it", at: NOW - 4 * D - 2 * H },
    { id: "e6a", from: "amara", img: "/line/seed/seed-ev-detty-dec-boston.jpg", at: NOW - D - 6 * H, reactions: { "🔥": 5, "🪩": 3 } },
    { id: "e6b", from: "lina", body: "ep 6 is already better than ep 5", at: NOW - D - 5 * H, },
    { id: "e6c", from: "theo", img: "/line/seed/featured-thedettyrave.jpg", at: NOW - D - 1 * H, reactions: { "😍": 2 } },
    { id: "e6d", from: "amara", body: "the afterparty", at: NOW - D + 2 * H, },
];
const sampleMarkers = (): Marker[] => [{ at: NOW - 5 * D - 7 * H, title: "the pregame" }, { at: NOW - 4 * D - 4 * H, title: "lost in boston" }, { at: NOW - D - 6 * H - M, title: "detty december boston" }];
const sampleRecap: Recap = { title: "previously on…", text: "since you left thu: ep 2 · lost in boston. theo took the wrong train twice, lina filmed all of it. 3 new drops, 4 new lines.", photos: ["/line/seed/featured-kaicollective.jpg", "/line/seed/seed-landbar-tanaka-open.jpg", "/line/seed/seed-ev-detty-dec-boston.jpg"] };

type Episode = { n: number; title: string; day: string; dateLabel: string; items: Msg[]; cover?: string; id?: string | null; startAt?: string };
type StoryDrop = { id: string; img: string; video?: boolean; body?: string; at: number };
type Story = { p: Person; drops: StoryDrop[]; unseen: number };

/* ------------------------------------------------------------ episodes = life events (show mode only) */
const nyDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const GAP = 6 * H;
const nyPart = (t: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...o }).format(new Date(t)).toLowerCase().replace(",", "");
const nyWeekday = (t: number) => nyPart(t, { weekday: "short" });
const nyHour = (t: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(t)));
function rangeLabel(a: number, b: number) {
  const f = (t: number) => nyWeekday(t) + " " + nyPart(t, { month: "short", day: "numeric" });
  return nyDay(a) === nyDay(b) ? f(a) : f(a) + " – " + f(b);
}
function defaultTitle(a: number, b: number) {
  if (nyDay(a) !== nyDay(b)) return nyWeekday(a) + " – " + nyWeekday(b);
  const h = nyHour(a); return nyWeekday(a) + " " + (h >= 17 || h < 4 ? "night" : h < 12 ? "morning" : "afternoon");
}
type Marker = { id?: string | null; at: number; title: string | null };
/** Same rules as the Worker's buildEventEpisodes: split on a 6h+ quiet gap or at a "new episode" marker; an episode can span days. */
function eventEpisodes(msgs: Msg[], markers: Marker[], first = 1): Episode[] {
  const sorted = [...msgs].sort((x, y) => x.at - y.at);
  const marks = [...markers].sort((x, y) => x.at - y.at);
  const eps: Episode[] = []; let mi = 0; let prev: Msg | undefined;
  const open = (mk?: Marker) => { const ep: Episode & { at?: number; marked?: boolean } = { n: first + eps.length, title: mk?.title || "", day: "", dateLabel: "", items: [], id: mk?.id, at: mk?.at, marked: Boolean(mk) }; eps.push(ep); return ep; };
  for (const m of sorted) {
    let ep: Episode | undefined = eps[eps.length - 1];
    while (mi < marks.length && marks[mi].at <= m.at) { const mk = marks[mi++]; if (!ep || !ep.items.length || mk.at > ep.items[0].at) ep = open(mk); else if (!ep.title && mk.title) ep.title = mk.title; }
    if (!ep) ep = open();
    else if (prev && m.at - prev.at >= GAP && !((ep as Episode & { marked?: boolean; at?: number }).marked && ((ep as Episode & { at?: number }).at ?? 0) > prev.at)) ep = open(); // a marker after the previous line already began this episode
    ep.items.push(m); if (m.img && !ep.cover) ep.cover = m.img;
    prev = m;
  }
  for (const ep of eps) { if (!ep.items.length) continue; const a = ep.items[0].at, b = ep.items[ep.items.length - 1].at; ep.day = nyDay(a); ep.dateLabel = rangeLabel(a, b); if (!ep.title) ep.title = defaultTitle(a, b); }
  return eps.filter((e) => e.items.length);
}

/* ------------------------------------------------------------ bits */
const Av = ({ p, cls = "" }: { p: Person; cls?: string }) => <span className={"cp-av " + cls}><img src={p.av || lineFallbackAv()} alt="" /></span>;
function Stack({ people, max = 3 }: { people: Person[]; max?: number }) {
  const show = people.slice(0, max);
  return <span className={"cp-stack cp-stack--" + show.length}>{show.map((p, i) => <Av key={p.id + i} p={p} cls="cp-stack__av" />)}</span>;
}
const clock = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase();
function stamp(t: number) {
  const d = new Date(t), n = new Date(NOW);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / D);
  const label = diff === 0 ? "today" : diff === 1 ? "yesterday" : diff < 7 ? d.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase() : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).toLowerCase();
  return label + " · " + clock(t);
}
function ago(t: number) {
  const d = NOW - t; if (d < M) return "now"; if (d < H) return Math.floor(d / M) + "m"; if (d < D) return Math.floor(d / H) + "h";
  if (d < 7 * D) return Math.floor(d / D) + "d"; return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toLowerCase();
}
const back = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const plus = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>;
const search = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" /><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
const dropUp = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 19V6m0 0-5.5 5.5M12 6l5.5 5.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const play = <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden><path d="M8 5.5v13l11-6.5z" fill="#fff" /></svg>;
const link = <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9.5 14.5l5-5M8 17a3.5 3.5 0 1 1 0-7h2.2M16 7a3.5 3.5 0 1 1 0 7h-2.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;

/* ------------------------------------------------------------ data: real API with a sample fallback */
type ApiChain = { id: string; group?: boolean; folder: "primary" | "requests"; peerUserId?: string; peerHandle: string; peerDisplayName: string; peerAvatarUrl: string | null; lastBody: string; lastAt: string; lastSenderId: string | null; unread: boolean; readOnly?: boolean; chainKind?: string; count?: number; limit?: number | null; showMode?: boolean; posterUrl?: string | null; season?: number; faces?: { id: string; name: string; username?: string | null; avatarUrl: string | null }[] };
type ApiCard = { id: string; kind: string; name: string; privacy: string; limit: number | null; count: number; posterUrl: string | null; eventId: string | null; by: { name: string; username: string | null }; isMember: boolean; myRequest: string };
type ApiMsg = { id: string; userId: string; body: string; createdAt: string; mediaUrl?: string | null; mediaKind?: string | null; episodeId?: string | null; name?: string; username?: string | null };
const fromApi = (m: ApiMsg): Msg => ({ id: m.id, from: m.userId, body: m.body || undefined, img: m.mediaUrl || undefined, video: m.mediaKind === "video", at: Date.parse(m.createdAt), ep: m.episodeId || null });
function chainRow(c: ApiChain): Row {
  const faces = (c.faces || []).map((f) => addP({ id: (reg.get(f.id)?.id) || f.id, name: f.name, handle: f.username || "", av: f.avatarUrl }));
  const peer = addP({ id: c.peerUserId || c.id, name: c.peerDisplayName || c.peerHandle, handle: c.peerHandle, av: c.peerAvatarUrl });
  const kind: Kind = !c.group ? "direct" : c.showMode ? "private" : c.chainKind === "crew" ? "crew" : c.chainKind === "community" ? "community" : "group";
  const by = c.lastSenderId ? reg.get(c.lastSenderId) : undefined;
  return { id: c.id, real: true, kind: !c.group ? "private" : kind, pair: !c.group, name: c.group ? c.peerDisplayName : c.peerDisplayName || c.peerHandle, handle: c.group ? undefined : c.peerHandle, people: faces.length ? faces : [peer],
    count: c.count, limit: c.limit, last: (c.lastSenderId === ME ? "you: " : "") + (c.lastBody || (c.lastSenderId ? "new drop" : "")), lastBy: c.group && by && c.lastSenderId !== ME ? by.name : undefined,
    at: Date.parse(c.lastAt) || 0, unread: c.unread ? 1 : 0, poster: c.posterUrl || undefined, folder: c.folder, readOnly: c.readOnly, season: c.season };
}
const cardOpen = (c: ApiCard): Open => ({ id: c.id, name: c.name, by: c.by.name || c.by.username || "", img: c.posterUrl || "/line/seed/featured-afrofuture.jpg", count: c.count, limit: c.limit, privacy: c.privacy, when: c.kind === "community" ? "community" : c.eventId ? "event crew" : "chain", asked: c.myRequest === "requested", member: c.isMember });

type Data = { sample: boolean; env?: ChainsEnv };
const api = <T,>(d: Data, path: string, init?: RequestInit) => d.env!.api<T>(path, { ...(init || {}), token: d.env!.token });
/** data:image/...;base64 -> Blob (photos are shrunk on the phone first, then uploaded like videos). */
function dataUrlBlob(u: string): Blob {
  const [head, b64] = u.split(","); const type = (/^data:([^;]+)/.exec(head) || [])[1] || "image/jpeg";
  const bin = atob(b64 || ""); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type });
}
/** Upload a photo or video file to the Worker (KV). Returns its https URL. Videos up to 25 MB. */
async function uploadMedia(d: Data, f: Blob): Promise<string> {
  const type = (f.type || "").toLowerCase() || "video/mp4";
  if (type.startsWith("video/") && f.size > 25 * 1024 * 1024 - 65536) throw new Error("videos can be up to 25 MB. try a shorter clip");
  const x = await api<{ url: string }>(d, "/api/chains/media?type=" + encodeURIComponent(type === "video/x-m4v" ? "video/mp4" : type), { method: "POST", body: f });
  return x.url;
}

/* ------------------------------------------------------------ list */
function ChainsList({ data, rows, open, empty, onOpen, onAsk, onNew, tab0 = "primary" }: { data: Data; rows: Row[]; open: Open[]; empty: boolean; onOpen: (r: Row) => void; onAsk: (id: string) => void; onNew: () => void; tab0?: Folder }) {
  const [tab, setTab] = useState<Folder>(tab0);
  useEffect(() => { setTab(tab0); }, [tab0]);
  const [q, setQ] = useState("");
  const all = empty ? [] : rows;
  const list = all.filter((r) => (r.folder || "primary") === tab && (!q || (r.name + " " + (r.last || "")).toLowerCase().includes(q.toLowerCase())));
  const pinned = all.filter((r) => r.folder !== "requests" && (r.pinned || r.fresh || r.unread > 0 || r.typing)).slice(0, 6);
  const reqN = all.filter((r) => r.folder === "requests").length;
  return (
    <div className="cp cp-list">
      <header className="cp-list__head">
        <h1 className="cp-list__title">chains</h1>
        <button type="button" className="cp-new" aria-label="New chain" onClick={onNew}>{plus}<span>new chain</span></button>
      </header>
      <label className="cp-search">{search}<input type="search" placeholder="search chains" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search chains" /></label>
      {pinned.length > 0 && (
        <div className="cp-pins" aria-label="Active chains">
          <button type="button" className="cp-pin cp-pin--start" aria-label="Start a chain" onClick={onNew}><span className="cp-pin__ring cp-pin__ring--dash">{plus}</span><span className="cp-pin__name">start</span></button>
          {pinned.map((r) => (
            <button key={r.id} type="button" className="cp-pin" onClick={() => onOpen(r)}>
              <span className={"cp-pin__ring" + (r.unread || r.fresh ? " is-live" : "")}>
                {r.kind === "private" && r.poster ? <img className="cp-pin__poster" src={r.poster} alt="" /> : r.people.length > 1 ? <Stack people={r.people} /> : <Av p={r.people[0]} cls="cp-pin__av" />}
                {r.kind === "private" && r.episode && <span className="cp-pin__ep">{r.episode}</span>}
                {r.typing && <span className="cp-pin__typing" aria-label="typing"><i /><i /><i /></span>}
              </span>
              <span className="cp-pin__name">{r.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="cp-tabs" role="tablist" aria-label="Chain folders">
        {([["primary", "Primary"], ["general", "General"], ["requests", "Requests"]] as const).map(([id, l]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={"cp-tab" + (tab === id ? " is-on" : "")} onClick={() => setTab(id)}>{l}{id === "requests" && reqN ? <span className="cp-tab__n">{reqN}</span> : null}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="cp-empty">
          <div className="cp-empty__bubbles" aria-hidden>
            <span className="cp-empty__b cp-empty__b--them">who's going saturday?</span>
            <span className="cp-empty__b cp-empty__b--me">start a chain</span>
            <span className="cp-empty__b cp-empty__b--them">only if I get to approve</span>
          </div>
          <h2>{tab === "requests" ? "no requests" : tab === "general" ? "nothing here yet" : "no chains yet"}</h2>
          <p>{tab === "requests" ? "when someone wants to start a chain with you, it waits here." : "start one, pick who can ask, set the limit. your people tap in."}</p>
          {tab !== "requests" && <button type="button" className="cp-cta" onClick={onNew}>{plus} start a chain</button>}
        </div>
      ) : (
        <ul className={"cp-rows" + (list.length >= 5 ? " is-long" : "")}>
          {list.map((r) => (
            <li key={r.id}>
              <button type="button" className={"cp-row" + (r.unread ? " is-unread" : "")} onClick={() => onOpen(r)}>
                <span className="cp-row__lead">
                  {r.unread ? <span className="cp-dot" aria-label={r.unread + " unread"} /> : null}
                  {r.kind === "private" && r.poster ? <span className="cp-poster"><img src={r.poster} alt="" />{r.episode && <span className="cp-poster__ep">{r.episode}</span>}</span>
                    : r.people.length > 1 || r.kind === "crew" ? <Stack people={r.people} /> : <Av p={r.people[0]} cls="cp-row__av" />}
                </span>
                <span className="cp-row__body">
                  <span className="cp-row__top">
                    <span className="cp-row__name">{r.name}{r.kind === "private" && <span className="cp-kind cp-kind--show">show</span>}{r.kind === "crew" && <span className="cp-kind">crew</span>}{r.kind === "community" && <span className="cp-kind">pine</span>}{r.kind === "line" && <span className="cp-kind">lines</span>}</span>
                    <time className="cp-row__time">{ago(r.at)}</time>
                  </span>
                  <span className="cp-row__bottom">
                    <span className="cp-row__preview">{r.typing ? <span className="cp-typing"><i /><i /><i /></span> : <>{r.lastBy && r.people.length > 1 ? <b>{r.lastBy}: </b> : null}{r.last}</>}</span>
                    {r.count && r.limit ? <span className="cp-count">{r.count}/{r.limit}</span> : null}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open.length > 0 && (
        <section className="cp-open" aria-label="Open chains to join">
          <div className="cp-open__head"><h2>open chains</h2><span>ask to join · the creator approves</span></div>
          <div className="cp-open__rail">
            {open.map((c) => { const full = c.limit != null && c.count >= c.limit; return (
              <article key={c.id} className="cp-card">
                <div className="cp-card__img"><img src={c.img} alt="" /><span className="cp-card__count">{c.limit ? c.count + "/" + c.limit : c.count + " in"}</span></div>
                <div className="cp-card__body">
                  <strong>{c.name}</strong>
                  <small>{c.by} started · {c.when}</small>
                  <span className="cp-card__faces">{data.sample ? <Stack people={[amara, theo, lina]} /> : null}<span>{c.privacy}</span></span>
                  <button type="button" className={"cp-card__ask" + (c.asked || c.member ? " is-sent" : "")} disabled={(full && !c.asked) || c.member} onClick={() => onAsk(c.id)}>{c.member ? "you're in" : c.asked ? "requested" : full ? "full" : "ask to join"}</button>
                </div>
              </article>); })}
          </div>
        </section>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ composer + conversation bits */
/* ------------------------------------------------------------ composer + conversation bits */
type Attach = { url: string; kind: "image" | "video"; busy?: boolean } | null;
function Composer({ onSend, disabled, shrink, upload }: { onSend: (t: string, media?: Attach) => void; disabled?: boolean; shrink?: (f: File) => Promise<string>; upload?: (f: File) => Promise<string> }) {
  const [t, setT] = useState("");
  const [att, setAtt] = useState<Attach>(null);
  const [note, setNote] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 120) + "px"; }, [t]);
  const pick = async (f?: File) => {
    if (!f) return;
    setNote("");
    if (f.type.startsWith("video/")) {
      if (!(await clipWithinLimit(f))) { setNote("videos can be up to 1 minute"); return; }
      const local = URL.createObjectURL(f);
      if (!upload) { setAtt({ url: local, kind: "video" }); return; } // sample: local preview
      setAtt({ url: local, kind: "video", busy: true }); setNote("uploading…");
      try { const url = await upload(f); setAtt({ url, kind: "video" }); setNote(""); } catch (e) { setAtt(null); setNote((e as Error).message || "couldn't upload that video"); }
      return;
    }
    try {
      const small = shrink ? await shrink(f) : await shrinkLocal(f);
      if (!upload) { setAtt({ url: small, kind: "image" }); return; }
      setAtt({ url: small, kind: "image", busy: true }); setNote("uploading…");
      const url = await upload(new File([dataUrlBlob(small)], "photo.jpg", { type: dataUrlBlob(small).type })); setAtt({ url, kind: "image" }); setNote("");
    } catch (e) { setAtt(null); setNote((e as Error).message || "couldn't read that photo"); }
  };
  const ready = Boolean(att && !att.busy);
  const submit = (e?: React.FormEvent) => { e?.preventDefault(); if (att && att.busy) return; const media = ready ? att : null; if (!t.trim() && !media) return; onSend(t.trim(), media); setT(""); setAtt(null); setNote(""); };
  return (
    <form className="cp-compose" onSubmit={submit}>
      {!att && note && <div className="cp-attach"><small>{note}</small></div>}
      {att && <div className="cp-attach"><span className="cp-attach__img">{att.kind === "video" ? <video src={att.url} playsInline muted autoPlay loop /> : <img src={att.url} alt="" />}</span>{note && <small>{note}</small>}<button type="button" aria-label="Remove attachment" onClick={() => { setAtt(null); setNote(""); }}>×</button></div>}
      <div className="cp-compose__row">
        <button type="button" className="cp-compose__plus" aria-label="Add a photo or video" onClick={() => file.current?.click()}>{plus}</button>
        <input ref={file} type="file" accept="image/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); }} />
        <div className="cp-compose__field">
          <textarea ref={ref} rows={1} value={t} placeholder="Continue the chain…" aria-label="Continue the chain" onChange={(e) => setT(e.target.value.slice(0, 1000))} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
          <button type="submit" className={"cp-compose__send" + (t.trim() || ready ? " is-ready" : "")} disabled={(!t.trim() && !ready) || disabled} aria-label="Drop">{dropUp}</button>
        </div>
      </div>
    </form>
  );
}
/** Fallback when the Line env has no shrink: resize to <= 1080px JPEG under ~100 KB, as a data URL (the Line photo path stores these in D1). */
async function shrinkLocal(f: File): Promise<string> {
  const bmp = await createImageBitmap(f); const k = Math.min(1, 1080 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  let q = 0.82, out = c.toDataURL("image/jpeg", q);
  while (out.length > 135000 && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
  return out;
}

function useKeyboardInset(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return;
    const f = () => { const el = ref.current; if (!el) return; const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop); el.style.setProperty("--cp-kb", inset + "px"); el.classList.toggle("is-kb", inset > 80); };
    vv.addEventListener("resize", f); vv.addEventListener("scroll", f); f();
    return () => { vv.removeEventListener("resize", f); vv.removeEventListener("scroll", f); };
  }, [ref]);
}

function Bubble({ m, group, prevSame, nextSame, onReact }: { m: Msg; group: boolean; prevSame: boolean; nextSame: boolean; onReact?: (id: string, e: string) => void }) {
  const mine = isMine(m);
  const [pick, setPick] = useState(false);
  const rx = Object.entries(m.reactions || {}).filter(([, n]) => n > 0);
  const who = byId(m.from);
  return (
    <div className={"cp-msg" + (mine ? " is-mine" : "") + (prevSame ? " is-cont" : "") + (nextSame ? " is-more" : "") + (group ? " is-group" : "")}>
      {group && !mine && <span className="cp-msg__av">{!nextSame ? <Av p={who} /> : null}</span>}
      <div className="cp-msg__col">
        {group && !mine && !prevSame && <span className="cp-msg__name">{who.name}</span>}
        <div className={"cp-bubble" + (mine ? " is-mine" : "") + (m.img ? " is-media" : "")} onDoubleClick={() => onReact?.(m.id, "❤️")} onClick={() => onReact && setPick((v) => !v)}>
          {m.img && <span className="cp-media">{isVid(m) ? <video src={m.img} playsInline muted autoPlay loop preload="metadata" /> : <img src={m.img} alt="" />}{m.video && !isVid(m) && <span className="cp-media__play">{play}</span>}</span>}
          {m.body}
          {rx.length > 0 && <span className="cp-rx">{rx.map(([e, n]) => <span key={e} className={"cp-rx__chip" + (m.mine?.[e] ? " is-mine" : "")} aria-label={"reaction " + n}>{rxIcon(e)}{n > 1 ? <b>{n}</b> : null}</span>)}</span>}
        </div>
        {pick && onReact && <span className={"cp-react" + (mine ? " is-mine" : "")}>{REACTIONS.slice(0, 5).map((e) => <button key={e} type="button" aria-label={"React " + e} onClick={(ev) => { ev.stopPropagation(); onReact(m.id, e); setPick(false); }}>{rxIcon(e)}</button>)}</span>}
      </div>
    </div>
  );
}

/** Lines grouped by sender: a new group starts on a new sender or after an hour; names on the first, avatar on the last. */
function Timeline({ msgs, group, onReact }: { msgs: Msg[]; group: boolean; onReact?: (id: string, e: string) => void }) {
  return <>{msgs.map((m, i) => {
    const prev = msgs[i - 1], next = msgs[i + 1];
    const gap = !prev || m.at - prev.at > 60 * M;
    const prevSame = Boolean(prev && prev.from === m.from && !gap);
    const nextSame = Boolean(next && next.from === m.from && next.at - m.at <= 60 * M);
    return <div key={m.id} className={"cp-tl" + (!prevSame && i > 0 && !gap ? " is-turn" : "")}>{gap && <div className="cp-stamp">{stamp(m.at)}</div>}<Bubble m={m} group={group} prevSame={prevSame} nextSame={nextSame} onReact={onReact} /></div>;
  })}</>;
}

function useAutoScroll(dep: unknown, toTop = false) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (el) el.scrollTop = toTop ? 0 : el.scrollHeight; }, [dep, toTop]);
  return ref;
}

function reactLocal(list: Msg[], id: string, e: string, server?: { mine: boolean; count: number }): Msg[] {
  return list.map((m) => { if (m.id !== id) return m; const had = Boolean(m.mine?.[e]); const mine = server ? server.mine : !had;
    const n = server ? server.count : Math.max(0, ((m.reactions || {})[e] || 0) + (had ? -1 : 1));
    return { ...m, reactions: { ...(m.reactions || {}), [e]: n }, mine: { ...(m.mine || {}), [e]: mine } }; });
}

function useMessages(data: Data, row: Row, seed: Msg[]) {
  const [msgs, setMsgs] = useState<Msg[]>(row.real ? [] : seed);
  const [err, setErr] = useState("");
  const isLine = row.kind === "line";
  useEffect(() => {
    if (!row.real) return;
    let live = true;
    if (isLine) { // General tab: sealed lines, read through the Line chain view
      api<{ lines: { id: string; userId: string; body: string; createdAt: string; imageUrl: string | null; name: string; username: string | null; avatarUrl: string | null }[] }>(data, "/api/line?view=chain&root=" + row.id)
        .then((x) => { if (!live) return; x.lines.forEach((l) => addP({ id: l.userId, name: l.name, handle: l.username || "", av: l.avatarUrl })); setMsgs(x.lines.map((l) => ({ id: l.id, from: l.userId, body: l.body || undefined, img: l.imageUrl || undefined, at: Date.parse(l.createdAt) }))); })
        .catch((e) => live && setErr((e as Error).message));
      return () => { live = false; };
    }
    api<{ messages: ApiMsg[]; people?: { id: string; name: string; username: string | null; avatarUrl: string | null }[] }>(data, "/api/chains/" + row.id)
      .then((x) => { if (!live) return; (x.people || []).forEach((p) => addP({ id: p.id, name: p.name, handle: p.username || "", av: p.avatarUrl })); setMsgs(x.messages.map(fromApi)); })
      .catch((e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [data, row]);
  const send = async (t: string, media?: Attach) => {
    const tmp: Msg = { id: "n" + Date.now(), from: ME, body: t || undefined, img: media?.url, video: media?.kind === "video", at: Date.now() };
    setMsgs((m) => [...m, tmp]);
    if (!row.real) return;
    if (isLine) {
      try { const x = await api<{ line: { id: string; userId: string; body: string; createdAt: string; imageUrl: string | null } }>(data, "/api/line", { method: "POST", body: JSON.stringify({ body: t, parentId: row.id, ...(media ? { image: media.url } : {}) }) }); setMsgs((m) => m.map((y) => (y.id === tmp.id ? { id: x.line.id, from: x.line.userId, body: x.line.body || undefined, img: x.line.imageUrl || undefined, at: Date.parse(x.line.createdAt) } : y))); }
      catch (e) { setMsgs((m) => m.filter((y) => y.id !== tmp.id)); setErr((e as Error).message); }
      return;
    }
    try { const x = await api<{ message: ApiMsg }>(data, "/api/chains/" + row.id + "/messages", { method: "POST", body: JSON.stringify({ body: t, ...(media ? { mediaUrl: media.url, mediaKind: media.kind } : {}) }) }); setMsgs((m) => m.map((y) => (y.id === tmp.id ? fromApi(x.message) : y))); }
    catch (e) { setMsgs((m) => m.filter((y) => y.id !== tmp.id)); setErr((e as Error).message); }
  };
  const react = async (id: string, e: string) => {
    setMsgs((m) => reactLocal(m, id, e));
    if (!row.real) return;
    try { const x = await api<{ mine: boolean; count: number }>(data, "/api/chains/" + row.id + "/messages/" + id + "/react", { method: "POST", body: JSON.stringify({ emoji: e }) }); setMsgs((m) => reactLocal(m, id, e, x)); } catch { /* keep the optimistic tap */ }
  };
  return { msgs, send, react, err, setMsgs };
}

/* ------------------------------------------------------------ direct chat (iMessage) */
function Conversation({ data, row, onBack }: { data: Data; row: Row; onBack: () => void }) {
  const { msgs, send, err } = useMessages(data, row, convo);
  const log = useAutoScroll(msgs.length);
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const peer = row.people[0] || aba;
  return (
    <div className="cp cp-chat" ref={root}>
      <header className="cp-chat__head">
        <button type="button" className="cp-chat__back" aria-label="Back to chains" onClick={onBack}>{back}</button>
        <button type="button" className="cp-chat__peer"><Av p={peer} cls="cp-chat__av" /><span className="cp-chat__name">{row.name}</span><span className="cp-chat__handle">{row.handle ? "@" + row.handle : ""} ›</span></button>
        <span className="cp-chat__spacer" />
      </header>
      <div className="cp-chat__log" ref={log} role="log">
        <div className="cp-intro"><Av p={peer} cls="cp-intro__av" /><strong>{row.name}</strong><span>{row.handle ? "@" + row.handle : ""}</span><span className="cp-intro__note">{link} private chain · just you two</span></div>
        <Timeline msgs={msgs} group={false} />
        {msgs.length > 0 && isMine(msgs[msgs.length - 1]) && <div className="cp-delivered">delivered</div>}
        {err && <div className="cp-err">{err}</div>}
      </div>
      <Composer onSend={send} disabled={row.readOnly} shrink={data.env?.shrink} upload={row.real && row.kind !== "line" ? (f) => uploadMedia(data, f) : undefined} />
    </div>
  );
}

/* ------------------------------------------------------------ group chat (crews, group chains, community pines) */
function closesLabel(t?: number) {
  if (!t) return ""; const left = t - Date.now(); if (left <= 0) return "closed";
  if (left < D) return "closes in " + Math.max(1, Math.round(left / H)) + "h";
  return "closes " + new Date(t).toLocaleDateString("en-US", { weekday: "short" }).toLowerCase();
}
function GroupChat({ data, row, onBack, seed }: { data: Data; row: Row; onBack: () => void; seed: Msg[] }) {
  const { msgs, send, react, err } = useMessages(data, row, seed);
  const [kept, setKept] = useState<"" | "busy" | "done">("");
  const log = useAutoScroll(msgs.length);
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const keep = async () => {
    if (!row.real) { setKept("done"); return; }
    setKept("busy"); try { await api(data, "/api/event-chains/" + row.id + "/keep", { method: "POST" }); setKept("done"); } catch { setKept(""); }
  };
  const sub = [row.kind === "community" ? "pine" : row.kind === "crew" ? "crew" : "chain", row.limit ? (row.count || row.people.length) + "/" + row.limit : row.count ? row.count + " in" : "", row.kind === "crew" ? closesLabel(row.closesAt) : ""].filter(Boolean).join(" · ");
  return (
    <div className="cp cp-chat cp-group" ref={root}>
      <header className="cp-chat__head">
        <button type="button" className="cp-chat__back" aria-label="Back to chains" onClick={onBack}>{back}</button>
        <button type="button" className="cp-chat__peer"><span className="cp-chat__stack"><Stack people={row.people} /></span><span className="cp-chat__name">{row.name} ›</span><span className="cp-chat__handle">{sub}</span></button>
        <span className="cp-chat__spacer" />
      </header>
      {row.event && <div className="cp-crewbar"><span className="cp-crewbar__dot" />{row.event}<span className="cp-crewbar__note">pinned to the event</span></div>}
      <div className="cp-chat__log" ref={log} role="log">
        <div className="cp-intro cp-intro--group"><Stack people={row.people} /><strong>{row.name}</strong><span className="cp-intro__note">{link} {row.kind === "crew" ? "going solo? this is your crew · the chat closes a day after" : "ask to join · the creator approves"}</span></div>
        <Timeline msgs={msgs} group onReact={react} />
        {row.kind === "crew" && (
          <div className="cp-again">
            <strong>same people again?</strong>
            <span>keep this crew as a chain. whoever taps is in.</span>
            <button type="button" className={"cp-again__btn" + (kept === "done" ? " is-on" : "")} disabled={kept !== ""} onClick={keep}>{kept === "done" ? "you're in" : kept === "busy" ? "…" : "keep the chain"}</button>
          </div>
        )}
        {err && <div className="cp-err">{err}</div>}
      </div>
      <Composer onSend={send} disabled={row.readOnly} shrink={data.env?.shrink} upload={row.real && row.kind !== "line" ? (f) => uploadMedia(data, f) : undefined} />
    </div>
  );
}

/* ------------------------------------------------------------ add a ring: Instagram-stories style camera, then edit + share (monochrome, no blur) */
const MAX_CLIP_MS = 60_000;
const VIDEO_MAX_BYTES = 25 * 1024 * 1024 - 65536;
/** True when a video file is 60 seconds or shorter (or its length can't be read). */
function clipWithinLimit(f: File): Promise<boolean> {
  return new Promise((res) => {
    const u = URL.createObjectURL(f); const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(u); res(!(v.duration > 61)); };
    v.onerror = () => { URL.revokeObjectURL(u); res(true); };
    v.src = u;
  });
}
const clipClock = (ms: number) => { const t = Math.min(60, Math.floor(ms / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
const ROLL = ["/line/seed/featured-kaicollective.jpg", "/line/seed/seed-landbar-tanaka-open.jpg", "/line/seed/seed-ev-detty-dec-boston.jpg", "/line/seed/featured-thedettyrave.jpg", "/line/seed/featured-afrofuture.jpg", "/line/seed/seed-kith-kithmas-mms.jpg"];
const icoX = <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
const icoFlip = <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 9a8 8 0 0 1 13.5-3.5L20 8M20 4v4h-4M20 15a8 8 0 0 1-13.5 3.5L4 16M4 20v-4h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const icoRoll = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.8" /><path d="M3.5 16l5-5 4 4 3-3 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="15.5" cy="9" r="1.4" fill="currentColor" /></svg>;
const icoFlash = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M13 3L5 13.5h6L10 21l8-10.5h-6L13 3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;

function AddRing({ data, chainName, episodes, onClose, onPost, startEdit, real }: { data: Data; chainName: string; episodes: Episode[]; onClose: () => void; onPost: (img: string, video: boolean, text: string, episode: Episode | null) => void; startEdit?: boolean; real?: boolean }) {
  const [step, setStep] = useState<"camera" | "edit">(startEdit ? "edit" : "camera");
  const [media, setMedia] = useState<{ url: string; video: boolean; file?: File } | null>(startEdit ? { url: ROLL[2], video: false } : null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const snap = useRef<HTMLInputElement>(null); // iOS Safari fallback: the system camera (photo or video)
  // Hands-free video: photo / video switch, tap to start, tap to stop, auto-stop at 60s.
  const [camMode, setCamMode] = useState<"photo" | "video">("photo");
  const [rec, setRec] = useState(false);
  const [recMs, setRecMs] = useState(0);
  const [demoRec, setDemoRec] = useState(false); // localhost screenshots only: &chainrec=<seconds>
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const recStart = useRef(0);
  const recTimer = useRef<number | null>(null);
  const audioTrack = useRef<MediaStreamTrack | null>(null);
  const stopRec = () => { const r = recorder.current; if (r && r.state !== "inactive") { try { r.stop(); } catch { /* already stopped */ } } };
  useEffect(() => () => { if (recTimer.current) window.clearInterval(recTimer.current); stopRec(); audioTrack.current?.stop(); }, []);
  useEffect(() => {
    if (real) return;
    try { const q = new URLSearchParams(location.search); if (q.get("chainrec")) { setCamMode("video"); setDemoRec(true); setRecMs(Math.min(60, Number(q.get("chainrec")) || 23) * 1000); } if (q.get("chainvid")) setCamMode("video"); } catch {}
  }, [real]);
  const startRec = async () => {
    const s = stream.current;
    if (!live || !s || typeof MediaRecorder === "undefined") { snap.current?.click(); return; } // no live preview: system camera records
    if (!audioTrack.current) {
      try { const a = await navigator.mediaDevices.getUserMedia({ audio: true }); audioTrack.current = a.getAudioTracks()[0] || null; } catch { audioTrack.current = null; } // mic denied: silent clip
    }
    const mixed = new MediaStream([...s.getVideoTracks(), ...(audioTrack.current ? [audioTrack.current] : [])]);
    const pick = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
    let mr: MediaRecorder;
    try { mr = new MediaRecorder(mixed, { ...(pick ? { mimeType: pick } : {}), videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 }); }
    catch { setNote("this browser can't record video here"); return; }
    chunks.current = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.current.push(e.data); };
    mr.onstop = () => {
      if (recTimer.current) window.clearInterval(recTimer.current); recTimer.current = null;
      setRec(false);
      const type = (mr.mimeType || pick || "video/webm").split(";")[0];
      const blob = new Blob(chunks.current, { type });
      if (!blob.size) { setNote("nothing was recorded"); return; }
      if (blob.size > VIDEO_MAX_BYTES) { setNote("that clip is too big to post. try a shorter one"); return; }
      choose(URL.createObjectURL(blob), true, new File([blob], type === "video/mp4" ? "ring.mp4" : "ring.webm", { type }));
    };
    recorder.current = mr;
    mr.start(1000);
    recStart.current = Date.now(); setRecMs(0); setRec(true); setNote("");
    recTimer.current = window.setInterval(() => { const el = Date.now() - recStart.current; setRecMs(el); if (el >= MAX_CLIP_MS) stopRec(); }, 200);
  };
  const onShutter = () => {
    if (camMode === "video") { if (rec) stopRec(); else void startRec(); return; }
    shutter();
  };
  /** Picked or system-camera videos: up to 60 seconds. */
  const videoOk = (f: File) => new Promise<boolean>((res) => {
    const u = URL.createObjectURL(f); const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => { URL.revokeObjectURL(u); res(!(v.duration > MAX_CLIP_MS / 1000 + 1)); };
    v.onerror = () => { URL.revokeObjectURL(u); res(true); };
    v.src = u;
  });
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const current = episodes[episodes.length - 1] || null;
  const [epN, setEpN] = useState<number | null>(current ? current.n : null);
  const [pickEp, setPickEp] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (step !== "camera") return;
    let dead = false;
    (async () => {
      try {
        stream.current?.getTracks().forEach((t) => t.stop());
        const s = await navigator.mediaDevices?.getUserMedia({ video: { facingMode: facing }, audio: false });
        if (!s || dead) { s?.getTracks().forEach((t) => t.stop()); return; }
        stream.current = s; if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); } setLive(true);
      } catch { setLive(false); }
    })();
    return () => { dead = true; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  }, [step, facing]);
  const choose = (url: string, isVideo = false, f?: File) => { setMedia({ url, video: isVideo, file: f }); setNote(""); setStep("edit"); };
  const toImage = async (f: File) => (data.env?.shrink ? await data.env.shrink(f) : await shrinkLocal(f));
  const shutter = () => {
    const v = video.current;
    if (live && v && v.videoWidth) {
      const c = document.createElement("canvas"); const k = Math.min(1, 1440 / Math.max(v.videoWidth, v.videoHeight));
      c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
      c.toBlob((b) => { if (!b) return; void toImage(new File([b], "ring.jpg", { type: "image/jpeg" })).then((u) => choose(u)).catch(() => setNote("couldn't take that photo")); }, "image/jpeg", 0.9);
      return;
    }
    if (real) { snap.current?.click(); return; } // no live preview (iOS Safari, no permission): open the system camera
    choose(ROLL[0]);
  };
  const pickFile = async (f?: File) => {
    if (!f) return;
    if (f.type.startsWith("video/")) {
      if (f.size > VIDEO_MAX_BYTES) { setNote("videos can be up to 25 MB. try a shorter clip"); return; }
      if (!(await videoOk(f))) { setNote("rings can be up to 1 minute. pick a shorter clip"); return; }
      choose(URL.createObjectURL(f), true, f); return;
    }
    try { choose(await toImage(f)); } catch { setNote("couldn't read that photo"); }
  };
  const share = async () => {
    if (!media || busy) return;
    if (!real || (!media.file && !media.url.startsWith("data:"))) { onPost(media.url, media.video, text.trim(), ep); return; }
    setBusy(true); setNote("");
    try { const url = await uploadMedia(data, media.file || dataUrlBlob(media.url)); onPost(url, media.video, text.trim(), ep); }
    catch (e) { setNote((e as Error).message || "couldn't post that video"); setBusy(false); }
  };
  const ep = episodes.find((e) => e.n === epN) || null;
  if (step === "camera") return (
    <div className="cp-cam" role="dialog" aria-label="Add a ring">
      <div className="cp-cam__view">
        <video ref={video} className={"cp-cam__video" + (live ? " is-live" : "")} playsInline muted />
        {!live && <div className="cp-cam__idle"><span>{real ? "camera" : "camera preview"}</span><small>{real ? "tap the shutter to take a photo or video, or pick one from your camera roll" : "tap the shutter or pick from your camera roll"}</small>{note && <small>{note}</small>}</div>}
        {(rec || demoRec) && <div className="cp-cam__timer" role="timer" aria-label="Recording time"><i />{clipClock(recMs)} <small>/ 1:00</small></div>}
        <div className="cp-cam__top"><button type="button" aria-label="Close" onClick={() => { stopRec(); onClose(); }} disabled={rec}>{icoX}</button><button type="button" aria-label="Flash">{icoFlash}</button></div>
      </div>
      <div className="cp-cam__controls">
        <button type="button" className={"cp-cam__thumb" + (real ? " is-roll" : "")} aria-label="Camera roll" onClick={() => file.current?.click()}>{real ? icoRoll : <img src={ROLL[1]} alt="" />}</button>
        <button type="button" className={"cp-cam__shutter" + (camMode === "video" ? " is-video" : "") + (rec || demoRec ? " is-rec" : "")} aria-label={camMode === "video" ? (rec ? "Stop recording" : "Start recording") : "Take photo"} onClick={onShutter}>
          {camMode === "video" && <svg className="cp-cam__prog" viewBox="0 0 80 80" aria-hidden><circle cx="40" cy="40" r="37" /><circle className="cp-cam__progfill" cx="40" cy="40" r="37" pathLength={100} strokeDasharray="100" strokeDashoffset={100 - Math.min(100, (recMs / MAX_CLIP_MS) * 100)} /></svg>}
          <i />
        </button>
        <button type="button" className="cp-cam__flip" aria-label="Flip camera" onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}>{icoFlip}</button>
      </div>
      <div className="cp-cam__modes" role="tablist" aria-label="Photo or video">
        <button type="button" role="tab" aria-selected={camMode === "photo"} className={camMode === "photo" ? "is-on" : ""} disabled={rec} onClick={() => setCamMode("photo")}>photo</button>
        <button type="button" role="tab" aria-selected={camMode === "video"} className={camMode === "video" ? "is-on" : ""} disabled={rec} onClick={() => setCamMode("video")}>video</button>
      </div>
      {camMode === "video" && !rec && !demoRec && <p className="cp-cam__hint">tap to start, tap to stop · up to 1 min · hands-free</p>}
      {real ? (
        <div className="cp-cam__roll cp-cam__roll--real" aria-label="Camera roll"><button type="button" className="cp-cam__rollbtn" onClick={() => file.current?.click()}>{icoRoll}<span>camera roll</span></button></div>
      ) : (
        <div className="cp-cam__roll" aria-label="Camera roll">
          {ROLL.map((s) => <button key={s} type="button" onClick={() => choose(s)}><img src={s} alt="" /></button>)}
        </div>
      )}
      <input ref={snap} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pickFile(f); }} />
      <input ref={file} type="file" accept="image/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pickFile(f); }} />
    </div>
  );
  return (
    <div className="cp-cam cp-edit" role="dialog" aria-label="Edit your ring">
      <div className="cp-cam__view cp-edit__view">
        {media && (media.video ? <video className="cp-cam__video is-live" src={media.url.includes("#") ? media.url : media.url + "#t=0.1"} playsInline muted autoPlay loop preload="auto" onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.currentTime === 0) { try { v.currentTime = 0.1; } catch { /* ignore */ } } }} /> : <img className="cp-edit__img" src={media.url} alt="" />)}
        <div className="cp-cam__top">
          <button type="button" aria-label="Back to camera" onClick={() => { setStep("camera"); setTyping(false); }}>{back}</button>
          <button type="button" className={"cp-edit__aa" + (typing ? " is-on" : "")} aria-label="Add text" onClick={() => setTyping((v) => !v)}>Aa</button>
        </div>
        {typing ? (
          <textarea className="cp-edit__text" value={text} onChange={(e) => setText(e.target.value.slice(0, 120))} placeholder="type something" aria-label="Text overlay" autoFocus />
        ) : text ? <p className="cp-edit__text is-set" onClick={() => setTyping(true)}>{text}</p> : null}
      </div>
      {pickEp && (
        <div className="cp-edit__eps" role="listbox" aria-label="Tag to episode">
          {episodes.map((e) => <button key={e.n} type="button" className={e.n === epN ? "is-on" : ""} onClick={() => { setEpN(e.n); setPickEp(false); }}>ep {e.n} · {e.title}</button>)}
        </div>
      )}
      <div className="cp-edit__bar">
        <button type="button" className="cp-edit__tag" onClick={() => setPickEp((v) => !v)}>{ep ? "ep " + ep.n + " · " + ep.title : "tag to episode"}</button>
        {note && <small className="cp-edit__note">{note}</small>}
        <button type="button" className="cp-edit__share" disabled={busy} onClick={() => void share()}><Av p={byId(ME)} cls="cp-edit__av" /><span>{busy ? "posting your ring…" : "your ring in " + chainName}</span></button>
      </div>
    </div>
  );
}

function AddRingStart({ startEdit, ...rest }: Parameters<typeof AddRing>[0] & { startEdit: boolean }) {
  return <AddRing {...rest} startEdit={startEdit} />;
}

/* ------------------------------------------------------------ show mode (private chains) with a toggle to chat */
function CastStory({ story, onClose, onSeen }: { story: Story; onClose: () => void; onSeen: () => void }) {
  const [i, setI] = useState(0);
  const d = story.drops[i];
  useEffect(() => { onSeen(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const next = () => { if (i < story.drops.length - 1) setI(i + 1); else onClose(); };
  const vid = Boolean(d && isVid(d));
  useEffect(() => { if (!d || vid) return; const id = window.setTimeout(next, 5000); return () => window.clearTimeout(id); }, [i, d, vid, story.drops.length, onClose]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  return (
    <div className="cp-story" role="dialog" aria-label={story.p.name + "'s story"}>
      <div className="cp-story__bars">{story.drops.map((x, k) => <span key={x.id} className={k < i ? "is-done" : k === i ? "is-now" : ""}><i /></span>)}</div>
      <div className="cp-story__head"><Av p={story.p} cls="cp-story__av" /><strong>{story.p.id === ME ? "you" : story.p.name}</strong><time>{ago(d.at)}</time><button type="button" aria-label="Close story" onClick={onClose}>×</button></div>
      {vid ? <video key={d.id} className="cp-story__img" src={d.img} playsInline muted autoPlay onEnded={next} /> : <img className="cp-story__img" src={d.img} alt="" />}
      {d.video && !vid && <span className="cp-story__play">{play}</span>}
      {d.body && <p className="cp-story__cap">{d.body}</p>}
      <button type="button" className="cp-story__tap cp-story__tap--prev" aria-label="Previous drop" onClick={() => (i > 0 ? setI(i - 1) : onClose())} />
      <button type="button" className="cp-story__tap cp-story__tap--next" aria-label="Next drop" onClick={() => (i < story.drops.length - 1 ? setI(i + 1) : onClose())} />
    </div>
  );
}

function Show({ data, row, onBack, start, addView, pairSample }: { addView?: "camera" | "edit"; data: Data; row: Row; onBack: () => void; start: { mode: "show" | "chat"; top: boolean; story?: string; newEp?: boolean; add?: "camera" | "edit" }; pairSample?: boolean }) {
  const { msgs, send, react, err, setMsgs } = useMessages(data, row, pairSample ? convo : sampleShow);
  const [ringErr, alertErr] = useState("");
  const [adding, setAdding] = useState(Boolean(addView));
  const [posted, setPosted] = useState(false);
  const [mode, setMode] = useState<"show" | "chat">(row.pair && !pairSample ? "chat" : start.mode); // 1:1 stays chat-first, with show one tap away
  const [markers, setMarkers] = useState<Marker[]>(row.real ? [] : sampleMarkers());
  type ServerEp = { id: string | null; number: number; title: string; dateLabel: string; startAt: string; lines: { id: string }[] };
  const [serverEps, setServerEps] = useState<ServerEp[] | null>(null);
  const [epTick, setEpTick] = useState(0);
  const [sinceReal, setSinceReal] = useState<number | null>(null);
  const [inviting, setInviting] = useState(false);
  const [handle, setHandle] = useState("");
  const [inviteNote, setInviteNote] = useState("");
  const [recap, setRecap] = useState<Recap>(row.real ? null : sampleRecap);
  const [people, setPeople] = useState<Person[]>(row.pair ? [byId(ME), ...row.people.filter((p) => p.id !== ME)].slice(0, 2) : row.real ? row.people : cast);
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const [story, setStory] = useState<Story | null>(null);
  const [epForm, setEpForm] = useState(Boolean(start.newEp));
  const [epTitle, setEpTitle] = useState("");
  const since = row.real ? sinceReal : NOW - 2 * D - 3 * H; // real: where this viewer was before this visit; sample: last opened thu
  useEffect(() => {
    if (!row.real) return;
    let live = true;
    // recap first: it reads where this viewer was before this visit
    api<{ recap: { text: string; photos: string[]; since?: string | null } | null }>(data, "/api/chains/" + row.id + "/recap").then((x) => {
      if (!live) return;
      if (x.recap) { setRecap({ title: "previously on…", text: x.recap.text, photos: x.recap.photos }); setSinceReal(x.recap.since ? Date.parse(x.recap.since) : 0); }
      else setSinceReal(Date.now()); // nothing missed: every ring starts seen (light grey)
    }).catch(() => setSinceReal(Date.now()));
    return () => { live = false; };
  }, [data, row]);
  useEffect(() => {
    if (!row.real) return;
    let live = true;
    api<{ episodes: ServerEp[]; eventBased?: boolean }>(data, "/api/chains/" + row.id + "/episodes").then((x) => { if (live && x.eventBased) setServerEps(x.episodes); }).catch(() => {});
    return () => { live = false; };
  }, [data, row, epTick]);
  useEffect(() => { if (row.pair) { setPeople([byId(ME), ...row.people.filter((p) => p.id !== ME), ...[...new Set(msgs.map((m) => m.from))].map(byId).filter((p) => p.id !== ME)].filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i).slice(0, 2)); return; } if (row.real) setPeople([...new Set(msgs.map((m) => m.from))].map(byId).concat(row.people).filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i).slice(0, 8)); }, [msgs, row]);
  const first = 1;
  let eps = eventEpisodes(msgs, markers, first);
  if (serverEps && serverEps.length) { // grouping, titles, numbering and dates from the Worker (tagged rings sit in their episode)
    const out: Episode[] = serverEps.map((e) => ({ n: e.number, title: e.title, day: "", dateLabel: e.dateLabel, items: [], id: e.id, startAt: e.startAt }));
    const byMsg = new Map<string, Episode>();
    serverEps.forEach((e, k) => e.lines.forEach((l) => byMsg.set(l.id, out[k])));
    for (const m of [...msgs].sort((x, y) => x.at - y.at)) {
      const ep = byMsg.get(m.id) || (m.ep ? out.find((o) => o.id === m.ep || o.startAt === m.ep) : undefined) || out[out.length - 1];
      ep.items.push(m); if (m.img && !ep.cover) ep.cover = m.img;
    }
    eps = out.filter((e) => e.items.length);
  }
  const stories: Story[] = people.map((p) => {
    const drops = msgs.filter((m) => m.img && m.from === p.id).map((m) => ({ id: m.id, img: m.img as string, video: m.video, body: m.body, at: m.at }));
    const unseen = p.id === ME || seen[p.id] ? 0 : drops.filter((d) => (since == null ? true : d.at > since)).length;
    return { p, drops, unseen };
  });
  useEffect(() => { if (start.story && !story) { const st = stories.find((x) => x.p.id === start.story && x.drops.length); if (st) setStory(st); } }, [msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const invite = async () => {
    const h = handle.trim().replace(/^@/, "");
    if (!h) return;
    if (!row.real) { setInviteNote("invited @" + h); setHandle(""); return; }
    try { await api(data, "/api/event-chains/" + row.id + "/suggest", { method: "POST", body: JSON.stringify({ handle: h }) }); setInviteNote("asked @" + h + " to join"); setHandle(""); }
    catch (e) { setInviteNote((e as Error).message); }
  };
  const startEpisode = async () => {
    const t = epTitle.trim();
    setMarkers((m) => [...m, { at: Date.now(), title: t || null }]); setEpForm(false); setEpTitle("");
    if (row.real) { try { await api(data, "/api/chains/" + row.id + "/episodes", { method: "POST", body: JSON.stringify({ title: t || undefined }) }); setEpTick((n) => n + 1); } catch { /* stays local */ } }
  };
  // rings: one per member per episode/event (a member can have several), plus members with no drops yet
  const rings: (Story & { key: string; ep?: number; multi?: boolean; latest?: boolean })[] = [];
  for (const st of stories) {
    const epsOf = eps.filter((e) => e.items.some((m) => m.img && m.from === st.p.id));
    if (!epsOf.length) { rings.push({ ...st, key: st.p.id }); continue; }
    epsOf.forEach((e, k) => { const ids = new Set(e.items.map((m) => m.id)); const drops = st.drops.filter((d) => ids.has(d.id)); rings.push({ p: st.p, drops, unseen: st.p.id === ME || seen[st.p.id + ":" + e.n] ? 0 : drops.filter((d) => since == null || d.at > since).length, key: st.p.id + ":" + e.n, ep: e.n, multi: epsOf.length > 1, latest: k === epsOf.length - 1 }); });
  }
  const log = useAutoScroll(mode + msgs.length + eps.length, start.top && mode === "show");
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const season = row.season || 1;
  const last = eps[eps.length - 1];
  return (
    <div className={"cp cp-chat cp-show" + (mode === "chat" ? " is-chatmode" : "")} ref={root}>
      <header className="cp-chat__head cp-show__head">
        <button type="button" className="cp-chat__back" aria-label="Back to chains" onClick={onBack}>{back}</button>
        <div className="cp-show__title"><span className="cp-show__name">{row.name}</span><span className="cp-show__season">{row.pair ? (row.handle ? "@" + row.handle + " · " : "") + "private chain · just you two" : "season " + season + " · " + (row.count || people.length) + (row.limit ? "/" + row.limit : "") + " in the cast"}</span></div>
        {row.poster ? <span className="cp-show__poster"><img src={row.poster} alt="" /></span> : <span className="cp-chat__spacer" />}
      </header>
      <div className="cp-toggle" role="tablist" aria-label="View">
        <button type="button" role="tab" aria-selected={mode === "show"} className={mode === "show" ? "is-on" : ""} onClick={() => setMode("show")}>{icoShow} show</button>
        <button type="button" role="tab" aria-selected={mode === "chat"} className={mode === "chat" ? "is-on" : ""} onClick={() => setMode("chat")}>{icoChat} chat</button>
      </div>
      {mode === "show" && (
        <div className="cp-cast" aria-label="Cast stories">
          <span className="cp-cast__label">cast</span>
          <button type="button" className="cp-cast__p cp-cast__p--new" onClick={() => setAdding(true)} aria-label="Add a ring"><span className="cp-cast__ring is-add"><span className="cp-cast__av cp-cast__add">{plus}</span></span><small>add</small></button>
          {rings.map((rg) => (
            <button key={rg.key} type="button" className="cp-cast__p" disabled={!rg.drops.length} onClick={() => setStory(rg)} aria-label={(rg.p.id === ME ? "your" : rg.p.name + "'s") + " ring" + (rg.ep ? ", ep " + rg.ep : "") + (rg.unseen ? ", new" : "")}>
              <span className={"cp-cast__ring" + ((rg.unseen || (posted && rg.p.id === ME && rg.latest)) ? " is-unseen" : rg.drops.length ? " is-seen" : " is-none")}><Av p={rg.p} cls="cp-cast__av" /></span>
              <small>{rg.p.id === ME ? "you" : rg.p.name}</small>
            </button>
          ))}
          {!row.pair && <button type="button" className="cp-cast__p cp-cast__p--add" onClick={() => { setInviting((v) => !v); setInviteNote(""); }} aria-label="Invite someone"><span className="cp-cast__ring is-none"><span className="cp-cast__av cp-cast__plus">{plus}</span></span><small>invite</small></button>}
        </div>
      )}
      {mode === "show" && inviting && (
        <form className="cp-newep cp-invite" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
          <strong>invite to {row.name}</strong>
          <input value={handle} maxLength={31} onChange={(e) => setHandle(e.target.value)} placeholder="@username" aria-label="Username to invite" autoFocus autoCapitalize="none" autoCorrect="off" />
          {inviteNote && <small>{inviteNote}</small>}
          <div className="cp-newep__btns"><button type="button" onClick={() => setInviting(false)}>done</button><button type="submit" className="is-go">invite</button></div>
        </form>
      )}
      <div className="cp-chat__log" ref={log} role="log">
        {mode === "show" ? (<>
          {recap && (
            <button type="button" className="cp-prev" onClick={() => setRecap(null)} aria-label="Previously on, dismiss">
              <span className="cp-prev__k">{recap.title}</span>
              {recap.photos.length > 0 && <span className="cp-prev__strip">{recap.photos.map((s) => <img key={s} src={s} alt="" />)}</span>}
              <span className="cp-prev__t">{recap.text}</span>
            </button>
          )}
          {eps.map((ep) => (
            <section key={ep.items[0].id} className="cp-ep" aria-label={"Episode " + ep.n}>
              <div className="cp-ep__card">
                <span className="cp-ep__n">episode {ep.n}</span>
                <strong className="cp-ep__t">{ep.title}</strong>
                <span className="cp-ep__d">{ep.dateLabel} · {((n) => n + (n === 1 ? " drop" : " drops"))(ep.items.filter((m) => m.img).length)}</span>
              </div>
              <Timeline msgs={ep.items} group onReact={react} />
            </section>
          ))}
          {eps.length === 0 && <div className="cp-next">episode 1 starts with the first drop</div>}
          {epForm ? (
            <form className="cp-newep" onSubmit={(e) => { e.preventDefault(); void startEpisode(); }}>
              <strong>new episode</strong>
              <input value={epTitle} maxLength={40} onChange={(e) => setEpTitle(e.target.value)} placeholder={last ? "name it (optional)" : "name this episode"} aria-label="Episode title" autoFocus />
              <div className="cp-newep__btns"><button type="button" onClick={() => setEpForm(false)}>cancel</button><button type="submit" className="is-go">start episode</button></div>
            </form>
          ) : (
            <div className="cp-next cp-next--ep"><span>next episode starts with your next moment</span><button type="button" onClick={() => setEpForm(true)}>{plus} new episode</button></div>
          )}
        </>) : (
          <Timeline msgs={msgs} group onReact={react} />
        )}
        {(err || ringErr) && <div className="cp-err">{err || ringErr}</div>}
      </div>
      <Composer onSend={send} disabled={row.readOnly} shrink={data.env?.shrink} upload={row.real && row.kind !== "line" ? (f) => uploadMedia(data, f) : undefined} />
      {adding && <AddRingStart data={data} real={row.real} chainName={row.name} episodes={eps} startEdit={addView === "edit"} onClose={() => setAdding(false)} onPost={(img, video, text, ep) => {
        const tmp: Msg = { id: "ring" + Date.now(), from: ME, img, video, body: text || undefined, at: Date.now(), ep: ep ? ep.id || ep.startAt || null : null };
        setMsgs((m) => [...m, tmp]);
        setPosted(true); setAdding(false);
        if (row.real) {
          const tag = ep ? (ep.id ? { episodeId: ep.id } : ep.startAt ? { episodeStart: ep.startAt } : {}) : {};
          void api<{ message: ApiMsg }>(data, "/api/chains/" + row.id + "/messages", { method: "POST", body: JSON.stringify({ body: text, mediaUrl: img, mediaKind: video ? "video" : "image", ...tag }) })
            .then((x) => { setMsgs((m) => m.map((y) => (y.id === tmp.id ? fromApi(x.message) : y))); setEpTick((n) => n + 1); })
            .catch((e) => { setMsgs((m) => m.filter((y) => y.id !== tmp.id)); setPosted(false); alertErr((e as Error).message); });
        }
      }} />}
      {story && <CastStory story={story} onClose={() => setStory(null)} onSeen={() => setSeen((s) => ({ ...s, [story.p.id]: true, [(story as Story & { key?: string }).key || story.p.id]: true }))} />}
    </div>
  );
}

/* ------------------------------------------------------------ new chain form */
type NewChain = { name: string; privacy: "public" | "followers" | "invite"; limit: number; joinMode: "approve" | "open"; showMode: boolean; eventId: string | null };
function NewChainForm({ data, onClose, onCreated }: { data: Data; onClose: () => void; onCreated: (r: Row) => void }) {
  const [name, setName] = useState("");
  const [privacy, setPrivacy] = useState<NewChain["privacy"]>("followers");
  const [limit, setLimit] = useState(8);
  const [joinMode, setJoinMode] = useState<NewChain["joinMode"]>("approve");
  const [showMode, setShowMode] = useState(true);
  const [eventId, setEventId] = useState<string | null>(null);
  const [events, setEvents] = useState<{ id: string; title: string; start: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (data.sample || !data.env) { setEvents([{ id: "ev-s1", title: "jazzwrld at the future club", start: new Date(NOW + 4 * D).toISOString() }, { id: "ev-s2", title: "detty december boston", start: new Date(NOW - 5 * D).toISOString() }]); return; }
    api<{ events: { id: string; title: string; startIso?: string; start_iso?: string }[] }>(data, "/api/events").then((x) => setEvents(x.events.slice(0, 30).map((e) => ({ id: e.id, title: e.title, start: e.startIso || e.start_iso || "" })))).catch(() => {});
  }, [data]);
  const create = async () => {
    if (!name.trim()) { setError("name your chain"); return; }
    setBusy(true); setError("");
    const body: NewChain = { name: name.trim(), privacy, limit, joinMode, showMode: privacy !== "public" && showMode, eventId };
    if (data.sample) { onCreated({ id: "new" + Date.now(), kind: body.showMode ? "private" : "group", name: body.name, people: [me], count: 1, limit, last: "just started", at: Date.now(), unread: 0, folder: "primary" }); return; }
    try { const x = await api<{ chain: ApiCard }>(data, "/api/chains/groups", { method: "POST", body: JSON.stringify(body) }); const c = x.chain;
      onCreated({ id: c.id, real: true, kind: body.showMode ? "private" : "group", name: c.name, people: [], count: c.count, limit: c.limit, last: "just started", at: Date.now(), unread: 0, folder: "primary" });
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <div className="cp cp-chat cp-form" role="dialog" aria-label="New chain">
      <header className="cp-chat__head">
        <button type="button" className="cp-chat__back" aria-label="Cancel" onClick={onClose}>{back}</button>
        <div className="cp-show__title"><span className="cp-show__name">new chain</span></div>
        <span className="cp-chat__spacer" />
      </header>
      <div className="cp-form__body">
        <label className="cp-f"><span>name</span><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="name your chain" /></label>
        <div className="cp-f"><span>who can see it</span>
          <div className="cp-seg">{([["public", "public"], ["followers", "followers"], ["invite", "invite only"]] as const).map(([v, l]) => <button key={v} type="button" className={privacy === v ? "is-on" : ""} onClick={() => setPrivacy(v)}>{l}</button>)}</div>
        </div>
        <div className="cp-f"><span>member limit</span>
          <div className="cp-seg">{[4, 8, 12, 24].map((n) => <button key={n} type="button" className={limit === n ? "is-on" : ""} onClick={() => setLimit(n)}>{n}</button>)}</div>
        </div>
        <div className="cp-f"><span>joining</span>
          <div className="cp-seg">{([["approve", "you approve"], ["open", "anyone can join"]] as const).map(([v, l]) => <button key={v} type="button" className={joinMode === v ? "is-on" : ""} onClick={() => setJoinMode(v)}>{l}</button>)}</div>
          <small>{joinMode === "approve" ? "people ask to join and you approve them." : "people join straight away, up to the limit."}</small>
        </div>
        <div className="cp-f"><span>five event <em>optional</em></span>
          <div className="cp-events">
            <button type="button" className={"cp-evchip" + (!eventId ? " is-on" : "")} onClick={() => setEventId(null)}>no event</button>
            {events.map((e) => <button key={e.id} type="button" className={"cp-evchip" + (eventId === e.id ? " is-on" : "")} onClick={() => setEventId(e.id)}>{e.title}{e.start ? " · " + nyWeekday(Date.parse(e.start)) + " " + nyPart(Date.parse(e.start), { month: "short", day: "numeric" }) : ""}</button>)}
          </div>
        </div>
        {privacy !== "public" && (
          <label className="cp-switch"><span><b>show mode</b><small>your life as episodes, with cast stories. you can switch to chat any time.</small></span><input type="checkbox" checked={showMode} onChange={(e) => setShowMode(e.target.checked)} /><i /></label>
        )}
        {error && <div className="cp-err">{error}</div>}
      </div>
      <div className="cp-form__foot"><button type="button" className="cp-cta" disabled={busy} onClick={create}>{busy ? "starting…" : "start chain"}</button></div>
    </div>
  );
}

/* ------------------------------------------------------------ root */
export function ChainsProto({ env, openId = null }: { env?: ChainsEnv; openId?: string | null }) {
  const [data, setData] = useState<Data>({ sample: false, env });
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<Open[]>([]);
  const [active, setActive] = useState<Row | null>(null);
  const [start, setStart] = useState<{ mode: "show" | "chat"; top: boolean }>({ mode: "show", top: false });
  const [empty, setEmpty] = useState(false);
  const [creating, setCreating] = useState(false);
  const [tab0, setTab0] = useState<Folder>("primary");
  const [storyView, setStoryView] = useState<string | undefined>();
  const [newEp, setNewEp] = useState(false);
  const [addView, setAddView] = useState<"camera" | "edit" | undefined>();
  useEffect(() => {
    let q = new URLSearchParams(); try { q = new URLSearchParams(location.search); } catch {}
    const local = sampleOk();
    const view = local ? q.get("chainview") || "" : "";
    const forceSample = local && (q.get("chainsample") === "1" || Boolean(view) || q.get("chainempty") === "1");
    if (forceSample) { setData({ sample: true }); setRows(sampleRows); setOpen(openChains); setEmpty(q.get("chainempty") === "1"); }
    if (view === "chat") setActive(sampleRows.find((r) => r.id === "aba") || null);
    if (view === "crew") setActive(sampleRows.find((r) => r.id === "jazz") || null);
    if (view === "show" || view === "showtop" || view === "showchat") { setStart({ mode: view === "showchat" ? "chat" : "show", top: view === "showtop" }); setActive(sampleRows.find((r) => r.id === "detty") || null); }
    if (view === "story") { setStart({ mode: "show", top: false }); setStoryView(q.get("cast") || "amara"); setActive(sampleRows.find((r) => r.id === "detty") || null); }
    if (view === "newep") { setStart({ mode: "show", top: false }); setNewEp(true); setActive(sampleRows.find((r) => r.id === "detty") || null); }
    if (view === "new") setCreating(true);
    if (view === "addcam" || view === "addedit") setAddView(view === "addedit" ? "edit" : "camera");
    if (view === "cast" || view === "addcam" || view === "addedit") setActive(sampleRows.find((r) => r.id === "detty") || null);
    if (view === "general") setTab0("general");
    if (forceSample || !env?.token || !env.me) return;
    const d: Data = { sample: false, env };
    ME = env.me.id; addP({ id: env.me.id, name: env.me.name, handle: env.me.username || "", av: env.me.avatarUrl });
    Promise.all([api<{ chains: ApiChain[] }>(d, "/api/chains"), api<{ chains: ApiCard[] }>(d, "/api/chains/discover").catch(() => ({ chains: [] as ApiCard[] })),
        api<{ lines: { id: string; userId: string; name: string; username: string | null; avatarUrl: string | null; body: string; lastBody?: string; createdAt: string; lastAt?: string; seals?: number }[] }>(d, "/api/line?view=chains&limit=60").catch(() => ({ lines: [] }))])
      .then(([c, o, l]) => { setData(d);
        const sealed: Row[] = l.lines.map((t) => { const p = addP({ id: t.userId, name: t.name, handle: t.username || "", av: t.avatarUrl }); return { id: t.id, real: true, kind: "line", name: (t.body || "sealed line").slice(0, 48), people: [p], last: (t.seals ? t.seals + (t.seals === 1 ? " seal · " : " seals · ") : "") + (t.lastBody || t.body || ""), at: Date.parse(t.lastAt || t.createdAt) || 0, unread: 0, folder: "general" }; });
        const all = [...c.chains.map(chainRow), ...sealed].sort((x, y) => y.at - x.at);
        setRows(all); setOpen(o.chains.filter((x) => !x.isMember).map(cardOpen));
        if (openId) { const hit = all.find((x) => x.id === openId); if (hit) setActive(hit); } })
      .catch(() => { setData(d); /* real empty state; never sample data in production */ });
  }, [env]);
  useEffect(() => {
    const b = document.body; if (active || creating) b.classList.add("cp-chat-open"); else b.classList.remove("cp-chat-open");
    return () => b.classList.remove("cp-chat-open");
  }, [active, creating]);
  const ask = async (id: string) => {
    if (data.sample) { setOpen((o) => o.map((c) => (c.id === id ? { ...c, asked: !c.asked } : c))); return; }
    try { const x = await api<{ chain: { myRequest: string; isMember: boolean; count: number } }>(data, "/api/event-chains/" + id + "/request", { method: "POST" }); setOpen((o) => o.map((c) => (c.id === id ? { ...c, asked: x.chain.myRequest === "requested", member: x.chain.isMember, count: x.chain.count } : c))); } catch { /* full or closed: leave the card */ }
  };
  const close = () => { setActive(null); setStart({ mode: "show", top: false }); };
  if (creating) return <NewChainForm data={data} onClose={() => setCreating(false)} onCreated={(r) => { setCreating(false); setRows((x) => [r, ...x]); setActive(r); }} />;
  if (!active) return <ChainsList data={data} rows={rows} open={open} empty={empty} onOpen={setActive} onAsk={ask} onNew={() => setCreating(true)} tab0={tab0} />;
  if (active.kind === "private") return <Show data={data} row={active} onBack={close} start={{ ...start, story: storyView, newEp }} addView={addView} />;
  if (active.kind === "line") return <GroupChat data={data} row={active} onBack={close} seed={sampleLines} />;
  if (active.kind === "direct") return <Show data={data} row={{ ...active, pair: true }} onBack={close} start={{ mode: "chat", top: false }} addView={addView} pairSample={data.sample} />;
  return <GroupChat data={data} row={active} onBack={close} seed={active.real ? [] : crewConvo} />;
}
