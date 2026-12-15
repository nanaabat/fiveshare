"use client";
/* Direction D: Jesse's references. Opening = "Now" hero with a swipeable card row; then Top 10; then a Pinterest-style feed
   (2-column masonry, with 4-tile vibe strips between). Any tile opens a full-screen Reels-style view. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Poster } from "./parts";
import { posterUrl, dayWord, decode, kindLabel, timeWord, type Kind, type Pick } from "./curate";
import { Viewer } from "./Viewer";
import { Ic, type DineState } from "./parts";
import type { DirProps } from "./DineScreen";

const VIBE: Record<Kind, string> = {
  music: "Live music, this week", food: "Food, drink and good company", party: "Out and about this week",
  stage: "On stage", fest: "Winter lights and holiday plans", film: "Screenings", game: "Game day",
};
/* A "Live music" strip may only hold events that are actually music; anything else stays in the loose masonry. */
const MUSIC = /music|concert|recital|orchestra|philharmonic|choir|chorus|chorale|jazz|\bband\b|symphon|ensemble|cappella|\bdj\b|open mic|karaoke|serenade|opera|gospel/i;
const NOT_STAGE = /\btea\b|collection|exhibit|lecture|workshop/i;
const isMusic = (p: Pick) => MUSIC.test(decode(p.title)) && !/dance|theat|carol/i.test(p.title);
const isStageOk = (p: Pick) => !NOT_STAGE.test(decode(p.title));
const ASPECTS = ["3 / 4", "4 / 5", "2 / 3", "1 / 1", "3 / 5", "4 / 5", "3 / 4", "5 / 7"];

type Model = { now: Pick[]; top: Pick[]; blocks: ({ kind: "masonry"; items: Pick[] } | { kind: "strip"; vibe: Kind; items: Pick[] })[] };
function build(pool: Pick[], now: number): Model {
  const byScore = pool; // already best-first, photographs ahead of flyers
  const soon = byScore.filter((p) => p.t - now < 36 * 36e5).slice(0, 6);
  const nowSet = (soon.length >= 4 ? soon : byScore.slice(0, 6)).sort((a, b) => a.t - b.t);
  const top = byScore.slice(0, 10);
  const used = new Set(nowSet.map((p) => p.ev.id));
  let rest = byScore.filter((p) => !used.has(p.ev.id) && !top.some((t) => t.ev.id === p.ev.id));
  if (rest.length < 18) rest = byScore.filter((p) => !used.has(p.ev.id));
  const groups = new Map<Kind, Pick[]>();
  for (const p of rest) { if ((p.kind === "music" && !isMusic(p)) || (p.kind === "stage" && !isStageOk(p))) continue; const l = groups.get(p.kind) ?? []; l.push(p); groups.set(p.kind, l); }
  const strips = [...groups.entries()].filter(([, l]) => l.length >= 4).sort((a, b) => b[1].length - a[1].length).slice(0, 3)
    .map(([k, l]) => ({ kind: "strip" as const, vibe: k, items: l.slice(0, l.length >= 8 ? 8 : 4).sort((a, b) => a.t - b.t) }));
  const inStrip = new Set(strips.flatMap((s) => s.items.map((p) => p.ev.id)));
  const loose = rest.filter((p) => !inStrip.has(p.ev.id));
  const blocks: Model["blocks"] = [];
  let li = 0;
  const take = (n: number) => { const o = loose.slice(li, li + n); li += n; return o; };
  const first = take(6); if (first.length) blocks.push({ kind: "masonry", items: first });
  for (const s of strips) { blocks.push(s); const m = take(6); if (m.length >= 2) blocks.push({ kind: "masonry", items: m }); }
  return { now: nowSet, top, blocks };
}

const Mute = <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4v-5Z" fill="currentColor" /><path d="m16 9.5 4.5 5m0-5-4.5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" /></svg>;

