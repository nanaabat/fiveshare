"use client";
/* Full-screen event view, Instagram post / Reels style: full-bleed image (or the official trailer, muted), vertical swipe to the next item in the set,
   icon-only rail on the right (like, repost, share, save), name / date / place at the bottom, then the actions: Tap in (or Get tickets / Visit) and Remind me.
   Sports items also get "Call it": a just-for-fun pick, no money. Plain gradient at the bottom for legibility, no blur. */
import { useEffect, useRef, useState } from "react";
import { Ic, Poster, type DineState } from "./parts";
import { Trailer } from "./Trailer";
import { useSound, useSoundOwner } from "./sound";
import { PlanButtons, FacesRow, type SheetReq } from "./PlanSheet";
import { planMode } from "./plan";
import { decode, ROW_LABEL, whenWord, kindLabel, type Pick } from "./curate";

export function Viewer({ set, start, d, now, onClose, onSheet }: { set: Pick[]; start: number; d: DineState; now: number; onClose: () => void; onSheet?: (r: SheetReq) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(start);
  const [soundOn, toggleSound] = useSound();
  const muted = !useSoundOwner("viewer", true);
  useEffect(() => {
    const h = document.documentElement; h.classList.add("dd-lock");
    const el = ref.current; if (el) el.scrollTop = start * el.clientHeight;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => { h.classList.remove("dd-lock"); window.removeEventListener("keydown", k); };
  }, [start, onClose]);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setCur(Number((e.target as HTMLElement).dataset.i)); }, { root: el, threshold: 0.6 });
    el.querySelectorAll("section").forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [set]);
  const hasVid = Boolean(set[cur]?.ev.video);
  return (
    <div className="ddv" role="dialog" aria-modal="true" aria-label="Event">
      <button type="button" className="ddv-x" aria-label="Close" onClick={onClose}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg></button>
      {hasVid && <button type="button" className="ddv-mute" data-sound-toggle aria-label={soundOn ? "Mute" : "Unmute"} aria-pressed={soundOn} onClick={toggleSound}>{soundOn ? Ic.sound : Ic.muted}</button>}
      <div className="ddv-scroll" ref={ref}>
        {set.map((p, i) => {
          const ev = p.ev;
          const synth = Boolean(ev.tags?.includes("synthetic"));
          const done = d.isIn(ev), liked = d.isLiked(ev), saved = d.isSaved(ev), rep = d.isReposted(ev), rem = d.isReminded(ev);
          const mine = d.callOf(ev);
          const label = ROW_LABEL[p.row || ""] || kindLabel(p.kind);
          const meta = [whenWord(p, now), p.venue].filter(Boolean).join(" \u00b7 ");
          return (
            <section key={ev.id} className="ddv-slide" data-i={i} aria-label={p.title}>
              <Poster ev={ev} className="ddv-img" />
              {ev.video && Math.abs(i - cur) <= 1 && <Trailer id={ev.mp4 || ev.video} muted={muted} start={ev.vstart ?? 32} role={i === cur ? "active" : "preload"} />}
              <div className="ddv-shade" aria-hidden />
              <div className="ddv-rail" role="group" aria-label="Engage">
                <button type="button" className={"ddv-act" + (liked ? " like" : "")} aria-label={liked ? "Unlike" : "Like"} aria-pressed={liked} onClick={() => d.like(ev)}>{Ic.heart(liked)}</button>
                <button type="button" className={"ddv-act" + (rep ? " on" : "")} aria-label={rep ? "Undo repost" : "Repost so friends can join"} aria-pressed={rep} onClick={() => d.repost(ev)}>{Ic.repost}</button>
                {!synth && <button type="button" className="ddv-act" aria-label="Comment on the Line" onClick={() => { onClose(); d.comment(ev); }}>{Ic.comment}</button>}
                <button type="button" className="ddv-act" aria-label="Share" onClick={() => d.share(ev)}>{Ic.share}</button>
                <button type="button" className="ddv-act" aria-label={saved ? "Unsave" : "Save"} aria-pressed={saved} onClick={() => d.save(ev)}>{Ic.save(saved)}</button>
              </div>
              <div className="ddv-info">
                <p className="ddv-kicker">{label}</p>
                <h2 className="ddv-title">{p.title}</h2>
                <p className="ddv-meta">{meta}</p>
                {ev.snippet && <p className="ddv-snip">{decode(ev.snippet)}</p>}
                {ev.pick && (
                  <div className="ddv-call" role="group" aria-label="Call it">
                    <p className="ddv-calltop"><b>Call it</b><span>Just for fun. No money, no bets.</span></p>
                    {mine ? (
                      <p className="ddv-callres">{Ic.check}<span>You called <b>{mine}</b>. Results after the game.</span><small>{d.tallyText(ev)}</small></p>
                    ) : (
                      <div className="ddv-callbtns">{ev.pick.map((s) => <button type="button" key={s} className="ddv-callbtn" onClick={() => d.call(ev, s)}>{s}</button>)}</div>
                    )}
                  </div>
                )}
                <FacesRow id={ev.id} mode={planMode(p)} />
                <div className="ddv-ctas">
                  {onSheet ? <PlanButtons p={p} cls="ddv-cta" ghost="ddv-cta ghost" onSheet={onSheet} /> : null}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
