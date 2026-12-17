"use client";
/* Expanded Top 10 card: tapping any Top 10 card (sports posters, the NFL card, the "Top 10 this week" trailers) opens this full-screen detail.
   The clip keeps playing at the top (it owns the sound while open, Netflix style), then the rank, the name, every stat, the source and its date,
   the clip credit and, for events, Pull up / Tap in / Remind. Closes with the X, Escape, or a swipe down. Monochrome: no orange, no red, no blur. */
import { useEffect, useRef, type ReactNode } from "react";
import { Trailer } from "./Trailer";
import { useSound, useSoundOwner } from "./sound";
import { Ic } from "./parts";

const X = <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;

export type DetailItem = {
  key: string;
  rank: number;
  kicker: string;               // e.g. "Top 10 in the NFL" or "Top 10 this week"
  title: string;
  stats: [string, string][];
  vid?: string | null;          // YouTube id or hosted file
  start?: number;
  still?: string | null;        // poster frame while the clip loads
  mono?: boolean;               // sports clips play black-and-white like their cards
  source?: { label: string; url?: string | null } | null;
  credit?: { label: string; url?: string | null } | null;
  note?: string | null;
};

export function Top10Detail({ item, light = false, onClose, actions }: { item: DetailItem; light?: boolean; onClose: () => void; actions?: ReactNode }) {
  const own = useSoundOwner("detail:" + item.key, true);
  const [soundOn, toggleSound] = useSound();
  const sheet = useRef<HTMLDivElement>(null);
  const y0 = useRef<number | null>(null);
  useEffect(() => {
    const h = document.documentElement; h.classList.add("dd-lock");
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => { h.classList.remove("dd-lock"); window.removeEventListener("keydown", k); };
  }, [onClose]);
  const onStart = (e: React.TouchEvent) => { y0.current = (sheet.current?.scrollTop || 0) <= 0 ? e.touches[0].clientY : null; };
  const onMove = (e: React.TouchEvent) => {
    if (y0.current == null || !sheet.current) return;
    const dy = e.touches[0].clientY - y0.current;
    sheet.current.style.transform = dy > 0 ? "translateY(" + dy + "px)" : "";
  };
  const onEnd = (e: React.TouchEvent) => {
    if (y0.current == null || !sheet.current) return;
    const dy = e.changedTouches[0].clientY - y0.current; y0.current = null;
    if (dy > 90) onClose(); else sheet.current.style.transform = "";
  };
  return (
    <div className={"tdx" + (light ? " tdx--light" : "")} role="dialog" aria-modal="true" aria-label={item.kicker + ": No. " + item.rank + " " + item.title}
      ref={sheet} onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd}>
      <div className={"tdx-media" + (item.mono ? " mono" : "")}>
        {item.still && <img src={item.still} alt="" decoding="async" />}
        {item.vid && <Trailer id={item.vid} muted={!own} start={item.start ?? 0} role="active" />}
        <span className="tdx-grab" aria-hidden />
        <button type="button" className="tdx-x" aria-label="Close" onClick={onClose}>{X}</button>
        {item.vid && <button type="button" className="tdx-mute" data-sound-toggle aria-label={soundOn ? "Mute" : "Unmute"} aria-pressed={soundOn} onClick={toggleSound}>{soundOn ? Ic.sound : Ic.muted}</button>}
      </div>
      <div className="tdx-body">
        <p className="tdx-kicker">{item.kicker}</p>
        <div className="tdx-head"><span className="tdx-rank">{item.rank}</span><h2>{item.title}</h2></div>
        {item.stats.length > 0 && (
          <ul className="tdx-stats">{item.stats.map(([k, v]) => <li key={k}><b>{k}</b><span>{v}</span></li>)}</ul>
        )}
        {item.note && <p className="tdx-note">{item.note}</p>}
        {actions && <div className="tdx-acts">{actions}</div>}
        <div className="tdx-meta">
          {item.source && <p>Source: {item.source.url ? <a href={item.source.url} target="_blank" rel="noopener noreferrer">{item.source.label}</a> : item.source.label}</p>}
          {item.credit && <p>Clip: {item.credit.url ? <a href={item.credit.url} target="_blank" rel="noopener noreferrer">{item.credit.label}</a> : item.credit.label}</p>}
        </div>
      </div>
    </div>
  );
}
