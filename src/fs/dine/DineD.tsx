"use client";
/* Direction D (black, Netflix-style): full-bleed bright hero with a muted looping trailer, Top 10, horizontal rows of portrait tiles that expand in place
   (wider, a bit taller) into a swipeable gallery of videos and images, and the warm 4-up strip. Tap an expanded tile (or its open button) for the Reels-style full-screen view.
   Content comes from public/dine/d/items.json, built offline from official sources only (see /workspace/dine-content/build_d.py). Media is the wrapper; the glass title pill sits on it. No blur anywhere. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ic, Poster } from "./parts";
import { decode, kindLabel, posterUrl, whenWord, ROW_LABEL, type DEv, type Kind, type Pick } from "./curate";
import { Top10Detail } from "./Top10Detail";
import { Trailer, useRowView, useSticky, warmYouTube } from "./Trailer";
import { useSound, useSoundOwner } from "./sound";
import { InboxSheet, PlanButtons, PlanSheet, type SheetReq } from "./PlanSheet";
import { DINE_SIGNIN_EVENT, usePlans } from "./plan";
import type { LineEnv } from "../nana-line";
import { Viewer } from "./Viewer";
import { SportRowView, useSports, VsSplit, type VsTeam } from "./Sports";
import { DropRow } from "./DropRows";
import { TournamentRow, useTournaments } from "./Tournaments";
import type { DirProps } from "./DineScreen";
import type { DineState } from "./parts";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
type Item = { mp4?: string | null; id: string; feed: boolean; row: string; kind: Kind; title: string; start: string | null; place: string; host: string; school: string; snippet: string; url: string | null; tier: "photo" | "poster"; top?: number | null; nodate?: boolean; video?: string | null; vids?: string[] | null; vstart?: number | null; xs?: number | null; tix?: string | null; when?: string | null; pick?: [string, string] | null; cta?: string | null; dateonly?: boolean; mode?: "go" | "watch" | null; airs?: string | null; vs?: { a: VsTeam; b: VsTeam } | null; until?: string | null };

/* Dec 17: the "This vs this: college hoops" and "Sports" rows are gone from the feed (Jesse: the Top 10 sports section covers them). Their items stay in
   items.json so plan / reminder links and the hero rotation that point at them keep working. */
const ROWS: { row: string; title: string }[] = [
  { row: "premieres", title: "Premieres" }, { row: "festivals", title: "Festivals" }, { row: "detty", title: "Detty December: Lagos + Accra" },
  { row: "bignights", title: "Big nights" }, { row: "instore", title: "Pull up: in store & on campus" }, { row: "drops", title: "Drops" }, { row: "runways", title: "Runways" }, { row: "world", title: "Around the world" }, { row: "STRIP", title: "Warm picks" }, { row: "onsale", title: "On sale now" }, { row: "popups", title: "Pop-ups" },
  { row: "line", title: "On the Line" }, { row: "wine", title: "Wine" }, { row: "campus", title: "On campus this week" },
];
const HERO = ["line-avengers", "vs-sc-texas-w", "award-golden-globes-2027", "world-nba-paris-2027", "detty-flytime-fest", "prem-dune-3", "nfl-xmas-netflix", "prem-harry-potter", "prem-children-blood-bone", "tv-blue-eye-samurai-s2", "cfp-title-2027", "prem-jumanji", "prem-cliff-booth"];
const STRIP = ["line-rhode-holidays", "pop-loveshackfancy", "wine-hillwood", "line-kai-collective", "line-land-bar", "pop-glossier-meltdown", "line-ci-siamo", "line-topicals"];