function Opening({ set, now, open, variant, d }: { set: Pick[]; now: number; open: (i: number) => void; variant: "cards" | "thumbs"; d: DineState }) {
  const hero = useRef<HTMLDivElement>(null), row = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [play, setPlay] = useState(false);
  const onHero = useCallback(() => {
    const el = hero.current; if (!el) return;
    const n = Math.round(el.scrollLeft / el.clientWidth); setI(n);
    const c = row.current?.children[n + (variant === "thumbs" ? 1 : 0)] as HTMLElement | undefined;
    if (c && row.current) row.current.scrollTo({ left: Math.max(0, c.offsetLeft - 8), behavior: "smooth" });
  }, [variant]);
  const go = (n: number) => { const el = hero.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" }); setI(n); };
  useEffect(() => {
    if (!play) return;
    const t = window.setInterval(() => { setI((c) => { const n = (c + 1) % set.length; const el = hero.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" }); return n; }); }, 3200);
    return () => window.clearInterval(t);
  }, [play, set.length]);
  const cur = set[i] ?? set[0];
  return (
    <section className={"dd-open dd-open--" + variant} aria-label="Now">
      <div className="dd-hero" ref={hero} onScroll={onHero}>
        {set.map((p, n) => (
          <button type="button" key={p.ev.id} className="dd-slide" onClick={() => open(n)} aria-label={p.title}>
            <Poster ev={p.ev} className="dd-heroimg" />
            <span className="dd-herocap">
              <small>{dayWord(p.t, now)} {timeWord(p.t)} · {kindLabel(p.kind)}</small>
              <b>{p.title}</b>
              <em>{p.venue}{p.host && p.venue !== p.host ? " · " + p.host : ""}</em>
            </span>
          </button>
        ))}
        {/* events carry no video today; when one does, this is where its mute control goes */}
        {false && <span className="dd-mute">{Mute}</span>}
      </div>
      {variant === "thumbs" ? (
        <div className="dd-post">
          <p className="dd-count">{i + 1} / {set.length}</p>
          <div className="dd-throw" ref={row} role="tablist" aria-label="Happening now">
            <button type="button" className="dd-play" aria-label={play ? "Pause" : "Play through"} aria-pressed={play} onClick={() => setPlay((v) => !v)}>
              {play ? <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden><path d="M8 5v14M16 5v14" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" /></svg> : <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden><path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" /></svg>}
            </button>
            {set.map((p, n) => (
              <button type="button" role="tab" key={p.ev.id} aria-selected={n === i} aria-label={p.title} className={"dd-th" + (n === i ? " on" : "")} onClick={() => { setPlay(false); go(n); }}>
                <Poster ev={p.ev} size="p" className="dd-thimg" />
              </button>
            ))}
          </div>
          <div className="dd-icons" role="group" aria-label="Engage">
            <button type="button" className={"dd-ic" + (d.isLiked(cur.ev) ? " like" : "")} aria-label="Like" aria-pressed={d.isLiked(cur.ev)} onClick={() => d.like(cur.ev)}>{Ic.heart(d.isLiked(cur.ev))}</button>
            <button type="button" className="dd-ic" aria-label="Comment on the Line" onClick={() => d.comment(cur.ev)}>{Ic.comment}</button>
            <button type="button" className="dd-ic" aria-label="Share" onClick={() => d.share(cur.ev)}>{Ic.share}</button>
            <button type="button" className="dd-ic dd-ic--end" aria-label={d.isSaved(cur.ev) ? "Unsave" : "Save"} aria-pressed={d.isSaved(cur.ev)} onClick={() => d.save(cur.ev)}>{Ic.save(d.isSaved(cur.ev))}</button>
          </div>
        </div>
      ) : (
      <div className="dd-cards" ref={row} role="tablist" aria-label="Happening now">
        {set.map((p, n) => (
          <button type="button" role="tab" key={p.ev.id} aria-selected={n === i} className={"dd-card" + (n === i ? " on" : "")} onClick={() => go(n)}>
            <Poster ev={p.ev} size="p" className="dd-cardimg" />
            <span>{dayWord(p.t, now) === "Tonight" || dayWord(p.t, now) === "Today" ? "" : dayWord(p.t, now).slice(0, 3) + " "}{timeWord(p.t).replace(" ", "").toLowerCase()}</span>
          </button>
        ))}
      </div>
      )}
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

const Dots = ({ onClick, label }: { onClick: () => void; label: string }) => (
  <button type="button" className="dd-dots" aria-label={label} onClick={onClick}><i /><i /><i /></button>
);
function Masonry({ items, open, share }: { items: Pick[]; open: (i: number) => void; share: (p: Pick) => void }) {
  const cols: { p: Pick; i: number; ar: string }[][] = [[], []];
  const h = [0, 0];
  items.forEach((p, i) => { const ar = ASPECTS[(i * 3 + 1) % ASPECTS.length]; const [a, b] = ar.split(" / ").map(Number); const c = h[0] <= h[1] ? 0 : 1; cols[c].push({ p, i, ar }); h[c] += b / a + 0.12; });
  return (
    <div className="dd-mas">
      {cols.map((col, ci) => (
        <div className="dd-col" key={ci}>
          {col.map(({ p, i, ar }) => (
            <figure key={p.ev.id}>
              <button type="button" className="dd-tile" style={{ aspectRatio: ar }} onClick={() => open(i)} aria-label={p.title}><Poster ev={p.ev} size="p" /></button>
              <Dots label={"More about " + p.title} onClick={() => share(p)} />
            </figure>
          ))}
        </div>
      ))}
    </div>
  );
}

/* Preload and decode a tile's image before it is shown, so a strip never paints blank tiles. */
function useDecoded(items: Pick[]) {
  const [ok, setOk] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    for (const p of items) {
      const src = posterUrl(p.ev, "p"); if (!src) continue;
      const im = new Image(); im.src = src;
      (im.decode ? im.decode() : Promise.resolve()).then(() => live && setOk((s) => new Set(s).add(p.ev.id))).catch(() => {});
    }
    return () => { live = false; };
  }, [items]);
  return ok;
}
function Strip({ vibe, items: all, open }: { vibe: Kind; items: Pick[]; open: (set: Pick[], i: number) => void }) {
  const ok = useDecoded(all);
  const items = useMemo(() => all.filter((p) => ok.has(p.ev.id)), [all, ok]);
  const pages: Pick[][] = []; for (let i = 0; i + 4 <= items.length; i += 4) pages.push(items.slice(i, i + 4));
  const scroller = useRef<HTMLDivElement>(null);
  if (!pages.length) return null; // fewer than 4 loaded images: skip the strip, never show blanks
  return (
    <section className="dd-ideas">
      <div className="dd-ideas-head">
        <div><p>More events for your night</p><h2>{VIBE[vibe]}</h2></div>
        <button type="button" className="dd-arrow" aria-label="Open" onClick={() => open(items, 0)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 12h15m-5.5-5.5L19 12l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
      <div className="dd-strips" ref={scroller}>
        {pages.map((pg, pi) => (
          <div className="dd-strip" key={pi}>
            {pg.map((p, k) => <button type="button" key={p.ev.id} className="dd-st" aria-label={p.title} onClick={() => open(items, pi * 4 + k)}><Poster ev={p.ev} size="p" /></button>)}
          </div>
        ))}
      </div>
    </section>
  );
}

export function DineD({ picks, d, now, header }: DirProps) {
  const m = useMemo(() => build(picks, now), [picks, now]);
  const [view, setView] = useState<{ set: Pick[]; i: number } | null>(null);
  const openSet = (set: Pick[]) => (i: number) => setView({ set, i });
  const [variant, setVariant] = useState<"cards" | "thumbs">("cards");
  useEffect(() => { const q = new URLSearchParams(window.location.search).get("now"); if (q === "thumbs" || q === "cards") setVariant(q); }, []);
  const close = useCallback(() => setView(null), []);
  useEffect(() => { if (view) { const y = window.scrollY; return () => window.scrollTo(0, y); } }, [view]);
  if (!picks.length) return <main className="dd">{header}<p className="dn-empty">Nothing on yet. Check back soon.</p></main>;
  return (
    <main className="dd">
      {header}
      <Opening set={m.now} now={now} open={openSet(m.now)} variant={variant} d={d} />
      <TopTen set={m.top} open={openSet(m.top)} />
      {m.blocks.map((b, bi) => b.kind === "strip"
        ? <Strip key={bi} vibe={b.vibe} items={b.items} open={(set, i) => setView({ set, i })} />
        : <Masonry key={bi} items={b.items} open={openSet(b.items)} share={(p) => d.share(p.ev)} />)}
      {view && <Viewer set={view.set} start={view.i} d={d} now={now} onClose={close} />}
    </main>
  );
}
