"use client";
/* Sports Top 10 rows (one row per sport and league, lower in the Dine scroll) and the "this vs this" split.
   Data: public/dine/d/sports.json, built offline from the real tables (AP Top 25, final CFP rankings, ESPN NBA and NFL standings, BBC Sport league
   tables, United Soccer Coaches / IWSOC polls, Formula1.com and F1Academy.com standings, ATP and WTA rankings) with one official highlight clip per
   entry. Sources: /workspace/five-dine-content/sources.md. Nothing is invented.
   Look (Jesse, Dec 17 7:35 AM: "For the top 10 in sports... let all be this vibe. Except for NFL"): every row is the Ohio State poster, the same as
   basketball: giant Anton numeral, TOP ellipse, stat ruler, B&W clip playing. row.tone "light" = cream poster with the red TOP, "dark" = black poster
   with the solid white numeral. NFL (row.style "iowa") keeps its yellow Iowa card. Rows are never labelled men or women.
   Tapping a card opens Top10Detail (full stats, source, clip credit; the clip keeps playing). Sound is Netflix style (sound.ts).
   No orange anywhere (red only for the TOP ellipse). No blur. */
import { useEffect, useRef, useState } from "react";
import { Trailer, useRowView, useSticky } from "./Trailer";
import { useSoundOwner } from "./sound";
import { Top10Detail, type DetailItem } from "./Top10Detail";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export type SportEntry = { rank: number; team: string; vid: string; mp4?: string; credit: string; clip: string; chUrl?: string; ok: boolean; stats: [string, string][]; t?: number; still?: string };
export type SportStyle = "poster" | "pitch" | "turf" | "iowa" | "f1" | "tennis";
export type SportRow = { id: string; title: string; label: string; source: string; url: string; entries: SportEntry[]; style?: SportStyle; tone?: "light" | "dark" };

export function useSports() {
  const [rows, setRows] = useState<SportRow[]>([]);
  useEffect(() => { let live = true; fetch(BASE + "/dine/d/sports.json").then((r) => r.json()).then((d: SportRow[]) => live && setRows(d)).catch(() => {}); return () => { live = false; }; }, []);
  return rows;
}

/* Hand-drawn ellipse, like the red marker circle in the reference. */
const Circle = () => (
  <svg className="st-circle" viewBox="0 0 160 70" aria-hidden preserveAspectRatio="none">
    <path d="M118 9C84 1 26 6 10 26c-12 15 8 33 48 37 42 4 88-4 96-22 6-14-16-26-52-29C70 9 38 14 26 21" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
  </svg>
);


type CardProps = { row: SportRow; e: SportEntry; active: boolean; near: boolean; covered: boolean; onOpen: () => void };

const stillUrl = (e: SportEntry) => BASE + "/dine/d/s/" + (e.still || e.vid) + ".jpg";

/* Still + the official clip. The clip starts where the still was taken, so the poster frame and the first video frame match. */
function Media({ row, e, active, near, covered, cls, onLive }: CardProps & { cls: string; onLive?: (b: boolean) => void }) {
  const own = useSoundOwner("sport:" + row.id + ":" + e.rank + ":" + e.team, active && !covered);
  const mount = useSticky(near, Boolean(e.mp4));
  const clip = e.mp4 ? BASE + e.mp4 : e.vid;
  return (
    <div className={cls}>
      <img src={e.mp4 ? BASE + e.mp4.replace(/\.mp4$/, ".jpg") : stillUrl(e)} alt="" decoding="async" loading="lazy" />
      {mount && <Trailer id={clip} muted={!own} start={e.mp4 ? 0 : e.t ?? 40} role={active ? "active" : "preload"} paused={covered} onLive={onLive} />}
    </div>
  );
}

const Clip = ({ e, cls = "" }: { e: SportEntry; cls?: string }) => (
  <a className={cls} href={"https://www.youtube.com/watch?v=" + e.vid} target="_blank" rel="noopener noreferrer" onClick={(x) => x.stopPropagation()}>Clip: {e.credit}</a>
);

/* "800 (32 first-place)" reads as two lines: the number, then the note, so nothing wraps mid-phrase. */
function Val({ v }: { v: string }) {
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(v);
  if (!m) return <small>{v}</small>;
  return <small>{m[1]}<span>{m[2]}</span></small>;
}

const tap = (onOpen: () => void) => ({ role: "button", tabIndex: 0, onClick: onOpen, onKeyDown: (k: React.KeyboardEvent) => { if (k.key === "Enter" || k.key === " ") { k.preventDefault(); onOpen(); } } });

/* The Ohio State poster (cream and black versions), used by every sport except NFL. */
function PosterCard(p: CardProps) {
  const [live, setLive] = useState(false); // clip playing: the words on the footage fade out
  const { row, e, active, onOpen } = p;
  const n = String(e.rank);
  const light = row.tone === "light";
  return (
    <li className={"st-card" + (n.length > 1 ? " two" : "") + (active ? " on" : "") + (light ? " st-card--light" : " st-card--dark") + (e.team.length > 18 ? " long" : "") + (live ? " live" : "")} aria-label={row.title + ": No. " + n + " " + e.team + ". Open details"} {...tap(onOpen)}>
      <span className="st-num st-num--solid" aria-hidden>{n}</span>
      <Media {...p} cls="st-media" onLive={setLive} />
      <div className="st-tag"><Circle /><b>TOP</b></div>
      <ul className="st-stats">
        {e.stats.map(([k, v]) => <li key={k}><b>{k}</b><Val v={v} /></li>)}
      </ul>
      <div className="st-foot">
        <strong>{e.team}</strong>
        <Clip e={e} />
      </div>
    </li>
  );
}