function useItems(events: DEv[], now: number) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => { let live = true; fetch(BASE + "/dine/d/items.json").then((r) => r.json()).then((d: Item[]) => live && setItems(d)).catch(() => {}); return () => { live = false; }; }, []);
  return useMemo<Pick[]>(() => {
    const byId = new Map(events.map((e) => [e.id, e] as const));
    const out: Pick[] = [];
    for (const it of items) {
      const t = it.start ? Date.parse(it.start) : 0;
      const until = it.until ? Date.parse(it.until) : NaN;
      if (it.start && t < now - 3 * 36e5 && !(Number.isFinite(until) && until > now)) continue; // already over, unless an ongoing run is still open
      const real = it.feed ? byId.get(it.id) : undefined;
      if (it.feed && !real) continue;
      const tags = [...(real?.tags || []), ...(it.feed ? [] : ["synthetic"])];
      const extra = { mp4: it.mp4, video: it.vids?.[0] || it.video, vids: it.vids, vstart: it.vstart, xs: it.xs, tix: it.tix, when: it.when, pick: it.pick, cta: it.cta, dateonly: it.dateonly, vs: it.vs, mode: it.mode, airs: it.airs, until: it.until, rsvp: (it as Item & { rsvp?: string | null }).rsvp, linkLabel: (it as Item & { linkLabel?: string | null }).linkLabel, status: (it as Item & { status?: string | null }).status, brand: (it as Item & { brand?: string | null }).brand };
      const ev: DEv = real ? { ...real, imageUrl: BASE + "/dine/d/p/" + it.id + ".jpg", tags, ...extra } : {
        ...extra,
        id: it.id, title: it.title, school: it.school, start: it.start || new Date(now).toISOString(), end: null, allDay: false, location: it.place,
        category: it.row, snippet: it.snippet || "", url: it.url, img: null, own: false, tags, imageUrl: BASE + "/dine/d/p/" + it.id + ".jpg",
      };
      out.push({ ev, t: t || now, kind: it.kind, title: it.title, venue: it.place, host: it.host, score: 0, row: it.row, top: it.top ?? undefined, nodate: it.nodate, tier: it.tier });
    }
    return out;
  }, [items, events, now]);
}

const Sound = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4v-5Z" fill="currentColor" /><path d="M16 9a4.2 4.2 0 0 1 0 6M18.4 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const Mute = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4v-5Z" fill="currentColor" /><path d="m16 9.5 4.5 5m0-5-4.5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" /></svg>;
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/* Primary action by item type: tickets link out, undated brand items link to the official page, everything else is Tap in. */
function Primary({ p, d, cls }: { p: Pick; d: DineState; cls: string }) {
  const ev = p.ev, done = d.isIn(ev);
  if (ev.tix) return <a className={cls} href={ev.tix} target="_blank" rel="noopener noreferrer" onClick={stop}><span>Get tickets</span>{Ic.out}</a>;
  if (p.nodate) return ev.url && ev.cta ? <a className={cls} href={ev.url} target="_blank" rel="noopener noreferrer" onClick={stop}><span>{ev.cta}</span>{Ic.out}</a> : null;
  return <button type="button" className={cls + (done ? " done" : "")} aria-pressed={done} onClick={(e) => { stop(e); if (done) d.unreserve(ev); else d.reserve(ev); }}>{done ? <>{Ic.check}<span>{"You\u2019re in"}</span></> : <span>Tap in</span>}</button>;
}

