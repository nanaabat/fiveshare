"use client";
/* Upcoming tournaments rows, placed between each men's and women's Top 10 pair (and after unpaired sports rows).
   Season-aware: a card stays while its end is still ahead. Data: public/dine/d/tournaments.json, official sources only.
   Look follows Jesse's pin https://pin.it/14UKj3E87: athletes in motion on a flat studio field. The pin's field is orange, so the field here is black. No blur. */
import { useEffect, useRef, useState } from "react";
import { Trailer } from "./Trailer";
import { useSoundOwner } from "./sound";
import { PlanButtons, type SheetReq } from "./PlanSheet";
import type { Pick } from "./curate";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export type TourItem = { id: string; title: string; when: string; place: string; airs: string; start: string; end: string; mode: "go" | "watch"; url: string; vid: string; credit: string; note?: string };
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

function Card({ it, active, covered, onSheet }: { it: TourItem; active: boolean; covered: boolean; onSheet: (r: SheetReq) => void }) {
  const p = toPick(it);
  const own = useSoundOwner("tour:" + it.id, active && !covered);
  return (
    <article className="tr-card" aria-label={it.title + ", " + it.when}>
      <img className="tr-still" src={BASE + "/dine/d/t/" + it.vid + ".jpg"} alt="" decoding="async" loading="lazy" />
      {active && <Trailer id={it.vid} muted={!own} start={3} role="active" paused={covered} />}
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
  const [seen, setSeen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    const el = sec.current; if (!el) return;
    const io = new IntersectionObserver((es) => { for (const e of es) setSeen(e.intersectionRatio > 0.4); }, { threshold: [0, 0.4, 0.8] });
    io.observe(el); return () => io.disconnect();
  }, []);
  const items = row.items.filter((it) => Date.parse(it.end) > now).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (!items.length) return null;
  return (
    <section className="tr-row" aria-label={row.title} ref={sec}>
      <h2 className="dd-h">{row.title}</h2>
      <div className="tr-scroll" ref={sc} onScroll={() => { const el = sc.current; if (!el) return; const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 1; setI(Math.round(el.scrollLeft / (w + 10))); }}>
        {items.map((it, n) => <Card key={it.id} it={it} active={seen && n === i} covered={covered} onSheet={onSheet} />)}
      </div>
    </section>
  );
}
