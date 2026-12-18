"use client";
/* Upcoming tournaments rows, placed between each men's and women's Top 10 pair (and after unpaired sports rows).
   Season-aware: a card stays while its end is still ahead. Data: public/dine/d/tournaments.json, official sources only.
   Look follows Jesse's pin https://pin.it/14UKj3E87: athletes in motion on a flat studio field. The pin's field is orange, so the field here is black. No blur. */
import { useEffect, useRef, useState } from "react";
import { Trailer, useRowView, useSticky } from "./Trailer";
import { useSoundOwner } from "./sound";
import { PlanButtons, type SheetReq } from "./PlanSheet";
import type { Pick } from "./curate";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export type TourItem = { id: string; title: string; when: string; place: string; airs: string; start: string; end: string; mode: "go" | "watch"; url: string; vid: string; mp4?: string; credit: string; note?: string };
export type TourRow = { after: string; id: string; title: string; items: TourItem[] };

export function useTournaments() {
  const [rows, setRows] = useState<TourRow[]>([]);
  useEffect(() => { let live = true; fetch(BASE + "/dine/d/tournaments.json").then((r) => r.json()).then((d: TourRow[]) => live && setRows(d)).catch(() => {}); return () => { live = false; }; }, []);
  return rows;
}

function toPick(it: TourItem): Pick {
  const ev = {
    id: it.id, title: it.title, school: "dine", start: it.start, end: it.end, allDay: false, location: it.place,
    category: "tournaments", snippet: it.note || "", url: it.url, img: null, own: false, tags: ["synthetic"],
    imageUrl: BASE + "/dine/d/t/" + it.vid + ".jpg", mode: it.mode, airs: it.airs, video: it.vid, when: it.when,
  };
  return { ev, t: Date.parse(it.start), kind: "game", title: it.title, venue: it.place, host: it.airs, score: 0, row: "tournaments" };
}

function Card({ it, active, near, covered, onSheet }: { it: TourItem; active: boolean; near: boolean; covered: boolean; onSheet: (r: SheetReq) => void }) {
  const p = toPick(it);
  const own = useSoundOwner("tour:" + it.id, active && !covered);
  const mount = useSticky(active || (near && Boolean(it.mp4)), Boolean(it.mp4));
  return (
    <article className="tr-card" aria-label={it.title + ", " + it.when}>
      <img className="tr-still" src={it.mp4 ? BASE + it.mp4.replace(/\.mp4$/, ".jpg") : BASE + "/dine/d/t/" + it.vid + ".jpg"} alt="" decoding="async" loading="lazy" />
      {mount && <Trailer id={it.mp4 ? BASE + it.mp4 : it.vid} muted={!own} start={it.mp4 ? 0 : 3} role={active ? "active" : "preload"} paused={covered} />}
      <div className="tr-shade" aria-hidden />
      <div className="tr-copy">
        <small>{it.when}</small>
        <strong>{it.title}</strong>
        <span>{it.place}</span>
        <span className="tr-airs">{it.mode === "watch" ? "Tap in · " + it.airs : it.airs}</span>
        <div className="tr-acts">
          <PlanButtons p={p} cls="tr-btn" ghost="tr-btn ghost" onSheet={onSheet} />
        </div>
      </div>
    </article>
  );
}

export function TournamentRow({ row, now, covered, onSheet }: { row: TourRow; now: number; covered: boolean; onSheet: (r: SheetReq) => void }) {
  const sec = useRef<HTMLElement>(null);
  const sc = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const view = useRowView(sec, 0.4, row.items.length);
  const seen = view.seen;
  const items = row.items.filter((it) => Date.parse(it.end) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (!items.length) return null;
  return (
    <section className="tr-row" aria-label={row.title} ref={sec}>
      <h2 className="dd-h">{row.title}</h2>
      <div className="tr-scroll" ref={sc} onScroll={() => { const el = sc.current; if (!el) return; const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 1; setI(Math.round(el.scrollLeft / (w + 10))); }}>
        {items.map((it, n) => <Card key={it.id} it={it} active={seen && n === i} near={view.seen ? Math.abs(n - i) <= 2 : view.near && n === i} covered={covered} onSheet={onSheet} />)}
      </div>
    </section>
  );
}
