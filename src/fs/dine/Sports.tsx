"use client";
/* Sports Top 10 rows (one row per sport and league, lower in the Dine scroll) and the "this vs this" split hero.
   Data: public/dine/d/sports.json, built offline from the real tables (AP Top 25, final CFP rankings, ESPN NBA and NFL standings, BBC Sport league
   tables, United Soccer Coaches / IWSOC polls, Formula1.com and F1Academy.com standings, ATP and WTA rankings) with one official highlight clip per
   entry (team, league or rights-holder YouTube channel). Sources: /workspace/five-dine-content/sources.md. Nothing is invented: the build drops any
   entry it cannot verify.
   Each sport has its own look (row.style):
   - "poster": basketball. Jesse's Ohio State reference: giant Anton numeral, red marker ellipse round TOP, stat lines down the side, clip in B&W.
   - "pitch":  soccer. Nebraska "Preseason Rankings" reference: "#N" numeral, the clip standing in front of it, a floating pitch slab underneath.
   - "turf":   college football. USC reference: the team name painted on the turf in big stencil letters, yard lines, gold stencil stats.
   - "iowa":   NFL. Iowa reference: charcoal ground, tall yellow numeral, the clip stepping in front of it, faint line art, spaced caps.
   - "f1":     F1 / F1 Academy. The number pops off a full-bleed onboard/race clip, with a timing-tower stat stack.
   - "tennis": ATP / WTA. The number pops off the clip inside court lines, with a broadcast score-bug for the stats.
   row.tone "light" (cream/white) or "dark" (black) separates the two versions of a sport; the rows are never labelled men or women.
   Sound: card clips are heard Netflix style (sound.ts): the card in view owns the sound, one video at a time.
   No orange anywhere (red only for the TOP ellipse). No blur. */
import { useEffect, useRef, useState } from "react";
import { Trailer } from "./Trailer";
import { useSoundOwner } from "./sound";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export type SportEntry = { rank: number; team: string; vid: string; credit: string; clip: string; chUrl?: string; ok: boolean; stats: [string, string][]; t?: number; still?: string };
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

type CardProps = { row: SportRow; e: SportEntry; active: boolean; near: boolean; covered: boolean };

/* Still + the official clip. The clip starts where the still was taken, so the poster frame and the first video frame match. */
function Media({ row, e, active, near, covered, cls }: CardProps & { cls: string }) {
  const own = useSoundOwner("sport:" + row.id + ":" + e.rank + ":" + e.team, active && !covered);
  return (
    <div className={cls}>
      <img src={BASE + "/dine/d/s/" + (e.still || e.vid) + ".jpg"} alt="" decoding="async" loading="lazy" />
      {near && <Trailer id={e.vid} muted={!own} start={e.t ?? 40} role={active ? "active" : "preload"} paused={covered} />}
    </div>
  );
}

const Clip = ({ e, cls = "" }: { e: SportEntry; cls?: string }) => (
  <a className={cls} href={"https://www.youtube.com/watch?v=" + e.vid} target="_blank" rel="noopener noreferrer">Clip: {e.credit}</a>
);

/* "800 (32 first-place)" reads as two lines: the number, then the note, so nothing wraps mid-phrase. */
function Val({ v }: { v: string }) {
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(v);
  if (!m) return <small>{v}</small>;
  return <small>{m[1]}<span>{m[2]}</span></small>;
}

const cardCls = (row: SportRow, e: SportEntry, active: boolean, base: string) =>
  "st-card " + base + " " + base + "--" + (row.tone || "dark") + (String(e.rank).length > 1 ? " two" : "") + (active ? " on" : "");

