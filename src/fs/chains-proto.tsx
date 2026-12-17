"use client";
/**
 * Chains, the real feature behind ?chainproto=1 (branch chains-proto-imessage, local only, never deployed).
 * List (pinned circles, Primary / General / Requests, open chains to ask into), an iMessage-style direct chat,
 * a group layout for crews and group chains (names + small avatars on received bubbles), and show mode for private
 * chains (cast, season, one episode per calendar day in America/New_York, Previously on…, reactions) with a one-tap
 * toggle to plain chat. Sent bubbles stay black; #FF5A00 is only unread and accents.
 *
 * Real data when signed in: /api/chains, /api/chains/discover, /api/chains/:id (+ messages, episodes, recap, react),
 * /api/event-chains/:id/request, /api/event-chains/:id/keep. Sample data with &chainsample=1 (or chainview/chainempty
 * for screenshots), or when signed out or the API fails.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { lineFallbackAv } from "./avatar";

export function chainProtoOn(): boolean {
  try { return /[?&]chainproto=1/.test(location.search); } catch { return false; }
}
/** The parts of the Line env this needs (kept structural so nana-line can pass its env without an import cycle). */
export type ChainsEnv = { api: <T>(path: string, init?: RequestInit & { token?: string | null }) => Promise<T>; token: string | null; me: { id: string; username: string | null; name: string; avatarUrl: string | null } | null };

type Person = { id: string; name: string; handle: string; av: string | null };
type Kind = "direct" | "private" | "crew" | "group" | "community" | "line";
type Folder = "primary" | "general" | "requests";
type Row = {
  id: string; kind: Kind; name: string; handle?: string; people: Person[]; count?: number; limit?: number | null;
  last: string; lastBy?: string; at: number; unread: number; fresh?: boolean; typing?: boolean; poster?: string; episode?: string; pinned?: boolean; folder?: Folder;
  event?: string; closesAt?: number; readOnly?: boolean; real?: boolean; season?: number;
};
type Msg = { id: string; from: string; body?: string; img?: string; video?: boolean; at: number; reactions?: Record<string, number>; mine?: Record<string, boolean> };
type Episode = { n: number; title: string; day: string; items: Msg[]; cover?: string };
type Open = { id: string; name: string; by: string; img: string; count: number; limit: number | null; privacy: string; when: string; asked?: boolean; member?: boolean };
type Recap = { title: string; text: string; photos: string[] } | null;

