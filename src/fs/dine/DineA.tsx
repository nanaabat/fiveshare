"use client";
/* Direction A, "the drop": one event per screen. Full-bleed image (deliberately cropped to fill), heavy uppercase type, one Reserve button.
   Borrows from Nike: black or white canvas, big product image, tight heavy caps, small quiet meta. */
import { Actions, Ic, Poster } from "./parts";
import { dayWord, kindLabel, timeWord } from "./curate";
import type { DirProps } from "./DineScreen";

export function DineA({ picks, d, now, header }: DirProps) {
  if (!picks.length) return <section className="dna-card">{header}<p className="dn-empty">Nothing on the menu yet. Check back soon.</p></section>;
  return (
    <main className="dna">
      {picks.map((p, i) => {
        const done = d.isIn(p.ev);
        return (
          <section key={p.ev.id} className="dna-card" data-in={done ? "1" : undefined} aria-label={p.title}>
            {i === 0 && header}
            <Poster ev={p.ev} className="dna-media" />
            <div className="dna-body">
              <p className="dna-kicker"><b>{dayWord(p.t, now)} {timeWord(p.t)}</b><span>{kindLabel(p.kind)}</span><i>{String(i + 1).padStart(2, "0")}/{String(picks.length).padStart(2, "0")}</i></p>
              <h2 className="dna-title">{p.title}</h2>
              <p className="dna-venue">{p.venue}{p.host && p.venue !== p.host ? " · " + p.host : ""}</p>
              <div className="dna-row">
                <Actions ev={p.ev} d={d} />
                <button type="button" className={"dna-cta" + (done ? " done" : "")} onClick={() => (done ? d.unreserve(p.ev) : d.reserve(p.ev))} aria-pressed={done}>
                  {done ? <>{Ic.check}<span>You’re in</span></> : <span>Reserve</span>}
                </button>
              </div>
            </div>
          </section>
        );
      })}
    </main>
  );
}
