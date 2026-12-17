"use client";
/* v12 full-screen viewer, Instagram Reels style. Tapping a card's media expands it from the card's position into a full-screen vertical viewer.
   Swipe up / down moves between this post's similar items (the side rail's items, 5+), playback ending auto-advances, and the rail stays available on the right.
   Swipe down on the first item, or the back arrow, closes back to the card. Uses the same players (WineYt / WineVid) and so the single global player controller. */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RailItem } from "./wine-data";
const PHOTO_MS = 5000;

export function WineViewer({ items, startId, from, render, onChange, onClose, theme }: {
  items: RailItem[]; startId: string; from: DOMRect | null; theme: string;
  render: (it: RailItem, active: boolean, onEnded: () => void) => React.ReactNode;
  onChange?: (id: string) => void; onClose: () => void;
}) {
  const [i, setI] = useState(Math.max(0, items.findIndex((x) => x.id === startId)));
  const [phase, setPhase] = useState<"in" | "open" | "out">("in");
  const root = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; x: number; t: number } | null>(null);
  const [drag, setDrag] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setPhase("open")); const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { cancelAnimationFrame(id); document.body.style.overflow = prev; }; }, []);
  const close = () => { setPhase("out"); window.setTimeout(onClose, 260); };
  const go = (n: number) => { if (n < 0 || n >= items.length) return; setI(n); onChange?.(items[n].id); };
  const down = (e: React.PointerEvent) => { start.current = { y: e.clientY, x: e.clientX, t: Date.now() }; };
  const move = (e: React.PointerEvent) => { if (!start.current) return; const dy = e.clientY - start.current.y; if (Math.abs(dy) > 8) setDrag(dy); };
  const up = () => {
    const dy = drag; setDrag(0); start.current = null;
    if (dy < -60) go(i + 1);
    else if (dy > 60) { if (i === 0) close(); else go(i - 1); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); if (e.key === "ArrowDown") go(i + 1); if (e.key === "ArrowUp") go(i - 1); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const vw = typeof window !== "undefined" ? window.innerWidth : 393, vh = typeof window !== "undefined" ? window.innerHeight : 852;
  const closed = phase !== "open";
  const tf = closed && from ? "translate(" + (from.left + from.width / 2 - vw / 2) + "px," + (from.top + from.height / 2 - vh / 2) + "px) scale(" + (from.width / vw).toFixed(3) + "," + (from.height / vh).toFixed(3) + ")" : "translate(0," + drag * 0.4 + "px)";
  const it = items[i];
  // v12 polish: auto-advance when the clip ends (wraps to the first item); photos advance after PHOTO_MS.
  const advance = () => { if (items.length < 2) return; const n = (i + 1) % items.length; setI(n); onChange?.(items[n].id); };
  const advanceRef = useRef(advance); advanceRef.current = advance;
  const isPhoto = !it.clip.yt && !it.clip.video;
  useEffect(() => { if (!isPhoto || items.length < 2) return; const t = window.setTimeout(() => advanceRef.current(), PHOTO_MS); return () => window.clearTimeout(t); }, [i, isPhoto, items.length]);
  const node = (
    <div ref={root} className={"wfv" + (closed ? " is-closed" : "")} data-wine-theme={theme} role="dialog" aria-modal="true" aria-label="Full screen">
      <div className="wfv__stage" style={{ transform: tf, borderRadius: closed ? 14 : 0 }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="wfv__media" key={it.id}>{render(it, true, () => advanceRef.current())}</div>
      </div>
      <button type="button" className="wfv__back" aria-label="Back" onClick={close}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M15 5l-7 7 7 7" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <ul className="wf-sides wfv__rail" aria-label="More like this">
        {items.map((x, n) => (
          <li key={x.id}>
            <button type="button" className={"wf-side" + (n === i ? " is-on" : "")} aria-pressed={n === i} aria-label={x.title} onClick={() => go(n)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="wf-side-media" src={x.poster} alt="" draggable={false} />
            </button>
          </li>
        ))}
      </ul>
      <div className="wfv__cap"><b>{(it.head?.name || "").toLocaleLowerCase()}</b> {it.title.split(" · ")[0]}</div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(node, document.body) : null;
}