const M = 60000, H = 60 * M, D = 24 * H;
const NOW = Date.now();
const REACTIONS = ["❤️", "😂", "🔥", "😍", "🪩", "😭", "👀"];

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
  { id: "detty", kind: "private", name: "detty december diaries", people: [me, amara, theo, lina], count: 4, limit: 8, last: "ep 6 · the afterparty 🪩", lastBy: "amara", at: NOW - 4 * M, unread: 3, fresh: true, poster: "/line/seed/seed-ev-detty-dec-boston.jpg", episode: "ep 6", pinned: true, folder: "primary" },
  { id: "jazz", kind: "crew", event: "jazzwrld · sat dec 20", closesAt: NOW + 4 * D, name: "jazzwrld crew", people: [theo, lina, kofi], count: 3, limit: 8, last: "doors at 8, meet by the side entrance", lastBy: "theo", at: NOW - 18 * M, unread: 1, poster: "/line/seed/featured-afrofuture.jpg", folder: "primary" },
  { id: "aba", kind: "direct", name: "nana aba", handle: "aba", people: [aba], last: "Hi", at: NOW - 1 * M, unread: 0, folder: "primary" },
  { id: "fits", kind: "private", name: "fits of the week", people: [me, zoe, kofi], count: 3, limit: 4, last: "ep 3 · the coat debate", lastBy: "zoe", at: NOW - 5 * H, unread: 0, poster: "/line/seed/seed-kith-kithmas-mms.jpg", episode: "ep 3", typing: true, folder: "primary" },
  { id: "nye", kind: "crew", event: "nye at fabric · ended", closesAt: NOW + 15 * H, name: "nye at fabric", people: [amara, zoe, theo, kofi, lina], count: 6, limit: 12, last: "same people again? 👀", lastBy: "lina", at: NOW - 9 * H, unread: 0, poster: "/line/seed/seed-ev-fabric-nye.jpg", folder: "primary" },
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
  { id: "c3", from: "aba", body: "yes 😭 been waiting all year", at: NOW - 3 * D - 2 * H + 3 * M },
  { id: "c4", from: "aba", body: "should we start a crew?", at: NOW - 3 * D - 2 * H + 3 * M + 20000 },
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
const cast: Person[] = [me, amara, theo, lina];
const sampleShow: Msg[] = [
    { id: "e4a", from: "amara", img: "/line/seed/featured-kaicollective.jpg", at: NOW - 5 * D - 6 * H, reactions: { "🔥": 3, "😍": 2 } },
    { id: "e4b", from: "theo", body: "who let amara pick the playlist", at: NOW - 5 * D - 6 * H + 4 * M },
    { id: "e4c", from: "me", body: "it's giving opening credits", at: NOW - 5 * D - 6 * H + 6 * M, reactions: { "😂": 2 } },
    { id: "e5a", from: "lina", video: true, img: "/line/seed/seed-landbar-tanaka-open.jpg", at: NOW - 4 * D - 3 * H, reactions: { "😂": 4 } },
    { id: "e5b", from: "theo", body: "we took the wrong train twice", at: NOW - 4 * D - 3 * H + 9 * M },
    { id: "e5c", from: "amara", body: "worth it", at: NOW - 4 * D - 2 * H },
    { id: "e6a", from: "amara", img: "/line/seed/seed-ev-detty-dec-boston.jpg", at: NOW - 40 * M, reactions: { "🔥": 5, "🪩": 3 } },
    { id: "e6b", from: "lina", body: "ep 6 is already better than ep 5", at: NOW - 36 * M },
    { id: "e6c", from: "theo", img: "/line/seed/featured-thedettyrave.jpg", at: NOW - 12 * M, reactions: { "😍": 2 } },
    { id: "e6d", from: "amara", body: "the afterparty 🪩", at: NOW - 4 * M },
];
const sampleTitles: Record<number, string> = { 0: "the pregame", 1: "lost in boston", 2: "the afterparty" };
const sampleRecap: Recap = { title: "previously on…", text: "ep 5 · lost in boston. theo took the wrong train twice, lina filmed all of it. 3 new drops since you left.", photos: ["/line/seed/featured-kaicollective.jpg", "/line/seed/seed-landbar-tanaka-open.jpg", "/line/seed/seed-ev-detty-dec-boston.jpg"] };

