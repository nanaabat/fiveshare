"use client";
/* Wine "Join" sheet: Join playlist / Collaborative playlist / Blend / Jam (all plain link-outs to Spotify, no API) + Share a playlist.
   Built to Jesse's Spotify "create" sheet: a rounded sheet floating with side margins above the dock, rows of a 46px circular grey icon well with a white
   line icon, bold white title, grey subtitle, a green pill where useful; the dock's right item is replaced by a white circular X while it is open.
   GLASS: this sheet and the player's Listen together panel are the ONLY places in Wine that blur (translucent grey + backdrop blur + slight saturation,
   like the reference). Everything else stays flat. Rows whose link the poster did not add are shown dimmed and do nothing. */
import { useEffect, useLayoutEffect, useState } from "react";
import { NoteI, PeopleI, BlendI, JamI, UploadI } from "./wine-music";
import type { JoinCtx } from "./wine-music-services";

const XI = () => <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden><path d="M3.2 3.2l11.6 11.6M14.8 3.2 3.2 14.8" stroke="#000" strokeWidth="2.1" strokeLinecap="round" /></svg>;

type Row = { key: string; icon: React.ReactNode; title: string; sub: string; href?: string; on: boolean; pill?: string; act?: () => void };

export function WineJoinSheet({ ctx, onClose, onShare, top }: { ctx: JoinCtx; onClose: () => void; onShare: () => void; top?: boolean }) {
  const [pos, setPos] = useState<{ cx: number; cy: number; floor: number } | null>(null);
  useLayoutEffect(() => {
    // the X sits exactly where the dock's right item (Vibe) is; the sheet floats 17px above it, like the reference
    const el = document.querySelector<HTMLElement>('.wf-dock [data-tab="vibe"]');
    if (el) { const r = el.getBoundingClientRect(); const d = document.querySelector<HTMLElement>('.wf-dock')?.getBoundingClientRect(); setPos({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, floor: d ? d.top + d.height / 2 : r.top }); }
    else setPos({ cx: window.innerWidth - 49, cy: window.innerHeight - 120, floor: window.innerHeight - 120 });
  }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const k = ctx.kind;
  const rows: Row[] = [
    { key: "pl", icon: <NoteI />, title: "Join playlist", sub: k === "blend" ? "This post is a Blend, not a playlist" : "Open this playlist in your Spotify", href: ctx.playlistUrl, on: k !== "blend" },
    { key: "co", icon: <PeopleI />, title: "Collaborative playlist", sub: k === "collaborative" ? "Join and add songs together with friends" : "The host hasn't shared an invite", href: ctx.playlistUrl, on: k === "collaborative" },
    { key: "bl", icon: <BlendI />, title: "Blend", sub: k === "blend" ? "Combine your friends' tastes into a playlist" : "The host hasn't shared a Blend", href: ctx.playlistUrl, on: k === "blend" },
    { key: "jam", icon: <JamI />, title: "Jam", sub: ctx.jamUrl ? "Listen together from anywhere" : "The host hasn't started a Jam", href: ctx.jamUrl, on: !!ctx.jamUrl, pill: "Premium" },
    { key: "sh", icon: <UploadI />, title: "Share a playlist", sub: "Paste a Spotify playlist, Blend or Jam link", on: true, act: () => { onClose(); onShare(); } },
  ];
  const bottom = pos ? window.innerHeight - (pos.cy - 20 - 17) : 200;
  return (
    <div className={"wjs" + (top ? " wjs--top" : "")}>
      <button type="button" className="wjs__dim" aria-label="Close" onClick={onClose} />
      {pos && !top && <div className="wjs__floor" style={{ top: pos.floor }} aria-hidden />}
      <div className="wjs__sheet wf-glass" role="dialog" aria-label="Join on Spotify" style={{ bottom }}>
        <ul>
          {rows.map((r) => {
            const body = (
              <>
                <span className="wjs__well">{r.icon}</span>
                <span className="wjs__t"><b>{r.title}{r.pill && <em className="wjs__pill">{r.pill}</em>}</b><small>{r.sub}</small></span>
              </>
            );
            return (
              <li key={r.key}>
                {r.act ? <button type="button" className="wjs__row" onClick={r.act}>{body}</button>
                  : r.on && r.href ? <a className="wjs__row" href={r.href} target="_blank" rel="noopener noreferrer" onClick={onClose}>{body}</a>
                  : <div className="wjs__row is-off" aria-disabled="true">{body}</div>}
              </li>
            );
          })}
        </ul>
      </div>
      {pos && <button type="button" className="wjs__x" aria-label="Close" style={{ left: pos.cx - 20, top: pos.cy - 20 }} onClick={onClose}><XI /></button>}
    </div>
  );
}
