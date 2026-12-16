"use client";
/* Wine "Join" sheet: Join playlist / Collaborative playlist / Blend / Jam (all plain link-outs to Spotify, no API) + Share a playlist.
   Built to Jesse's Spotify "create" sheet: a rounded sheet floating with side margins above the dock, rows of a 46px circular grey icon well with a white
   line icon, bold white title, grey subtitle, a green pill where useful; the dock's right item is replaced by a white circular X while it is open.
   GLASS: this sheet and the player's Listen together panel are the ONLY places in Wine that blur (translucent grey + backdrop blur + slight saturation,
   like the reference). Everything else stays flat. Rows whose link the poster did not add are shown dimmed and do nothing. */
import { useEffect, useLayoutEffect, useState } from "react";
import { NoteI, PeopleI, BlendI, JamI, UploadI } from "./wine-music";
import type { JoinCtx } from "./wine-music-services";
import { shareLink } from "./wine-actions";

const PlusRI = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.4" stroke="#fff" strokeWidth="1.7" /><path d="M12 8.4v7.2M8.4 12h7.2" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" /></svg>;
const XI = () => <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden><path d="M3.2 3.2l11.6 11.6M14.8 3.2 3.2 14.8" stroke="#000" strokeWidth="2.1" strokeLinecap="round" /></svg>;

/** One row. example: true = the link is an EXAMPLE (not a verified real page): the subtitle says so. */
export type SheetRow = { key: string; icon: React.ReactNode; title: string; sub: string; href?: string; on: boolean; pill?: string; act?: () => void; example?: boolean };
type Row = SheetRow;
/** A per-post action sheet (rows built by buildActions in wine-actions.tsx). Playlist posts pass a JoinCtx instead and get the Spotify rows. */
export type ActionNote = { text: string; url?: string };
export type ActionCtx = { type: "actions"; title: string; rows: SheetRow[]; notes?: ActionNote[] };
export const NotesInfo = ({ notes }: { notes?: ActionNote[] }) => notes && notes.length ? <div className="wjs__info" role="note">{notes.map((n, i) => <p key={i}>{n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">{n.text}</a> : n.text}</p>)}</div> : null;

export function WineJoinSheet({ ctx, onClose, onShare, top, onToast }: { ctx: JoinCtx | ActionCtx; onClose: () => void; onShare: () => void; top?: boolean; onToast?: (m: string) => void }) {
  const [pos, setPos] = useState<{ cx: number; cy: number; floor: number } | null>(null);
  useLayoutEffect(() => {
    // the X sits exactly where the dock's right item (Vibe) is; the sheet floats 17px above it, like the reference
    const el = document.querySelector<HTMLElement>('.wf-dock [data-tab="vibe"]');
    if (el) { const r = el.getBoundingClientRect(); const d = document.querySelector<HTMLElement>('.wf-dock')?.getBoundingClientRect(); setPos({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, floor: d ? d.top + d.height / 2 : r.top }); }
    else setPos({ cx: window.innerWidth - 49, cy: window.innerHeight - 120, floor: window.innerHeight - 120 });
  }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const notify = onToast ?? (() => {});
  const rows: Row[] = "type" in ctx ? ctx.rows : (() => {
    const k = ctx.kind;
    return [
      { key: "pl", icon: <NoteI />, title: "Join playlist", sub: k === "blend" ? "This post is a Blend, not a playlist" : "Open this playlist in your Spotify", href: ctx.playlistUrl, on: k !== "blend" },
      { key: "co", icon: <PeopleI />, title: "Collaborative playlist", sub: k === "collaborative" ? "Join and add songs together with friends" : "The host hasn't shared an invite", href: ctx.playlistUrl, on: k === "collaborative" },
      { key: "bl", icon: <BlendI />, title: "Blend", sub: k === "blend" ? "Combine your friends' tastes into a playlist" : "The host hasn't shared a Blend", href: ctx.playlistUrl, on: k === "blend" },
      { key: "jam", icon: <JamI />, title: "Jam", sub: ctx.jamUrl ? "Listen together from anywhere" : "The host hasn't started a Jam", href: ctx.jamUrl, on: !!ctx.jamUrl, pill: "Premium" },
      { key: "share", icon: <UploadI />, title: "Share", sub: "Send this playlist or copy its link", on: true, act: () => void shareLink(ctx.title, ctx.playlistUrl, notify) },
      { key: "sh", icon: <PlusRI />, title: "Post a playlist", sub: "Paste a Spotify playlist, Blend or Jam link", on: true, act: () => { onShare(); } },
    ] as Row[];
  })();
  const bottom = pos ? window.innerHeight - (pos.cy - 20 - 17) : 200;
  return (
    <div className={"wjs" + (top ? " wjs--top" : "")}>
      <button type="button" className="wjs__dim" aria-label="Close" onClick={onClose} />
      {pos && !top && <div className="wjs__floor" style={{ top: pos.floor }} aria-hidden />}
      <div className="wjs__sheet wf-glass" role="dialog" aria-label={"type" in ctx ? ctx.title : "Join on Spotify"} style={{ bottom }}>
        <ul>
          {rows.map((r) => {
            const body = (
              <>
                <span className="wjs__well">{r.icon}</span>
                <span className="wjs__t"><b>{r.title}{r.pill && <em className="wjs__pill">{r.pill}</em>}</b><small>{r.example ? r.sub + " · example" : r.sub}</small></span>
              </>
            );
            return (
              <li key={r.key}>
                {r.on && r.href ? <a className="wjs__row" href={r.href} target="_blank" rel="noopener noreferrer" onClick={() => { r.act?.(); onClose(); }}>{body}</a>
                  : r.on && r.act ? <button type="button" className="wjs__row" onClick={() => { onClose(); r.act!(); }}>{body}</button>
                  : <div className="wjs__row is-off" aria-disabled="true">{body}</div>}
              </li>
            );
          })}
        </ul>
        {"type" in ctx && <NotesInfo notes={ctx.notes} />}
      </div>
      {pos && <button type="button" className="wjs__x" aria-label="Close" style={{ left: pos.cx - 20, top: pos.cy - 20 }} onClick={onClose}><XI /></button>}
    </div>
  );
}
