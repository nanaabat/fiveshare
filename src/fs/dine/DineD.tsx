"use client";
/* Direction D (black, Netflix-style): "Now" opening (hero + card row), Top 10, then horizontal poster rows (Line, Sports, Wine, Campus).
   Content comes from public/dine/d/items.json, built offline from the Line ladder, Wine (city) events, sports and campus events (see /workspace/dine-content/build_d.py).
   Only campaign-grade photographs are used; everything else is a designed typographic poster. Tap any tile for the Reels-style full-screen view. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Poster } from "./parts";
import { dayWord, kindLabel, timeWord, type DEv, type Kind, type Pick } from "./curate";
import { Viewer } from "./Viewer";
import type { DirProps } from "./DineScreen";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
type Item = { id: string; feed: boolean; row: string; kind: Kind; title: string; start: string | null; place: string; host: string; school: string; snippet: string; url: string | null; tier: "photo" | "poster"; top?: number | null; nodate?: boolean };

const ROWS: { row: string; title: string }[] = [
  { row: "line", title: "On the Line" }, { row: "sports", title: "Sports" }, { row: "wine", title: "Wine" }, { row: "campus", title: "On campus this week" },
];

function useItems(events: DEv[], now: number) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => { let live = true; fetch(BASE + "/dine/d/items.json").then((r) => r.json()).then((d: Item[]) => live && setItems(d)).catch(() => {}); return () => { live = false; }; }, []);
  return useMemo(() => {
    const byId = new Map(events.map((e) => [e.id, e] as const));
    const out: Pick[] = [];
    for (const it of items) {
      const t = it.start ? Date.parse(it.start) : 0;
      if (it.start && t < now - 3 * 36e5) continue; // already over
      const real = it.feed ? byId.get(it.id) : undefined;
      if (it.feed && !real) continue;
      const tags = [...(real?.tags || []), ...(it.feed ? [] : ["synthetic"]), ...(it.tier === "poster" ? ["poster"] : [])];
      const ev: DEv = real ? { ...real, imageUrl: BASE + "/dine/d/p/" + it.id + ".jpg", tags } : {
        id: it.id, title: it.title, school: it.school, start: it.start || new Date(now).toISOString(), end: null, allDay: false, location: it.place,
        category: it.row, snippet: it.snippet || "", url: it.url, img: null, own: false, tags, imageUrl: BASE + "/dine/d/p/" + it.id + ".jpg",
      };
      out.push({ ev, t: t || now, kind: it.kind, title: it.title, venue: it.place, host: it.host, score: 0, row: it.row, top: it.top ?? undefined, nodate: it.nodate, tier: it.tier });
    }
    return out;
  }, [items, events, now]);
}

const when = (p: Pick, now: number) => (p.nodate ? "" : dayWord(p.t, now) + " " + timeWord(p.t));
const Mute = <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4v-5Z" fill="currentColor" /><path d="m16 9.5 4.5 5m0-5-4.5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" /></svg>;

function Opening({ set, now, open }: { set: Pick[]; now: number; open: (i: number) => void }) {
  const hero = useRef<HTMLDivElement>(null), row = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const onHero = useCallback(() => {
    const el = hero.current; if (!el) return;
    const n = Math.round(el.scrollLeft / el.clientWidth); setI(n);
    const c = row.current?.children[n] as HTMLElement | undefined;
    if (c && row.current) row.current.scrollTo({ left: Math.max(0, c.offsetLeft - 8), behavior: "smooth" });
  }, []);
  const go = (n: number) => { const el = hero.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" }); setI(n); };
  if (!set.length) return null;
  return (
    <section className="dd-open dd-open--cards" aria-label="Now">
      <div className="dd-hero" ref={hero} onScroll={onHero}>
        {set.map((p, n) => (
          <button type="button" key={p.ev.id} className="dd-slide" onClick={() => open(n)} aria-label={p.title}>
            <Poster ev={p.ev} className="dd-heroimg" />
            <span className="dd-herocap">
              <small>{[when(p, now), kindLabel(p.kind)].filter(Boolean).join(" · ")}</small>
              <b>{p.title}</b>
              <em>{p.venue}</em>
            </span>
          </button>
        ))}
        {/* events carry no video today; when one does, this is where its mute control goes */}
        {false && <span className="dd-mute">{Mute}</span>}
      </div>
      <div className="dd-cards" ref={row} role="tablist" aria-label="Now and next">
        {set.map((p, n) => (
          <button type="button" role="tab" key={p.ev.id} aria-selected={n === i} aria-label={p.title} className={"dd-card" + (n === i ? " on" : "")} onClick={() => go(n)}>
            <Poster ev={p.ev} size="p" className="dd-cardimg" />
          </button>
        ))}
      </div>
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
function TopTen({ set, open }: { set: Pick[]; open: (i: number) => void }) {
  if (!set.length) return null;
  return (
    <section className="dd-top" aria-label="Top 10">
      <h2 className="dd-h">Top 10 this week</h2>
      <ol className="dd-toprow">
        {set.map((p, n) => (
          <li key={p.ev.id}>
            <Num n={n + 1} />
            <button type="button" className="dd-topposter" onClick={() => open(n)} aria-label={(n + 1) + ". " + p.title}><Poster ev={p.ev} size="p" /></button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Row({ title, set, now, open }: { title: string; set: Pick[]; now: number; open: (i: number) => void }) {
  if (!set.length) return null;
  return (
    <section className="dd-row" aria-label={title}>
      <h2 className="dd-h">{title}</h2>
      <div className="dd-rowscroll">
        {set.map((p, n) => (
          <button type="button" key={p.ev.id} className="dd-rt" onClick={() => open(n)} aria-label={p.title}>
            <span className="dd-rtimg"><Poster ev={p.ev} size="p" /></span>
            <b>{p.title}</b>
            <small>{p.nodate ? p.venue : when(p, now)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

export function DineD({ d, now, header, events }: Omit<DirProps, "picks"> & { events: DEv[] }) {
  const all = useItems(events, now);
  const m = useMemo(() => {
    const photos = all.filter((p) => p.tier === "photo");
    const nowSet = photos.filter((p) => !p.nodate && p.t < now + 20 * 864e5).sort((a, b) => a.t - b.t).slice(0, 6);
    const top = all.filter((p) => p.top).sort((a, b) => (a.top! - b.top!)).slice(0, 10);
    const rows = ROWS.map((r) => ({ ...r, set: all.filter((p) => p.row === r.row).sort((a, b) => (a.tier === b.tier ? a.t - b.t : a.tier === "photo" ? -1 : 1)) }));
    return { nowSet, top, rows };
  }, [all, now]);
  const [view, setView] = useState<{ set: Pick[]; i: number } | null>(null);
  const openSet = (set: Pick[]) => (i: number) => setView({ set, i });
  const close = useCallback(() => setView(null), []);
  useEffect(() => { if (view) { const y = window.scrollY; return () => window.scrollTo(0, y); } }, [view]);
  return (
    <main className="dd">
      {header}
      <Opening set={m.nowSet} now={now} open={openSet(m.nowSet)} />
      <TopTen set={m.top} open={openSet(m.top)} />
      {m.rows.map((r) => <Row key={r.row} title={r.title} set={r.set} now={now} open={openSet(r.set)} />)}
      {view && <Viewer set={view.set} start={view.i} d={d} now={now} onClose={close} />}
    </main>
  );
}
