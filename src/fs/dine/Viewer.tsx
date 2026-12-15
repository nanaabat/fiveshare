"use client";
/* Full-screen event view, Instagram post / Reels style: full-bleed image, vertical swipe to the next event in the set,
   icon-only engagement down the right side, name / date / place at the bottom, one Reserve button. Plain gradient at the bottom for legibility, no blur. */
import { useEffect, useRef } from "react";
import { Ic, Poster, type DineState } from "./parts";
import { dayWord, decode, kindLabel, timeWord, type Pick } from "./curate";

export function Viewer({ set, start, d, now, onClose }: { set: Pick[]; start: number; d: DineState; now: number; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = document.documentElement; h.classList.add("dd-lock");
    const el = ref.current; if (el) el.scrollTop = start * el.clientHeight;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => { h.classList.remove("dd-lock"); window.removeEventListener("keydown", k); };
  }, [start, onClose]);
  return (
    <div className="ddv" role="dialog" aria-modal="true" aria-label="Event">
      <button type="button" className="ddv-x" aria-label="Close" onClick={onClose}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg></button>
      <div className="ddv-scroll" ref={ref}>
        {set.map((p) => {
          const poster = Boolean(p.ev.tags?.includes("poster")), synth = Boolean(p.ev.tags?.includes("synthetic"));
          const done = d.isIn(p.ev), liked = d.isLiked(p.ev), saved = d.isSaved(p.ev);
          return (
            <section key={p.ev.id} className="ddv-slide" aria-label={p.title}>
              <Poster ev={p.ev} className="ddv-img" />
              <div className="ddv-shade" aria-hidden />
              <div className="ddv-rail" role="group" aria-label="Engage">
                <button type="button" className={"ddv-act" + (liked ? " like" : "")} aria-label={liked ? "Unlike" : "Like"} aria-pressed={liked} onClick={() => d.like(p.ev)}>{Ic.heart(liked)}</button>
                {!synth && <button type="button" className="ddv-act" aria-label="Comment on the Line" onClick={() => { onClose(); d.comment(p.ev); }}>{Ic.comment}</button>}
                <button type="button" className="ddv-act" aria-label="Share" onClick={() => d.share(p.ev)}>{Ic.share}</button>
                <button type="button" className="ddv-act" aria-label={saved ? "Unsave" : "Save"} aria-pressed={saved} onClick={() => d.save(p.ev)}>{Ic.save(saved)}</button>
              </div>
              <div className={"ddv-info" + (poster ? " is-poster" : "")}>
                {!poster && <><p className="ddv-kicker">{kindLabel(p.kind)}</p>
                <h2 className="ddv-title">{p.title}</h2>
                <p className="ddv-meta">{p.nodate ? p.venue : dayWord(p.t, now) + " · " + timeWord(p.t) + " · " + p.venue}</p>
                {p.ev.snippet && <p className="ddv-snip">{decode(p.ev.snippet)}</p>}</>}
                {!p.nodate && <button type="button" className={"ddv-cta" + (done ? " done" : "")} aria-pressed={done} onClick={() => (done ? d.unreserve(p.ev) : d.reserve(p.ev))}>
                  {done ? <>{Ic.check}<span>You’re in</span></> : <span>Reserve</span>}
                </button>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