/* ------------------------------------------------------------ time */
const nyDay = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
function dayLabel(day: string) {
  if (day === nyDay(Date.now())) return "today";
  if (day === nyDay(Date.now() - D)) return "yesterday";
  const d = new Date(day + "T12:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).toLowerCase().replace(",", "");
}
/** One episode per calendar day in America/New_York (same rule as the Worker's groupEpisodes). */
function toEpisodes(msgs: Msg[], titles: (i: number, day: string) => string | null, first = 1): Episode[] {
  const eps: Episode[] = [];
  for (const m of [...msgs].sort((x, y) => x.at - y.at)) {
    const day = nyDay(m.at); let ep = eps[eps.length - 1];
    if (!ep || ep.day !== day) { ep = { n: first + eps.length, day, title: "", items: [] }; eps.push(ep); }
    ep.items.push(m); if (m.img && !ep.cover) ep.cover = m.img;
  }
  eps.forEach((ep, i) => { ep.title = titles(i, ep.day) || "untitled"; });
  return eps;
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
type ApiMsg = { id: string; userId: string; body: string; createdAt: string; mediaUrl?: string | null; mediaKind?: string | null; name?: string; username?: string | null };
const fromApi = (m: ApiMsg): Msg => ({ id: m.id, from: m.userId, body: m.body || undefined, img: m.mediaUrl || undefined, video: m.mediaKind === "video", at: Date.parse(m.createdAt) });
function chainRow(c: ApiChain): Row {
  const faces = (c.faces || []).map((f) => addP({ id: (reg.get(f.id)?.id) || f.id, name: f.name, handle: f.username || "", av: f.avatarUrl }));
  const peer = addP({ id: c.peerUserId || c.id, name: c.peerDisplayName || c.peerHandle, handle: c.peerHandle, av: c.peerAvatarUrl });
  const kind: Kind = !c.group ? "direct" : c.showMode ? "private" : c.chainKind === "crew" ? "crew" : c.chainKind === "community" ? "community" : "group";
  const by = c.lastSenderId ? reg.get(c.lastSenderId) : undefined;
  return { id: c.id, real: true, kind, name: c.group ? c.peerDisplayName : c.peerDisplayName || c.peerHandle, handle: c.group ? undefined : c.peerHandle, people: faces.length ? faces : [peer],
    count: c.count, limit: c.limit, last: (c.lastSenderId === ME ? "you: " : "") + (c.lastBody || ""), lastBy: c.group && by && c.lastSenderId !== ME ? by.name : undefined,
    at: Date.parse(c.lastAt) || 0, unread: c.unread ? 1 : 0, poster: c.posterUrl || undefined, folder: c.folder, readOnly: c.readOnly, season: c.season };
}
const cardOpen = (c: ApiCard): Open => ({ id: c.id, name: c.name, by: c.by.name || c.by.username || "", img: c.posterUrl || "/line/seed/featured-afrofuture.jpg", count: c.count, limit: c.limit, privacy: c.privacy, when: c.kind === "community" ? "community" : c.eventId ? "event crew" : "chain", asked: c.myRequest === "requested", member: c.isMember });

type Data = { sample: boolean; env?: ChainsEnv };
const api = <T,>(d: Data, path: string, init?: RequestInit) => d.env!.api<T>(path, { ...(init || {}), token: d.env!.token });

/* ------------------------------------------------------------ list */
function ChainsList({ data, rows, open, empty, onOpen, onAsk }: { data: Data; rows: Row[]; open: Open[]; empty: boolean; onOpen: (r: Row) => void; onAsk: (id: string) => void }) {
  const [tab, setTab] = useState<Folder>("primary");
  const [q, setQ] = useState("");
  const all = empty ? [] : rows;
  const list = all.filter((r) => (r.folder || "primary") === tab && (!q || (r.name + " " + (r.last || "")).toLowerCase().includes(q.toLowerCase())));
  const pinned = all.filter((r) => r.folder !== "requests" && (r.pinned || r.fresh || r.unread > 0 || r.typing)).slice(0, 6);
  const reqN = all.filter((r) => r.folder === "requests").length;
  return (
    <div className="cp cp-list">
      <header className="cp-list__head">
        <h1 className="cp-list__title">chains</h1>
        <button type="button" className="cp-new" aria-label="New chain">{plus}<span>new chain</span></button>
      </header>
      <label className="cp-search">{search}<input type="search" placeholder="search chains" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search chains" /></label>
      {pinned.length > 0 && (
        <div className="cp-pins" aria-label="Active chains">
          <button type="button" className="cp-pin cp-pin--start" aria-label="Start a chain"><span className="cp-pin__ring cp-pin__ring--dash">{plus}</span><span className="cp-pin__name">start</span></button>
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
            <span className="cp-empty__b cp-empty__b--me">start a chain 🔗</span>
            <span className="cp-empty__b cp-empty__b--them">only if I get to approve 😌</span>
          </div>
          <h2>{tab === "requests" ? "no requests" : tab === "general" ? "nothing here yet" : "no chains yet"}</h2>
          <p>{tab === "requests" ? "when someone wants to start a chain with you, it waits here." : "start one, pick who can ask, set the limit. your people tap in."}</p>
          {tab !== "requests" && <button type="button" className="cp-cta">{plus} start a chain</button>}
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
function Composer({ onSend, disabled }: { onSend: (t: string) => void; disabled?: boolean }) {
  const [t, setT] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 120) + "px"; }, [t]);
  const submit = (e?: React.FormEvent) => { e?.preventDefault(); if (!t.trim()) return; onSend(t.trim()); setT(""); };
  return (
    <form className="cp-compose" onSubmit={submit}>
      <button type="button" className="cp-compose__plus" aria-label="Add a photo or video">{plus}</button>
      <div className="cp-compose__field">
        <textarea ref={ref} rows={1} value={t} placeholder="Continue the chain…" aria-label="Continue the chain" onChange={(e) => setT(e.target.value.slice(0, 1000))} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }} />
        <button type="submit" className={"cp-compose__send" + (t.trim() ? " is-ready" : "")} disabled={!t.trim() || disabled} aria-label="Drop">{dropUp}</button>
      </div>
    </form>
  );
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
          {m.img && <span className="cp-media"><img src={m.img} alt="" />{m.video && <span className="cp-media__play">{play}</span>}</span>}
          {m.body}
          {rx.length > 0 && <span className="cp-rx">{rx.map(([e, n]) => <span key={e} className={"cp-rx__chip" + (m.mine?.[e] ? " is-mine" : "")}>{e}{group && n > 1 ? <b>{n}</b> : null}</span>)}</span>}
        </div>
        {pick && onReact && <span className={"cp-react" + (mine ? " is-mine" : "")}>{REACTIONS.slice(0, 5).map((e) => <button key={e} type="button" aria-label={"React " + e} onClick={(ev) => { ev.stopPropagation(); onReact(m.id, e); setPick(false); }}>{e}</button>)}</span>}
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
  useEffect(() => {
    if (!row.real) return;
    let live = true;
    api<{ messages: ApiMsg[]; people?: { id: string; name: string; username: string | null; avatarUrl: string | null }[] }>(data, "/api/chains/" + row.id)
      .then((x) => { if (!live) return; (x.people || []).forEach((p) => addP({ id: p.id, name: p.name, handle: p.username || "", av: p.avatarUrl })); setMsgs(x.messages.map(fromApi)); })
      .catch((e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [data, row]);
  const send = async (t: string) => {
    const tmp: Msg = { id: "n" + Date.now(), from: ME, body: t, at: Date.now() };
    setMsgs((m) => [...m, tmp]);
    if (!row.real) return;
    try { const x = await api<{ message: ApiMsg }>(data, "/api/chains/" + row.id + "/messages", { method: "POST", body: JSON.stringify({ body: t }) }); setMsgs((m) => m.map((y) => (y.id === tmp.id ? fromApi(x.message) : y))); }
    catch (e) { setMsgs((m) => m.filter((y) => y.id !== tmp.id)); setErr((e as Error).message); }
  };
  const react = async (id: string, e: string) => {
    setMsgs((m) => reactLocal(m, id, e));
    if (!row.real) return;
    try { const x = await api<{ mine: boolean; count: number }>(data, "/api/chains/" + row.id + "/messages/" + id + "/react", { method: "POST", body: JSON.stringify({ emoji: e }) }); setMsgs((m) => reactLocal(m, id, e, x)); } catch { /* keep the optimistic tap */ }
  };
  return { msgs, send, react, err };
}

/* ------------------------------------------------------------ direct chat (iMessage) */
function Conversation({ data, row, onBack, orange }: { data: Data; row: Row; onBack: () => void; orange: boolean }) {
  const { msgs, send, err } = useMessages(data, row, convo);
  const log = useAutoScroll(msgs.length);
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const peer = row.people[0] || aba;
  return (
    <div className={"cp cp-chat" + (orange ? " is-orange" : "")} ref={root}>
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
      <Composer onSend={send} disabled={row.readOnly} />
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
            <button type="button" className={"cp-again__btn" + (kept === "done" ? " is-on" : "")} disabled={kept !== ""} onClick={keep}>{kept === "done" ? "you're in 🔗" : kept === "busy" ? "…" : "keep the chain"}</button>
          </div>
        )}
        {err && <div className="cp-err">{err}</div>}
      </div>
      <Composer onSend={send} disabled={row.readOnly} />
    </div>
  );
}

/* ------------------------------------------------------------ show mode (private chains) with a toggle to chat */
function Show({ data, row, onBack, start }: { data: Data; row: Row; onBack: () => void; start: { mode: "show" | "chat"; top: boolean } }) {
  const { msgs, send, react, err } = useMessages(data, row, sampleShow);
  const [mode, setMode] = useState<"show" | "chat">(start.mode);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [recap, setRecap] = useState<Recap>(row.real ? null : sampleRecap);
  const [people, setPeople] = useState<Person[]>(row.real ? row.people : cast);
  useEffect(() => {
    if (!row.real) return;
    let live = true;
    api<{ episodes: { day: string; title: string | null }[] }>(data, "/api/chains/" + row.id + "/episodes").then((x) => { if (live) setTitles(Object.fromEntries(x.episodes.filter((e) => e.title).map((e) => [e.day, e.title as string]))); }).catch(() => {});
    api<{ recap: { newLines: number; newDrops: number; photos: string[]; people: string[]; previous: { number: number; title: string | null } | null } | null }>(data, "/api/chains/" + row.id + "/recap").then((x) => {
      if (!live || !x.recap) return; const r = x.recap; const who = r.people.map((id) => byId(id).name).slice(0, 3).join(", ");
      setRecap({ title: "previously on…", text: (r.previous ? "ep " + r.previous.number + (r.previous.title ? " · " + r.previous.title : "") + ". " : "") + who + " kept it going. " + r.newDrops + " new drops, " + r.newLines + " new lines since you left.", photos: r.photos });
    }).catch(() => {});
    return () => { live = false; };
  }, [data, row]);
  useEffect(() => { if (row.real) setPeople([...new Set(msgs.map((m) => m.from))].map(byId).concat(row.people).filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i).slice(0, 8)); }, [msgs, row]);
  const first = row.real ? 1 : 4;
  const eps = toEpisodes(msgs, (i, day) => (row.real ? titles[day] || null : sampleTitles[i] || null), first);
  const log = useAutoScroll(mode + msgs.length, start.top && mode === "show");
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const season = row.season || 1;
  return (
    <div className={"cp cp-chat cp-show" + (mode === "chat" ? " is-chatmode" : "")} ref={root}>
      <header className="cp-chat__head cp-show__head">
        <button type="button" className="cp-chat__back" aria-label="Back to chains" onClick={onBack}>{back}</button>
        <div className="cp-show__title"><span className="cp-show__name">{row.name}</span><span className="cp-show__season">season {season} · {row.count || people.length}{row.limit ? "/" + row.limit : ""} in the cast</span></div>
        {row.poster ? <span className="cp-show__poster"><img src={row.poster} alt="" /></span> : <span className="cp-chat__spacer" />}
      </header>
      <div className="cp-toggle" role="tablist" aria-label="View">
        <button type="button" role="tab" aria-selected={mode === "show"} className={mode === "show" ? "is-on" : ""} onClick={() => setMode("show")}>📺 show</button>
        <button type="button" role="tab" aria-selected={mode === "chat"} className={mode === "chat" ? "is-on" : ""} onClick={() => setMode("chat")}>💬 chat</button>
      </div>
      {mode === "show" && (
        <div className="cp-cast" aria-label="Cast">
          <span className="cp-cast__label">cast</span>
          {people.map((p) => <span key={p.id} className="cp-cast__p"><Av p={p} cls="cp-cast__av" /><small>{p.id === ME ? "you" : p.name}</small></span>)}
          <span className="cp-cast__p cp-cast__p--add"><span className="cp-cast__av cp-cast__plus">{plus}</span><small>invite</small></span>
        </div>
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
            <section key={ep.day} className="cp-ep" aria-label={"Episode " + ep.n}>
              <div className="cp-ep__card">
                <span className="cp-ep__n">episode {ep.n}</span>
                <strong className="cp-ep__t">{ep.title}</strong>
                <span className="cp-ep__d">{dayLabel(ep.day)} · {((n) => n + (n === 1 ? " drop" : " drops"))(ep.items.filter((m) => m.img).length)}</span>
              </div>
              <Timeline msgs={ep.items} group onReact={react} />
            </section>
          ))}
          {eps.length === 0 && <div className="cp-next">episode 1 starts with the first drop</div>}
          {eps.length > 0 && <div className="cp-next">{eps[eps.length - 1].day === nyDay(Date.now()) ? "tomorrow is a new episode" : "today's episode starts with the next drop"}</div>}
        </>) : (
          <Timeline msgs={msgs} group onReact={react} />
        )}
        {err && <div className="cp-err">{err}</div>}
      </div>
      <Composer onSend={send} disabled={row.readOnly} />
    </div>
  );
}