/* Basketball: the Ohio State poster (cream and black versions). */
function PosterCard(p: CardProps) {
  const { row, e, active } = p;
  const n = String(e.rank);
  const light = row.tone === "light";
  return (
    <li className={"st-card" + (n.length > 1 ? " two" : "") + (active ? " on" : "") + (light ? " st-card--light" : " st-card--dark")} aria-label={row.title + ": No. " + n + " " + e.team}>
      <span className="st-num st-num--solid" aria-hidden>{n}</span>
      <Media {...p} cls="st-media" />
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

/* Soccer: Nebraska "Preseason Rankings". */
function PitchCard(p: CardProps) {
  const { row, e, active } = p;
  return (
    <li className={cardCls(row, e, active, "sp")} aria-label={row.title + ": No. " + e.rank + " " + e.team}>
      <span className="sp-kick">2026 {row.label}</span>
      <span className="sp-rule sp-rule--a" aria-hidden /><span className="sp-rule sp-rule--b" aria-hidden />
      <div className="sp-title" aria-hidden><b>Top 10</b><i>Rankings</i></div>
      <span className="sp-num" aria-hidden><em>#</em>{e.rank}</span>
      <div className="sp-slab" aria-hidden><i /></div>
      <Media {...p} cls="sp-media" />
      <ul className="sp-stats">
        {e.stats.map(([k, v]) => <li key={k}><small>{k}</small><b>{v}</b></li>)}
      </ul>
      <div className="sp-foot"><strong>{e.team}</strong><Clip e={e} /></div>
    </li>
  );
}

/* College football: USC, the name painted on the turf. */
function TurfCard(p: CardProps) {
  const { row, e, active } = p;
  const words = e.team.split(" ");
  return (
    <li className={cardCls(row, e, active, "su") + (words.some((w) => w.length > 8) ? " long" : "")} aria-label={row.title + ": No. " + e.rank + " " + e.team}>
      <Media {...p} cls="su-media" />
      <span className="su-yard su-yard--a" aria-hidden /><span className="su-yard su-yard--b" aria-hidden />
      <div className="su-paint" aria-hidden>
        <span className="su-rank">NO. {e.rank}</span>
        {words.map((w, i) => <b key={i}>{w}</b>)}
        <em>{row.label}</em>
      </div>
      <ul className="su-stats">
        {e.stats.map(([k, v]) => <li key={k}><small>{k}</small><b>{v}</b></li>)}
      </ul>
      <div className="su-foot"><strong>{e.team}</strong><Clip e={e} /></div>
    </li>
  );
}

/* NFL: Iowa, tall yellow numeral with the clip stepping in front of it. */
function IowaCard(p: CardProps) {
  const { row, e, active } = p;
  const [rec, ...rest] = e.stats;
  return (
    <li className={cardCls(row, e, active, "si")} aria-label={row.title + ": No. " + e.rank + " " + e.team}>
      <span className="si-badge" aria-hidden>TOP<br />10</span>
      <svg className="si-art" viewBox="0 0 300 260" aria-hidden><path d="M40 210h70v-60h40v-40h60V60M150 150h90v50h40M110 150V90H70M210 110h50M60 60h60v30" fill="none" stroke="currentColor" strokeWidth="1" /></svg>
      <span className="si-num" aria-hidden>{e.rank}</span>
      <Media {...p} cls="si-media" />
      <div className="si-copy">
        <strong>{e.team}</strong>
        <span>{[rec, ...rest].filter(Boolean).map(([k, v]) => k.replace("POINT DIFF", "DIFF") + " " + v).join(" · ")}</span>
      </div>
      <div className="si-foot"><span aria-hidden>{row.label.split("").join(" ")}</span><Clip e={e} /></div>
    </li>
  );
}

const code3 = (name: string) => { const last = name.split(" ").slice(-1)[0] || name; return last.normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase(); };

/* F1: the number pops off the race clip, with a timing tower. */
function F1Card(p: CardProps) {
  const { row, e, active } = p;
  const get = (k: string) => e.stats.find((s) => s[0] === k)?.[1] || "";
  return (
    <li className={cardCls(row, e, active, "sf")} aria-label={row.title + ": P" + e.rank + " " + e.team}>
      <Media {...p} cls="sf-media" />
      <span className="sf-num" aria-hidden><em>P</em>{e.rank}</span>
      <ol className="sf-tower">
        <li className="sf-tower-h"><span>{row.label}</span></li>
        <li className="sf-me"><i>{e.rank}</i><b>{code3(e.team)}</b><span>{get("POINTS")}</span></li>
        <li><small>TEAM</small><span>{get("TEAM")}</span></li>
        <li><small>GAP</small><span>{get("GAP")}</span></li>
      </ol>
      <div className="sf-foot"><strong>{e.team}</strong><Clip e={e} /></div>
    </li>
  );
}

/* Tennis: the number pops off the clip inside court lines, stats as a score bug. */
function TennisCard(p: CardProps) {
  const { row, e, active } = p;
  return (
    <li className={cardCls(row, e, active, "sn")} aria-label={row.title + ": No. " + e.rank + " " + e.team}>
      <Media {...p} cls="sn-media" />
      <span className="sn-court" aria-hidden><i /><i /><i /></span>
      <span className="sn-num" aria-hidden>{e.rank}</span>
      <div className="sn-bug">
        <div className="sn-bug-h"><span>{row.label}</span><span>RANK {e.rank}</span></div>
        <strong>{e.team}</strong>
        <ul>{e.stats.map(([k, v]) => <li key={k}><small>{k}</small><b>{v}</b></li>)}</ul>
      </div>
      <div className="sn-foot"><Clip e={e} /></div>
    </li>
  );
}

const CARDS: Record<SportStyle, (p: CardProps) => React.ReactElement> = { poster: PosterCard, pitch: PitchCard, turf: TurfCard, iowa: IowaCard, f1: F1Card, tennis: TennisCard };

export function SportRowView({ row, covered }: { row: SportRow; covered: boolean }) {
  const sc = useRef<HTMLOListElement>(null);
  const sec = useRef<HTMLElement>(null);
  const [i, setI] = useState(0);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = sec.current; if (!el) return;
    const io = new IntersectionObserver((es) => { for (const x of es) setSeen(x.intersectionRatio > 0.5); }, { threshold: [0, 0.5, 0.8] });
    io.observe(el); return () => io.disconnect();
  }, []);
  const entries = row.entries.filter((e) => e.ok);
  if (!entries.length) return null;
  const Card = CARDS[row.style || "poster"] || PosterCard;
  const onScroll = () => { const el = sc.current; if (!el) return; const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 1; setI(Math.round(el.scrollLeft / (w + 10))); };
  return (
    <section className={"st-row st-row--" + (row.style || "poster")} aria-label={row.title} ref={sec} data-row={row.id}>
      <h2 className="dd-h st-h">{row.title}</h2>
      <a className="st-src" href={row.url} target="_blank" rel="noopener noreferrer">{row.source}</a>
      <ol className="st-scroll" ref={sc} onScroll={onScroll}>
        {entries.map((e, n) => <Card key={e.team} row={row} e={e} active={seen && n === i} near={seen && Math.abs(n - i) <= 1} covered={covered} />)}
      </ol>
    </section>
  );
}

/* "This vs this": both teams' official clips, one on top of the other, team names, ranks and a VS mark. */
export type VsTeam = { name: string; vid: string; rank: number | null; ig: string | null; credit: string };
export function VsSplit({ a, b, active, muted, paused }: { a: VsTeam; b: VsTeam; active: boolean; muted: boolean; paused: boolean }) {
  const half = (t: VsTeam, k: "a" | "b", soundHere: boolean) => (
    <div className={"vs-half vs-" + k}>
      <img src={BASE + "/dine/d/s/" + t.vid + ".jpg"} alt="" decoding="async" />
      <Trailer id={t.vid} muted={!soundHere} start={15} role={active ? "active" : "preload"} paused={paused} />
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
