"use client";
/**
 * Chains prototype (branch chains-proto-imessage, local only, never deployed).
 * ?chainproto=1 turns on: a livelier Chains list, an iMessage-style conversation, and "show mode" for private chains
 * (cast row, season, episodes with title cards, Previously on..., live audience reactions).
 * With ?chainproto=1 the room uses sample data so the screens can be reviewed without touching real chains.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { lineFallbackAv } from "./avatar";

export function chainProtoOn(): boolean {
  try { return /[?&]chainproto=1/.test(location.search); } catch { return false; }
}

type Person = { id: string; name: string; handle: string; av: string | null };
type Kind = "direct" | "private" | "crew" | "line";
type Row = {
  id: string; kind: Kind; name: string; handle?: string; people: Person[]; count?: number; limit?: number;
  last: string; lastBy?: string; at: number; unread: number; fresh?: boolean; typing?: boolean; poster?: string; episode?: string; pinned?: boolean; folder?: "primary" | "general" | "requests";
};
type Msg = { id: string; from: string; body?: string; img?: string; video?: boolean; at: number; reactions?: Record<string, number>; mine?: Record<string, boolean> };
type Episode = { n: number; title: string; day: string; items: Msg[] };

const M = 60000, H = 60 * M, D = 24 * H;
const NOW = Date.now();
const me: Person = { id: "me", name: "nana aba", handle: "nanaaba", av: "/line/avatars/proto-nanaaba.jpg" };
const aba: Person = { id: "aba", name: "nana aba", handle: "aba", av: null };
const amara: Person = { id: "amara", name: "amara", handle: "amara", av: "/line/avatars/thedettyrave.jpg" };
const theo: Person = { id: "theo", name: "theo", handle: "theo", av: "/line/avatars/kithtreats.jpg" };
const lina: Person = { id: "lina", name: "lina", handle: "lina", av: "/line/avatars/pianopeopleofficial.jpg" };
const kofi: Person = { id: "kofi", name: "kofi", handle: "kofi", av: "/line/avatars/madeinjozi.sa.jpg" };
const zoe: Person = { id: "zoe", name: "zoe", handle: "zoe", av: "/line/avatars/dettydecfest.jpg" };

const rows: Row[] = [
  { id: "detty", kind: "private", name: "detty december diaries", people: [me, amara, theo, lina], count: 4, limit: 8, last: "ep 6 · the afterparty 🪩", lastBy: "amara", at: NOW - 4 * M, unread: 3, fresh: true, poster: "/line/seed/seed-ev-detty-dec-boston.jpg", episode: "ep 6", pinned: true, folder: "primary" },
  { id: "jazz", kind: "crew", name: "jazzwrld crew", people: [theo, lina, kofi], count: 3, limit: 8, last: "doors at 8, meet by the side entrance", lastBy: "theo", at: NOW - 18 * M, unread: 1, poster: "/line/seed/featured-afrofuture.jpg", folder: "primary" },
  { id: "aba", kind: "direct", name: "nana aba", handle: "aba", people: [aba], last: "Hi", at: NOW - 1 * M, unread: 0, folder: "primary" },
  { id: "fits", kind: "private", name: "fits of the week", people: [me, zoe, kofi], count: 3, limit: 4, last: "ep 3 · the coat debate", lastBy: "zoe", at: NOW - 5 * H, unread: 0, poster: "/line/seed/seed-kith-kithmas-mms.jpg", episode: "ep 3", typing: true, folder: "primary" },
  { id: "nye", kind: "crew", name: "nye at fabric", people: [amara, zoe, theo, kofi, lina], count: 6, limit: 12, last: "same people again? 👀", lastBy: "lina", at: NOW - 9 * H, unread: 0, poster: "/line/seed/seed-ev-fabric-nye.jpg", folder: "primary" },
  { id: "kofi", kind: "direct", name: "kofi", handle: "kofi", people: [kofi], last: "you: sent the pics", at: NOW - 26 * H, unread: 0, folder: "primary" },
  { id: "seal1", kind: "line", name: "the set from last time", people: [theo], last: "3 seals · wait for the drop", at: NOW - 2 * D, unread: 0, folder: "general" },
  { id: "req1", kind: "direct", name: "zoe", handle: "zoe", people: [zoe], last: "wants to start a chain", at: NOW - 3 * H, unread: 1, folder: "requests" },
];

const openChains = [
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

const cast: Person[] = [me, amara, theo, lina];
const episodes: Episode[] = [
  { n: 4, day: "fri dec 11", title: "the pregame", items: [
    { id: "e4a", from: "amara", img: "/line/seed/featured-kaicollective.jpg", at: NOW - 5 * D - 6 * H, reactions: { "🔥": 3, "😍": 2 } },
    { id: "e4b", from: "theo", body: "who let amara pick the playlist", at: NOW - 5 * D - 6 * H + 4 * M },
    { id: "e4c", from: "me", body: "it's giving opening credits", at: NOW - 5 * D - 6 * H + 6 * M, reactions: { "😂": 2 } },
  ] },
  { n: 5, day: "sat dec 12", title: "lost in boston", items: [
    { id: "e5a", from: "lina", video: true, img: "/line/seed/seed-landbar-tanaka-open.jpg", at: NOW - 4 * D - 3 * H, reactions: { "😂": 4 } },
    { id: "e5b", from: "theo", body: "we took the wrong train twice", at: NOW - 4 * D - 3 * H + 9 * M },
    { id: "e5c", from: "amara", body: "worth it", at: NOW - 4 * D - 2 * H },
  ] },
  { n: 6, day: "today", title: "the afterparty", items: [
    { id: "e6a", from: "amara", img: "/line/seed/seed-ev-detty-dec-boston.jpg", at: NOW - 40 * M, reactions: { "🔥": 5, "🪩": 3 } },
    { id: "e6b", from: "lina", body: "ep 6 is already better than ep 5", at: NOW - 36 * M },
    { id: "e6c", from: "theo", img: "/line/seed/featured-thedettyrave.jpg", at: NOW - 12 * M, reactions: { "😍": 2 } },
    { id: "e6d", from: "amara", body: "the afterparty 🪩", at: NOW - 4 * M },
  ] },
];

const byId = (id: string) => [me, aba, amara, theo, lina, kofi, zoe].find((p) => p.id === id) || me;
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

/* ------------------------------------------------------------ list */
function ChainsList({ onOpen }: { onOpen: (r: Row) => void }) {
  const [tab, setTab] = useState<"primary" | "general" | "requests">("primary");
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState<Record<string, boolean>>({});
  const [empty, setEmpty] = useState(false);
  useEffect(() => { try { setEmpty(/[?&]chainempty=1/.test(location.search)); } catch {} }, []);
  const list = (empty ? [] : rows).filter((r) => (r.folder || "primary") === tab && (!q || (r.name + " " + (r.last || "")).toLowerCase().includes(q.toLowerCase())));
  const pinned = rows.filter((r) => r.pinned || r.fresh || r.unread > 0 || r.typing).slice(0, 6);
  const reqN = rows.filter((r) => r.folder === "requests").length;
  return (
    <div className="cp cp-list">
      <header className="cp-list__head">
        <h1 className="cp-list__title">chains</h1>
        <button type="button" className="cp-new" aria-label="New chain">{plus}<span>new chain</span></button>
      </header>
      <label className="cp-search">{search}<input type="search" placeholder="search chains" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search chains" /></label>
      {!empty && (
        <div className="cp-pins" aria-label="Active chains">
          <button type="button" className="cp-pin cp-pin--start" aria-label="Start a chain"><span className="cp-pin__ring cp-pin__ring--dash">{plus}</span><span className="cp-pin__name">start</span></button>
          {pinned.map((r) => (
            <button key={r.id} type="button" className="cp-pin" onClick={() => onOpen(r)}>
              <span className={"cp-pin__ring" + (r.unread || r.fresh ? " is-live" : "")}>
                {r.kind === "private" && r.poster ? <img className="cp-pin__poster" src={r.poster} alt="" /> : r.people.length > 1 ? <Stack people={r.people} /> : <Av p={r.people[0]} cls="cp-pin__av" />}
                {r.kind === "private" && <span className="cp-pin__ep">{r.episode}</span>}
                {r.typing && <span className="cp-pin__typing" aria-label="typing"><i /><i /><i /></span>}
              </span>
              <span className="cp-pin__name">{r.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="cp-tabs" role="tablist" aria-label="Chain folders">
        {([["primary", "primary"], ["general", "general"], ["requests", "requests"]] as const).map(([id, l]) => (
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
          <h2>no chains yet</h2>
          <p>start one, pick who can ask, set the limit. your people tap in.</p>
          <button type="button" className="cp-cta">{plus} start a chain</button>
        </div>
      ) : (
        <ul className="cp-rows">
          {list.map((r) => (
            <li key={r.id}>
              <button type="button" className={"cp-row" + (r.unread ? " is-unread" : "")} onClick={() => onOpen(r)}>
                <span className="cp-row__lead">
                  {r.unread ? <span className="cp-dot" aria-label={r.unread + " unread"} /> : null}
                  {r.kind === "private" && r.poster ? <span className="cp-poster"><img src={r.poster} alt="" /><span className="cp-poster__ep">{r.episode}</span></span>
                    : r.people.length > 1 || r.kind === "crew" ? <Stack people={r.people} /> : <Av p={r.people[0]} cls="cp-row__av" />}
                </span>
                <span className="cp-row__body">
                  <span className="cp-row__top">
                    <span className="cp-row__name">{r.name}{r.kind === "private" && <span className="cp-kind cp-kind--show">show</span>}{r.kind === "crew" && <span className="cp-kind">crew</span>}{r.kind === "line" && <span className="cp-kind">lines</span>}</span>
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
      <section className="cp-open" aria-label="Open chains to join">
        <div className="cp-open__head"><h2>open chains</h2><span>ask to join · the creator approves</span></div>
        <div className="cp-open__rail">
          {openChains.map((c) => { const full = c.count >= c.limit; const on = asked[c.id]; return (
            <article key={c.id} className="cp-card">
              <div className="cp-card__img"><img src={c.img} alt="" /><span className="cp-card__count">{c.count}/{c.limit}</span></div>
              <div className="cp-card__body">
                <strong>{c.name}</strong>
                <small>{c.by} started · {c.when}</small>
                <span className="cp-card__faces"><Stack people={[amara, theo, lina]} /><span>{c.privacy}</span></span>
                <button type="button" className={"cp-card__ask" + (on ? " is-sent" : "")} disabled={full} onClick={() => setAsked((a) => ({ ...a, [c.id]: !a[c.id] }))}>{full ? "full" : on ? "requested" : "ask to join"}</button>
              </div>
            </article>); })}
        </div>
      </section>
    </div>
  );
}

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

function Bubble({ m, group, prevSame, nextSame, showName, onReact }: { m: Msg; group: boolean; prevSame: boolean; nextSame: boolean; showName: boolean; onReact?: (id: string, e: string) => void }) {
  const mine = m.from === "me";
  const [pick, setPick] = useState(false);
  const rx = Object.entries(m.reactions || {}).filter(([, n]) => n > 0);
  return (
    <div className={"cp-msg" + (mine ? " is-mine" : "") + (prevSame ? " is-cont" : "") + (nextSame ? " is-more" : "") + (group ? " is-group" : "")}>
      {group && !mine && <span className="cp-msg__av">{!nextSame ? <Av p={byId(m.from)} /> : null}</span>}
      <div className="cp-msg__col">
        {group && !mine && !prevSame && showName && <span className="cp-msg__name">{byId(m.from).name}</span>}
        <div className={"cp-bubble" + (mine ? " is-mine" : "") + (m.img ? " is-media" : "")} onDoubleClick={() => onReact?.(m.id, "❤️")} onClick={() => group && setPick((v) => !v)}>
          {m.img && <span className="cp-media"><img src={m.img} alt="" />{m.video && <span className="cp-media__play">{play}</span>}</span>}
          {m.body}
          {rx.length > 0 && <span className="cp-rx">{rx.map(([e, n]) => <span key={e} className={"cp-rx__chip" + (m.mine?.[e] ? " is-mine" : "")}>{e}{group && n > 1 ? <b>{n}</b> : null}</span>)}</span>}
        </div>
        {group && pick && onReact && <span className={"cp-react" + (mine ? " is-mine" : "")}>{["❤️", "😂", "🔥", "😍", "🪩"].map((e) => <button key={e} type="button" aria-label={"React " + e} onClick={(ev) => { ev.stopPropagation(); onReact(m.id, e); setPick(false); }}>{e}</button>)}</span>}
      </div>
    </div>
  );
}

function Timeline({ msgs, group, onReact }: { msgs: Msg[]; group: boolean; onReact?: (id: string, e: string) => void }) {
  return <>{msgs.map((m, i) => {
    const prev = msgs[i - 1], next = msgs[i + 1];
    const gap = !prev || m.at - prev.at > 60 * M;
    const prevSame = Boolean(prev && prev.from === m.from && !gap);
    const nextSame = Boolean(next && next.from === m.from && next.at - m.at <= 60 * M);
    return <div key={m.id} className="cp-tl">{gap && <div className="cp-stamp">{stamp(m.at)}</div>}<Bubble m={m} group={group} prevSame={prevSame} nextSame={nextSame} showName onReact={onReact} /></div>;
  })}</>;
}

function useAutoScroll(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [dep]);
  return ref;
}

function Conversation({ row, onBack, orange }: { row: Row; onBack: () => void; orange: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>(convo);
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
        <div className="cp-delivered">delivered</div>
      </div>
      <Composer onSend={(t) => setMsgs((m) => [...m, { id: "n" + Date.now(), from: "me", body: t, at: Date.now() }])} />
    </div>
  );
}

/* ------------------------------------------------------------ show mode (private chains) */
function Show({ row, onBack }: { row: Row; onBack: () => void }) {
  const [eps, setEps] = useState<Episode[]>(episodes);
  const [away, setAway] = useState(true);
  const log = useAutoScroll(eps.length);
  const root = useRef<HTMLDivElement>(null);
  useKeyboardInset(root);
  const react = (id: string, e: string) => setEps((all) => all.map((ep) => ({ ...ep, items: ep.items.map((m) => { if (m.id !== id) return m; const had = m.mine?.[e]; return { ...m, reactions: { ...(m.reactions || {}), [e]: Math.max(0, ((m.reactions || {})[e] || 0) + (had ? -1 : 1)) }, mine: { ...(m.mine || {}), [e]: !had } }; }) })));
  const send = (t: string) => setEps((all) => all.map((ep, i) => (i === all.length - 1 ? { ...ep, items: [...ep.items, { id: "n" + Date.now(), from: "me", body: t, at: Date.now() }] } : ep)));
  return (
    <div className="cp cp-chat cp-show" ref={root}>
      <header className="cp-chat__head cp-show__head">
        <button type="button" className="cp-chat__back" aria-label="Back to chains" onClick={onBack}>{back}</button>
        <div className="cp-show__title"><span className="cp-show__name">{row.name}</span><span className="cp-show__season">season 1 · {row.count}/{row.limit} in the cast</span></div>
        <span className="cp-show__poster"><img src={row.poster} alt="" /></span>
      </header>
      <div className="cp-cast" aria-label="Cast">
        <span className="cp-cast__label">cast</span>
        {cast.map((p) => <span key={p.id} className="cp-cast__p"><Av p={p} cls="cp-cast__av" /><small>{p.id === "me" ? "you" : p.name}</small></span>)}
        <span className="cp-cast__p cp-cast__p--add"><span className="cp-cast__av cp-cast__plus">{plus}</span><small>invite</small></span>
      </div>
      <div className="cp-chat__log" ref={log} role="log">
        {away && (
          <button type="button" className="cp-prev" onClick={() => setAway(false)} aria-label="Previously on, dismiss">
            <span className="cp-prev__k">previously on…</span>
            <span className="cp-prev__strip">
              <img src="/line/seed/featured-kaicollective.jpg" alt="" /><img src="/line/seed/seed-landbar-tanaka-open.jpg" alt="" /><img src="/line/seed/seed-ev-detty-dec-boston.jpg" alt="" />
            </span>
            <span className="cp-prev__t">ep 5 · lost in boston. theo took the wrong train twice, lina filmed all of it. 3 new drops since you left.</span>
          </button>
        )}
        {eps.map((ep) => (
          <section key={ep.n} className="cp-ep" aria-label={"Episode " + ep.n}>
            <div className="cp-ep__card">
              <span className="cp-ep__n">episode {ep.n}</span>
              <strong className="cp-ep__t">{ep.title}</strong>
              <span className="cp-ep__d">{ep.day} · {ep.items.filter((m) => m.img).length} drops</span>
            </div>
            <Timeline msgs={ep.items} group onReact={react} />
          </section>
        ))}
        <div className="cp-next">next episode starts with the next photo or video drop</div>
      </div>
      <Composer onSend={send} />
    </div>
  );
}

export function ChainsProto() {
  const [open, setOpen] = useState<Row | null>(null);
  const [orange, setOrange] = useState(false);
  useEffect(() => {
    let view = ""; try { const q = new URLSearchParams(location.search); view = q.get("chainview") || ""; setOrange(q.get("bubble") === "orange"); } catch {}
    if (view === "chat") setOpen(rows.find((r) => r.id === "aba") || null);
    if (view === "show") setOpen(rows.find((r) => r.id === "detty") || null);
    if (view === "crew") setOpen(rows.find((r) => r.id === "jazz") || null);
  }, []);
  useEffect(() => {
    const b = document.body; if (open) b.classList.add("cp-chat-open"); else b.classList.remove("cp-chat-open");
    return () => b.classList.remove("cp-chat-open");
  }, [open]);
  if (!open) return <ChainsList onOpen={setOpen} />;
  if (open.kind === "private") return <Show row={open} onBack={() => setOpen(null)} />;
  return <Conversation row={open} onBack={() => setOpen(null)} orange={orange} />;
}