/* NFL: Iowa, tall yellow numeral with the clip stepping in front of it (unchanged look). */
function IowaCard(p: CardProps) {
  const [live, setLive] = useState(false); // clip playing: the words on the footage fade out
  const { row, e, active, onOpen } = p;
  const [rec, ...rest] = e.stats;
  return (
    <li className={"st-card si si--" + (row.tone || "dark") + (String(e.rank).length > 1 ? " two" : "") + (active ? " on" : "") + (live ? " live" : "")} aria-label={row.title + ": No. " + e.rank + " " + e.team + ". Open details"} {...tap(onOpen)}>
      <span className="si-badge" aria-hidden>TOP<br />10</span>
      <svg className="si-art" viewBox="0 0 300 260" aria-hidden><path d="M40 210h70v-60h40v-40h60V60M150 150h90v50h40M110 150V90H70M210 110h50M60 60h60v30" fill="none" stroke="currentColor" strokeWidth="1" /></svg>
      <span className="si-num" aria-hidden>{e.rank}</span>
      <Media {...p} cls="si-media" onLive={setLive} />
      <div className="si-copy">
        <strong>{e.team}</strong>
        <span>{[rec, ...rest].filter(Boolean).map(([k, v]) => k.replace("POINT DIFF", "DIFF") + " " + v).join(" \u00b7 ")}</span>
      </div>
      <div className="si-foot"><span aria-hidden>{row.label.split("").join(" ")}</span><Clip e={e} /></div>
    </li>
  );
}

export function sportDetail(row: SportRow, e: SportEntry): DetailItem {
  return {
    key: row.id + ":" + e.rank + ":" + e.team, rank: e.rank, kicker: row.title + " \u00b7 " + row.label, title: e.team, stats: e.stats,
    vid: e.vid, start: e.t ?? 40, still: stillUrl(e), mono: row.style !== "iowa",
    source: { label: row.source, url: row.url }, credit: { label: e.credit + (e.clip ? " \u2014 " + e.clip : ""), url: "https://www.youtube.com/watch?v=" + e.vid },
  };
}

export function SportRowView({ row, covered }: { row: SportRow; covered: boolean }) {
  const sc = useRef<HTMLOListElement>(null);
  const sec = useRef<HTMLElement>(null);
  const [i, setI] = useState(0);
  const [open, setOpen] = useState<SportEntry | null>(null);
  const view = useRowView(sec, 0.5, row.entries.length);
  const seen = view.seen;
  const entries = row.entries.filter((e) => e.ok);
  if (!entries.length) return null;
  const Card = row.style === "iowa" ? IowaCard : PosterCard;
  const style = row.style === "iowa" ? "iowa" : "poster";
  const hold = covered || Boolean(open);
  const onScroll = () => { const el = sc.current; if (!el) return; const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 1; setI(Math.round(el.scrollLeft / (w + 10))); };
  return (
    <section className={"st-row st-row--" + style} aria-label={row.title} ref={sec} data-row={row.id}>
      <h2 className="dd-h st-h">{row.title}</h2>
      <a className="st-src" href={row.url} target="_blank" rel="noopener noreferrer">{row.source}</a>
      <ol className="st-scroll" ref={sc} onScroll={onScroll}>
        {entries.map((e, n) => <Card key={e.team} row={row} e={e} active={seen && n === i} near={view.seen ? Math.abs(n - i) <= 2 : view.near && n === i} covered={hold} onOpen={() => setOpen(e)} />)}
      </ol>
      {open && <Top10Detail item={sportDetail(row, open)} light={row.tone === "light"} onClose={() => setOpen(null)} />}
    </section>
  );
}

/* "This vs this": both teams' official clips, one on top of the other, team names, ranks and a VS mark. */
export type VsTeam = { name: string; vid: string; mp4?: string; rank: number | null; ig: string | null; credit: string };
export function VsSplit({ a, b, active, muted, paused }: { a: VsTeam; b: VsTeam; active: boolean; muted: boolean; paused: boolean }) {
  const half = (t: VsTeam, k: "a" | "b", soundHere: boolean) => (
    <div className={"vs-half vs-" + k}>
      <img src={t.mp4 ? BASE + t.mp4.replace(/\.mp4$/, ".jpg") : BASE + "/dine/d/s/" + t.vid + ".jpg"} alt="" decoding="async" />
      <Trailer id={t.mp4 ? BASE + t.mp4 : t.vid} muted={!soundHere} start={t.mp4 ? 0 : 15} role={active ? "active" : "preload"} paused={paused} />
      <div className="vs-name">
        {t.rank ? <em>No. {t.rank}</em> : null}
        <b>{t.name}</b>
        <span>Clip: {t.credit}{t.ig ? <> · <a href={t.ig} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Instagram</a></> : null}</span>
      </div>
    </div>
  );
  return (
    <div className="vs-split" aria-hidden={false}>
      {half(a, "a", !muted)}
      {half(b, "b", false)}
      <span className="vs-mark" aria-label="versus">VS</span>
    </div>
  );
}