/* ------------------------------------------------------------ root */
export function ChainsProto({ env }: { env?: ChainsEnv }) {
  const [data, setData] = useState<Data>({ sample: true });
  const [rows, setRows] = useState<Row[]>(sampleRows);
  const [open, setOpen] = useState<Open[]>(openChains);
  const [active, setActive] = useState<Row | null>(null);
  const [start, setStart] = useState<{ mode: "show" | "chat"; top: boolean }>({ mode: "show", top: false });
  const [orange, setOrange] = useState(false);
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    let q = new URLSearchParams(); try { q = new URLSearchParams(location.search); } catch {}
    const view = q.get("chainview") || "";
    setOrange(q.get("bubble") === "orange"); setEmpty(q.get("chainempty") === "1");
    const forceSample = q.get("chainsample") === "1" || Boolean(view) || q.get("chainempty") === "1";
    if (view === "chat") setActive(sampleRows.find((r) => r.id === "aba") || null);
    if (view === "crew") setActive(sampleRows.find((r) => r.id === "jazz") || null);
    if (view === "show" || view === "showtop" || view === "showchat") { setStart({ mode: view === "showchat" ? "chat" : "show", top: view === "showtop" }); setActive(sampleRows.find((r) => r.id === "detty") || null); }
    if (forceSample || !env?.token || !env.me) return;
    const d: Data = { sample: false, env };
    ME = env.me.id; addP({ id: env.me.id, name: env.me.name, handle: env.me.username || "", av: env.me.avatarUrl });
    Promise.all([api<{ chains: ApiChain[] }>(d, "/api/chains"), api<{ chains: ApiCard[] }>(d, "/api/chains/discover").catch(() => ({ chains: [] as ApiCard[] }))])
      .then(([c, o]) => { setData(d); setRows(c.chains.map(chainRow).sort((x, y) => y.at - x.at)); setOpen(o.chains.filter((x) => !x.isMember).map(cardOpen)); })
      .catch(() => { ME = "me"; /* signed-in API failed: keep the sample so the screen still reads */ });
  }, [env]);
  useEffect(() => {
    const b = document.body; if (active) b.classList.add("cp-chat-open"); else b.classList.remove("cp-chat-open");
    return () => b.classList.remove("cp-chat-open");
  }, [active]);
  const ask = async (id: string) => {
    if (data.sample) { setOpen((o) => o.map((c) => (c.id === id ? { ...c, asked: !c.asked } : c))); return; }
    try { const x = await api<{ chain: { myRequest: string; isMember: boolean; count: number } }>(data, "/api/event-chains/" + id + "/request", { method: "POST" }); setOpen((o) => o.map((c) => (c.id === id ? { ...c, asked: x.chain.myRequest === "requested", member: x.chain.isMember, count: x.chain.count } : c))); } catch { /* full or closed: leave the card */ }
  };
  const close = () => { setActive(null); setStart({ mode: "show", top: false }); };
  if (!active) return <ChainsList data={data} rows={rows} open={open} empty={empty} onOpen={setActive} onAsk={ask} />;
  if (active.kind === "private") return <Show data={data} row={active} onBack={close} start={start} />;
  if (active.kind === "direct" || active.kind === "line") return <Conversation data={data} row={active} onBack={close} orange={orange} />;
  return <GroupChat data={data} row={active} onBack={close} seed={active.real ? [] : crewConvo} />;
}