function Hero({ set, now, d, header, open, covered, onSheet, onInbox }: { set: Pick[]; now: number; d: DineState; header: React.ReactNode; open: (i: number) => void; covered: boolean; onSheet: (r: SheetReq) => void; onInbox: () => void }) {
  const { unseen } = usePlans();
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [soundOn, toggleSound] = useSound();
  const sec = useRef<HTMLElement>(null);
  const [offscreen, setOff] = useState(false);
  /* Netflix style: the hero is heard while it is on screen, until the speaker is tapped to X; a card that starts playing lower down takes the sound over. */
  const heroOwns = useSoundOwner("hero", !offscreen && !covered);
  const muted = !heroOwns;
  useEffect(() => { warmYouTube(); }, []);
  useEffect(() => {
    const el = sec.current; if (!el) return;
    const io = new IntersectionObserver((es) => { for (const e of es) setOff(e.intersectionRatio < 0.35); }, { threshold: [0, 0.35, 0.6] });
    io.observe(el); return () => io.disconnect();
  }, [set.length]);
  const been = useRef(new Set<number>());
  const onScroll = useCallback(() => { const el = ref.current; if (el) setI(Math.round(el.scrollLeft / el.clientWidth)); }, []);
  if (!set.length) return <div className="dh-bar dh-bar--solid">{header}</div>;
  const cur = set[i] || set[0];
  // slides already loaded keep their <video> mounted (paused) so swiping back is instant
  for (const k of [i - 1, i, i + 1]) if (k >= 0) been.current.add(k);
  return (
    <section className="dh" aria-label="Featured" ref={sec} data-covered={covered ? "1" : undefined}>
      <div className="dh-scroll" ref={ref} onScroll={onScroll}>
        {set.map((p, n) => {
          const rem = d.isReminded(p.ev);
          return (
            <div className={"dh-slide" + (p.ev.vs ? " dh-slide--vs" : "")} key={p.ev.id} onClick={() => open(n)} role="button" tabIndex={0} aria-label={p.title} onKeyDown={(e) => { if (e.key === "Enter") open(n); }}>
              <Poster ev={p.ev} className="dh-img" />
              {p.ev.vs && Math.abs(n - i) <= 1 && <VsSplit a={p.ev.vs.a} b={p.ev.vs.b} active={n === i} muted={muted} paused={n !== i || offscreen || covered} />}
              {!p.ev.vs && p.ev.video && (Math.abs(n - i) <= 1 || (Boolean(p.ev.mp4) && been.current.has(n))) && <Trailer id={p.ev.mp4 || p.ev.video} muted={muted} start={p.ev.mp4 ? 0 : p.ev.vstart ?? 32} role={n === i ? "active" : "preload"} paused={n === i && (offscreen || covered)} />}
              <div className="dh-shade" aria-hidden />
              <div className="dh-copy">
                <small>{[whenWord(p, now), ROW_LABEL[p.row || ""] || kindLabel(p.kind)].filter(Boolean).join(" \u00b7 ")}</small>
                <h1>{p.title}</h1>
                {p.ev.snippet && <p>{p.ev.snippet}</p>}
                <div className="dh-ctas">
                  {p.ev.tix && !p.ev.video ? <Primary p={p} d={d} cls="dh-btn" /> : <PlanButtons p={p} cls="dh-btn" ghost="dh-btn ghost" stop={stop} onSheet={onSheet} />}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="dh-bar">{header}</div>
      <button type="button" className={"dh-inbox" + (cur.ev.video ? "" : " solo")} aria-label={unseen ? "Reminders, " + unseen + " new" : "Reminders"} onClick={onInbox}>{Ic.bell(false)}{unseen > 0 && <i className="dh-inbox-dot">{unseen}</i>}</button>
      {cur.ev.video && <button type="button" className="dh-mute" data-sound-toggle aria-label={soundOn ? "Mute" : "Unmute"} aria-pressed={soundOn} onClick={(e) => { e.stopPropagation(); toggleSound(); }}>{soundOn ? Sound : Mute}</button>}
      <div className="dh-dots" aria-hidden>{set.map((p, n) => <i key={p.ev.id} className={n === i ? "on" : ""} />)}</div>
    </section>
  );
}

const Num = ({ n }: { n: number }) => {
  const w = n >= 10 ? 150 : 84;
  return (
    <svg className="dd-num" viewBox={"0 0 " + w + " 130"} width={w * 0.9} height={130 * 0.9} aria-hidden>
      <text x={w / 2} y="118" textAnchor="middle" fontSize="150" fontWeight="800" letterSpacing={n >= 10 ? "-10" : "0"}>{n}</text>
    </svg>
  );
};
/* "Top 10 this week": ranked events (Jesse, Dec 17: "I like the numbers and a clean look at a trailer or teaser of whatever is popping... The distance
   between 1 and 2 should be healthy like we have now." / "No film credit style. Because it is a rate on events.").
   Same outline numerals and spacing as before; each card now plays the item's official trailer or teaser, clean (no text on it). The event name
   and date sit under the card ("Date TBA" when unconfirmed). One card plays at a time (the one scrolled to), Netflix-style sound (sound.ts).
   Tapping opens Top10Detail: date, where it airs or shows, the verified source, Pull up / Tap in / Remind. Monochrome, no blur. */
const shortDate = (p: Pick) => {
  if (p.nodate || !p.ev.start) return p.ev.when || "Date TBA";
  const t = Date.parse(p.ev.start);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(new Date(t));
  if (p.ev.dateonly || p.kind === "film") return day;
  return day + " · " + new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(new Date(t)).replace(":00", "");
};
function TopCard({ p, n, active, near, covered, onOpen }: { p: Pick; n: number; active: boolean; near: boolean; covered: boolean; onOpen: () => void }) {
  const vid = p.ev.mp4 || p.ev.video;
  const own = useSoundOwner("top:" + p.ev.id, Boolean(vid) && active && !covered);
  const [live, setLive] = useState(false);
  const mount = useSticky(near, Boolean(p.ev.mp4));
  return (
    <li className={live ? "live" : undefined}>
      <Num n={n + 1} />
      <div className="dd-topcol">
        <button type="button" className="dd-topposter dd-toptrailer" onClick={onOpen} aria-label={(n + 1) + ". " + p.title + ", " + shortDate(p) + ". Open details"}>
          <Poster ev={p.ev} size="p" />
          {vid && mount && <Trailer id={vid} muted={!own} start={p.ev.mp4 ? 0 : p.ev.vstart ?? 32} role={active ? "active" : "preload"} paused={covered} onLive={setLive} />}
        </button>
        <span className="dd-toplabel"><b>{p.title}</b><small>{shortDate(p)}</small></span>
      </div>
    </li>
  );
}
function TopTen({ set, now, d, covered, onSheet }: { set: Pick[]; now: number; d: DineState; covered: boolean; onSheet: (r: SheetReq) => void }) {
  const sc = useRef<HTMLOListElement>(null);
  const sec = useRef<HTMLElement>(null);
  const [i, setI] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const view = useRowView(sec, 0.5, set.length);
  const seen = view.seen;
  const onScroll = useCallback(() => {
    const el = sc.current; if (!el) return;
    const kids = Array.from(el.children) as HTMLElement[];
    let best = 0, bd = Infinity;
    kids.forEach((k, j) => { const d = Math.abs(k.offsetLeft - el.offsetLeft - el.scrollLeft - 16); if (d < bd) { bd = d; best = j; } });
    setI(best);
  }, []);
  if (!set.length) return null;
  const hold = covered || open !== null;
  const cur = open !== null ? set[open] : null;
  return (
    <section className="dd-top" aria-label="Top 10" ref={sec}>
      <h2 className="dd-h">Top 10 this week</h2>
      <ol className="dd-toprow" ref={sc} onScroll={onScroll}>
        {set.map((p, n) => <TopCard key={p.ev.id} p={p} n={n} active={seen && n === i} near={view.seen ? Math.abs(n - i) <= 2 : view.near && n === i} covered={hold} onOpen={() => setOpen(n)} />)}
      </ol>
      {cur && open !== null && (
        <Top10Detail
          item={{
            key: "top:" + cur.ev.id, rank: open + 1, kicker: "Top 10 this week", title: cur.title,
            stats: ([["WHEN", cur.nodate || !cur.ev.start ? cur.ev.when || "Date TBA" : whenWord(cur, now)], ["WHERE", cur.venue], ["FROM", cur.host && cur.host !== "The Line" ? cur.host : ""]] as [string, string][]).filter(([, v]) => Boolean(v)),
            vid: cur.ev.mp4 || cur.ev.video, start: cur.ev.vstart ?? 32, still: posterUrl(cur.ev, "h"),
            note: cur.ev.snippet ? decode(cur.ev.snippet) : null,
            source: cur.ev.url ? { label: new URL(cur.ev.url).hostname.replace(/^www\./, ""), url: cur.ev.url } : null,
          }}
          onClose={() => setOpen(null)}
          actions={cur.ev.tix && !cur.ev.video ? <Primary p={cur} d={d} cls="tdx-btn" /> : <PlanButtons p={cur} cls="tdx-btn" ghost="tdx-btn ghost" stop={stop} onSheet={onSheet} />}
        />
      )}
    </section>
  );
}

/* Glass title pill: translucent white, hairline border, top highlight, no backdrop-filter. */
const Pill = ({ t }: { t: string }) => <><span className="dr-pill">{t}</span><i className="dr-dots" aria-hidden>{"\u00b7\u00b7\u00b7"}</i></>;

type Slide = { k: "v"; id: string } | { k: "i"; src: string };
function slidesOf(p: Pick): Slide[] {
  const ev = p.ev, out: Slide[] = [];
  for (const v of ev.vids || (ev.video ? [ev.video] : [])) out.push({ k: "v", id: v });
  const n = ev.xs || 0;
  for (let k = 0; k < n; k++) out.push({ k: "i", src: BASE + "/dine/d/l/" + ev.id + "-" + k + ".jpg" });
  return out;
}

function Tile({ p, on, toggle, openFull, now, covered }: { p: Pick; on: boolean; toggle: () => void; openFull: () => void; now: number; covered: boolean }) {
  const slides = useMemo(() => (on ? slidesOf(p) : []), [on, p]);
  const [k, setK] = useState(0);
  const sc = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!on) setK(0); }, [on]);
  return (
    <div className={"dr-t" + (on ? " on" : "")} role="group" aria-label={p.title} aria-expanded={on}>
      <div className="dr-media" onClick={on ? openFull : toggle} role="button" tabIndex={0} aria-label={on ? "Open " + p.title : "Expand " + p.title} onKeyDown={(e) => { if (e.key === "Enter") (on ? openFull : toggle)(); }}>
        {!on && <Poster ev={p.ev} size="p" />}
        {on && (
          <div className="dr-slides" ref={sc} onScroll={() => { const el = sc.current; if (el) setK(Math.round(el.scrollLeft / el.clientWidth)); }}>
            {slides.length === 0 && <div className="dr-slide"><Poster ev={p.ev} size="h" /></div>}
            {slides.map((s, n) => (
              <div className="dr-slide" key={n}>
                {s.k === "v" ? (<><Poster ev={p.ev} size="p" />{Math.abs(n - k) <= 1 && s.k === "v" && <Trailer id={s.id} muted start={p.ev.vstart ?? 32} role={n === k ? "active" : "preload"} paused={covered} />}</>) : <img src={s.src} alt="" decoding="async" />}
              </div>
            ))}
          </div>
        )}
        <Pill t={p.title} />
      </div>
      {on && (
        <>
          <button type="button" className="dr-btn dr-open" aria-label={"Open " + p.title} onClick={openFull}>{Ic.out}</button>
          <button type="button" className="dr-btn dr-x" aria-label="Close" onClick={toggle}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg></button>
          {slides.length > 1 && <div className="dr-pager" aria-hidden>{slides.map((_, n) => <i key={n} className={n === k ? "on" : ""} />)}</div>}
          <span className="dr-when">{p.nodate ? p.ev.when || "" : whenWord(p, now)}</span>
        </>
      )}
    </div>
  );
}

function Row({ title, set, now, open, covered }: { title: string; set: Pick[]; now: number; open: (i: number) => void; covered: boolean }) {
  const [ex, setEx] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  if (!set.length) return null;
  const toggle = (p: Pick) => () => {
    const on = ex === p.ev.id; setEx(on ? null : p.ev.id);
    if (!on) setTimeout(() => { const el = scroller.current?.querySelector<HTMLElement>('[aria-label="' + p.title.replace(/"/g, '') + '"]'); if (el && scroller.current) scroller.current.scrollTo({ left: Math.max(0, el.offsetLeft - 16), behavior: "smooth" }); }, 40);
  };
  return (
    <section className="dd-row" aria-label={title}>
      <h2 className="dd-h">{title}</h2>
      <div className="dd-rowscroll" ref={scroller}>
        {set.map((p, n) => <Tile key={p.ev.id} p={p} on={ex === p.ev.id} toggle={toggle(p)} openFull={() => open(n)} now={now} covered={covered} />)}
      </div>
    </section>
  );
}

/* Warm 4-up: four tall tiles per page, thin gaps, rounded outer corners; swipe to page in fours. */
function Strip({ title, set, open }: { title: string; set: Pick[]; open: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pg, setPg] = useState(0);
  const pages = Math.floor(set.length / 4);
  if (pages < 1) return null;
  return (
    <section className="ds" aria-label={title}>
      <h2 className="dd-h">{title}</h2>
      <div className="ds-scroll" ref={ref} onScroll={() => { const el = ref.current; if (el) setPg(Math.round(el.scrollLeft / el.clientWidth)); }}>
        {Array.from({ length: pages }, (_, g) => (
          <div className="ds-page" key={g}>
            {set.slice(g * 4, g * 4 + 4).map((p, n) => (
              <button type="button" className="ds-t" key={p.ev.id} onClick={() => open(g * 4 + n)} aria-label={p.title}><Poster ev={p.ev} size="p" /><Pill t={p.title} /></button>
            ))}
          </div>
        ))}
      </div>
      {pages > 1 && <div className="ds-dots" role="tablist" aria-label={title + " sets"}>{Array.from({ length: pages }, (_, g) => <button type="button" role="tab" aria-selected={g === pg} aria-label={"Set " + (g + 1) + " of " + pages} key={g} className={g === pg ? "on" : ""} onClick={() => { const el = ref.current; if (el) el.scrollTo({ left: g * el.clientWidth, behavior: "smooth" }); }} />)}</div>}
    </section>
  );
}

export function DineD({ d, now, header, events, env }: Omit<DirProps, "picks"> & { events: DEv[]; env?: LineEnv | null }) {
  const all = useItems(events, now);
  const sports = useSports();
  const tournaments = useTournaments();
  const m = useMemo(() => {
    const byId = new Map(all.map((p) => [p.ev.id, p] as const));
    const hero = HERO.map((id) => byId.get(id)).filter(Boolean) as Pick[];
    const top = all.filter((p) => p.top).sort((a, b) => (a.top! - b.top!)).slice(0, 10);
    // Warm picks page in sets of four. Hand-picked ids first, then any verified "warm" items in the data
    // (e.g. beauty drops); the row grows a page for every four.
    const strip = [...(STRIP.map((id) => byId.get(id)).filter(Boolean) as Pick[]), ...all.filter((p) => p.row === "warm" && !STRIP.includes(p.ev.id))];
    // Drops are video-only: a drop with no official clip stays in items.json but is not shown as a still.
    const rows = ROWS.map((r) => ({ ...r, set: r.row === "STRIP" ? strip : all.filter((p) => p.row === r.row && (r.row !== "drops" || Boolean(p.ev.mp4 || p.ev.video))).sort((a, b) => {
      if (r.row === "drops") {
        const ap = a.t < now - 3 * 36e5 ? 1 : 0, bp = b.t < now - 3 * 36e5 ? 1 : 0;
        if (ap !== bp) return ap - bp;
      }
      return a.tier === b.tier ? a.t - b.t : a.tier === "photo" ? -1 : 1;
    }) }));
    return { hero, top, rows };
  }, [all]);
  const [view, setView] = useState<{ set: Pick[]; i: number } | null>(null);
  const openSet = (set: Pick[]) => (i: number) => setView({ set, i });
  const close = useCallback(() => setView(null), []);
  const [sheet, setSheet] = useState<SheetReq | null>(null);
  const [inbox, setInbox] = useState(false);
  const byId = useMemo(() => new Map(all.map((p) => [p.ev.id, p] as const)), [all]);
  const pick = useCallback((id: string) => byId.get(id) || null, [byId]);
  // Deep link from a notification or an invite: /?dine=d&plan=<item> opens that plan (or its Pull up / Tap in sheet).
  const linked = useRef(false);
  useEffect(() => { const f = () => { setSheet(null); setInbox(false); }; window.addEventListener(DINE_SIGNIN_EVENT, f); return () => window.removeEventListener(DINE_SIGNIN_EVENT, f); }, []);
  useEffect(() => {
    if (linked.current || !all.length) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("plan"); const box = q.get("inbox");
    if (box) { linked.current = true; setInbox(true); return; }
    if (!id) return;
    const p = byId.get(id); if (!p) return;
    linked.current = true; setSheet({ p, kind: "follow" });
  }, [all, byId]);
  useEffect(() => { const f = (e: MessageEvent) => { const u = (e.data && e.data.type === "five-open" && typeof e.data.url === "string") ? new URL(e.data.url, location.href) : null; const id = u?.searchParams.get("plan"); const p = id ? byId.get(id) : null; if (p) setSheet({ p, kind: "follow" }); }; navigator.serviceWorker?.addEventListener("message", f); return () => navigator.serviceWorker?.removeEventListener("message", f); }, [byId]);
  useEffect(() => { if (view) { const y = window.scrollY; return () => window.scrollTo(0, y); } }, [view]);
  return (
    <main className="dd dd--net">
      <Hero set={m.hero} now={now} d={d} header={header} open={openSet(m.hero)} covered={Boolean(view) || Boolean(sheet) || inbox} onSheet={setSheet} onInbox={() => setInbox(true)} />
      <TopTen set={m.top} now={now} d={d} covered={Boolean(view) || Boolean(sheet) || inbox} onSheet={setSheet} />
      {m.rows.map((r) => (r.row === "STRIP" ? <Strip key={r.row} title={r.title} set={r.set} open={openSet(r.set)} /> : r.row === "instore" || r.row === "drops" || r.row === "runways" ? <DropRow key={r.row} title={r.title} set={r.set} covered={Boolean(view) || Boolean(sheet)} open={openSet(r.set)} onSheet={setSheet} /> : <Row key={r.row} title={r.title} set={r.set} now={now} open={openSet(r.set)} covered={Boolean(view)} />))}
      {sports.map((r) => { const tr = tournaments.find((x) => x.after === r.id); return <div key={r.id}><SportRowView row={r} covered={Boolean(view) || Boolean(sheet)} />{tr && <TournamentRow row={tr} now={now} covered={Boolean(view) || Boolean(sheet)} onSheet={setSheet} />}</div>; })}
      {view && <Viewer set={view.set} start={view.i} d={d} now={now} onClose={close} onSheet={setSheet} />}
      {sheet && <PlanSheet key={sheet.p.ev.id + sheet.kind} req={sheet} now={now} env={env ?? null} onClose={() => setSheet(null)} onInbox={() => { setSheet(null); setInbox(true); }} />}
      {inbox && <InboxSheet pick={pick} onClose={() => setInbox(false)} onOpen={(p) => { setInbox(false); setSheet({ p, kind: "follow" }); }} />}
    </main>
  );
}
