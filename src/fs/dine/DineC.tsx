"use client";
/* Direction C, "the countdown": a week of drops, one per day, each with a live countdown. Mono caps, cream and olive.
   Borrows from 818 Tequila (cream paper, deep olive, mono caps, bold numerals) and Apple (one product per block). Reserve holds your seat; the block flips to olive. */
import { useEffect, useMemo, useState } from "react";
import { Actions, Ic, Poster } from "./parts";
import { dayId, dayNum, dayShort, dayWord, kindLabel, monthShort, timeWord, type Pick } from "./curate";
import type { DirProps } from "./DineScreen";

function useTick() { const [t, setT] = useState(() => Date.now()); useEffect(() => { const i = window.setInterval(() => setT(Date.now()), 1000); return () => window.clearInterval(i); }, []); return t; }
const pad = (n: number) => String(n).padStart(2, "0");
function count(ms: number) {
  if (ms <= 0) return "NOW";
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return (d ? d + "D " : "") + pad(h) + ":" + pad(m) + ":" + pad(s % 60);
}

export function DineC({ picks, d, now, header }: DirProps) {
  const tick = useTick();
  /* one drop per day: the best-ranked pick for each local day, in date order */
  const days = useMemo(() => {
    const m = new Map<string, Pick>();
    for (const p of [...picks].sort((a, b) => b.score - a.score)) { const k = dayId(p.t); if (!m.has(k)) m.set(k, p); }
    return [...m.values()].sort((a, b) => a.t - b.t).slice(0, 7);
  }, [picks]);
  return (
    <main className="dnc">
      {header}
      <header className="dnc-head">
        <p className="dnc-eyebrow">The week ahead</p>
        <h1 className="dnc-h">{days.length} drops.<br />One a day.</h1>
        <ol className="dnc-strip" aria-label="Days">
          {days.map((p) => <li key={p.ev.id}><a href={"#d-" + p.ev.id.replace(/[^a-z0-9]/gi, "")}><b>{dayNum(p.t)}</b><span>{dayShort(p.t)}</span></a></li>)}
        </ol>
      </header>
      {days.map((p) => {
        const done = d.isIn(p.ev);
        return (
          <article key={p.ev.id} id={"d-" + p.ev.id.replace(/[^a-z0-9]/gi, "")} className={"dnc-day" + (done ? " is-in" : "")}>
            <div className="dnc-top">
              <div className="dnc-date"><b>{dayNum(p.t)}</b><span>{monthShort(p.t)}<br />{dayShort(p.t)}</span></div>
              <p className="dnc-clock"><small>{dayWord(p.t, now) === "Tonight" ? "Tonight" : "Opens in"}</small><time>{count(p.t - tick)}</time></p>
            </div>
            <Poster ev={p.ev} className="dnc-img" />
            <p className="dnc-meta">{timeWord(p.t)} · {kindLabel(p.kind)}</p>
            <h2 className="dnc-title">{p.title}</h2>
            <p className="dnc-venue">{p.venue}{p.host && p.venue !== p.host ? " — " + p.host : ""}</p>
            <div className="dnc-row">
              <Actions ev={p.ev} d={d} />
              <button type="button" className={"dnc-cta" + (done ? " done" : "")} onClick={() => (done ? d.unreserve(p.ev) : d.reserve(p.ev))} aria-pressed={done}>
                {done ? <>{Ic.check}<span>Seat held</span></> : <span>Hold my seat</span>}
              </button>
            </div>
            {done && <p className="dnc-stub"><span>Seat held</span><span>{dayShort(p.t)} {dayNum(p.t)} · {timeWord(p.t)}</span><span>{p.venue}</span></p>}
          </article>
        );
      })}
    </main>
  );
}
