"use client";
/* Sports Top 10 rows (one row per sport and gender, lower in the Dine scroll) and the "this vs this" split hero.
   Data: public/dine/d/sports.json, built offline from the real tables (AP Top 25, final CFP rankings, ESPN NBA standings, BBC Sport league tables)
   with one official highlight clip per team (team, league or rights-holder YouTube channel, each checked with oEmbed). Sources: /workspace/five-dine-content/sources.md.
   Card look follows Jesse's Ohio State reference, in five's styling: the rank numeral is its own coded element in Anton (self-hosted, OFL),
   a solid copy sits behind the players and an outline copy sits over the video so the number reads layered with the people.
   Stat lines with tick marks run down the side; the hand-drawn circle is black (no orange in rings, Jesse's rule); no orange anywhere: the numeral outline is white and the stat ticks are black (Jesse, Dec 16: "No orange color accent"). The clip is black and white. No blur anywhere. */
import { useEffect, useRef, useState } from "react";
import { Trailer } from "./Trailer";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export type SportEntry = { rank: number; team: string; vid: string; credit: string; clip: string; chUrl?: string; ok: boolean; stats: [string, string][] };
export type SportRow = { id: string; title: string; label: string; source: string; url: string; entries: SportEntry[] };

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

/* Women's Top 10 rows use the cream/white Ohio State poster. Men's rows use the same layout on black. */
const WOMEN_ROWS = new Set(["top-cbb-women", "top-wsl", "top-uwcl"]);

function Card({ row, e, active, near, covered }: { row: SportRow; e: SportEntry; active: boolean; near: boolean; covered: boolean }) {
  const n = String(e.rank);
  return (
    <li className={"st-card" + (n.length > 1 ? " two" : "") + (active ? " on" : "") + (WOMEN_ROWS.has(row.id) ? " st-card--light" : " st-card--dark")} aria-label={row.title + ": No. " + n + " " + e.team}>
      <span className="st-num st-num--solid" aria-hidden>{n}</span>
      <div className="st-media">
        <img src={BASE + "/dine/d/s/" + e.vid + ".jpg"} alt="" decoding="async" loading="lazy" />
        {near && <Trailer id={e.vid} muted start={12} role={active ? "active" : "preload"} paused={covered} />}
      </div>
      <div className="st-tag"><Circle /><b>TOP</b></div>
      <ul className="st-stats">
        {e.stats.map(([k, v]) => <li key={k}><b>{k}</b><small>{v}</small></li>)}
      </ul>
      <div className="st-foot">
        <strong>{e.team}</strong>
        <a href={"https://www.youtube.com/watch?v=" + e.vid} target="_blank" rel="noopener noreferrer">Clip: {e.credit}</a>
      </div>
    </li>
  );
}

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
  const onScroll = () => { const el = sc.current; if (!el) return; const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 1; setI(Math.round(el.scrollLeft / (w + 10))); };
  return (
    <section className="st-row" aria-label={row.title} ref={sec}>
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
