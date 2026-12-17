"use client";
/* Direction B, "the menu": tonight's tasting menu. Warm paper, serif, centered, numbered courses. Reserve a seat; the card becomes "you're on the list".
   Borrows from Rhode (warm off-white, quiet lowercase-leaning chrome, big soft-cornered product image) and Apple (one clear action, generous space). */
import { Actions, Ic, Poster } from "./parts";
import { dayWord, fullDate, kindLabel, timeWord } from "./curate";
import type { DirProps } from "./DineScreen";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
const WORDS = ["", "One course", "Two courses", "Three courses", "Four courses", "Five courses", "Six courses", "Seven courses", "Eight courses", "Nine courses"];

export function DineB({ picks, d, now, header }: DirProps) {
  const first = picks[0];
  const tonight = first ? dayWord(first.t, now) === "Tonight" : true;
  return (
    <main className="dnb">
      {header}
      <header className="dnb-head">
        <p className="dnb-eyebrow">{tonight ? "Tonight’s menu" : "This week’s menu"}</p>
        <h1 className="dnb-date">{fullDate(first ? (tonight ? now : first.t) : now)}</h1>
        <p className="dnb-sub">{WORDS[Math.min(picks.length, 9)] || ""}, chosen for you. Reserve a seat.</p>
        <span className="dnb-rule" aria-hidden />
      </header>
      {picks.map((p, i) => {
        const done = d.isIn(p.ev);
        const hero = i === 0;
        return (
          <article key={p.ev.id} className={"dnb-course" + (hero ? " lead" : "") + (done ? " is-in" : "")}>
            {hero && <Poster ev={p.ev} className="dnb-img" />}
            <div className="dnb-text">
              <p className="dnb-no">{ROMAN[i]}<span>{dayWord(p.t, now)} · {timeWord(p.t)}</span></p>
              <h2 className="dnb-title">{p.title}</h2>
              <p className="dnb-venue">{p.venue}{p.host && p.venue !== p.host ? ", " + p.host : ""} <em>{kindLabel(p.kind)}</em></p>
              {!hero && <Poster ev={p.ev} size="p" className="dnb-thumb" />}
              <div className="dnb-row">
                <Actions ev={p.ev} d={d} />
                <button type="button" className={"dnb-cta" + (done ? " done" : "")} onClick={() => (done ? d.unreserve(p.ev) : d.reserve(p.ev))} aria-pressed={done}>
                  {done ? <>{Ic.check}<span>On the list</span></> : <span>Reserve a seat</span>}
                </button>
              </div>
              {done && <p className="dnb-conf">You’re on the list. See you at {p.venue}, {dayWord(p.t, now).toLowerCase()} at {timeWord(p.t)}.</p>}
            </div>
          </article>
        );
      })}
      <p className="dnb-end">That’s the menu.</p>
    </main>
  );
}
