"use client";
/* Wine playlist post = a Spotify-style colourful card. The card colour is one solid colour taken from the current song's album cover (known average colour from the catalog,
   or sampled in the browser when the cover allows it); no blur, no gradient over the art, no shadows. Large rounded cover, bold title + artist, Spotify glyph,
   a round green play button that plays the song's real 30 s Apple Music preview right on the card (silent until tapped) with a thin progress line, and Open in Spotify.
   The side thumbnails are the other songs' covers (tap one to switch). Tapping the cover opens the full player. Green is only used for the play button. */
import { useEffect, useRef, useState } from "react";
import { SpotifyGlyph, PlayBlack, PauseBlack, useCoverColor } from "./wine-music";
import { lookupPreview, PREVIEW_CREDIT, type Preview } from "./wine-preview";
import { spotifyTrackUrl, type SharedPlaylist } from "./wine-music-services";

const mmss = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const ExtI = () => <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden><path d="M4.2 2.4H2.6A.9.9 0 0 0 1.7 3.3v6.1a.9.9 0 0 0 .9.9h6.1a.9.9 0 0 0 .9-.9V7.8M7 1.7h3.3V5M10.3 1.7 5.4 6.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
let current: HTMLAudioElement | null = null; // only one card plays at a time

export function WineMusicCard({ pl, title, who, onOpenPlayer }: { pl: SharedPlaylist; title: string; who: string; onOpenPlayer: () => void }) {
  const tracks = pl.tracks;
  const [i, setI] = useState(0);
  const t = tracks[i];
  const art = t.art ?? pl.cover;
  const [r, g, b] = useCoverColor(art, t.rgb, true);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [pv, setPv] = useState<Preview | null | undefined>(undefined); // undefined = not looked up yet, null = none found
  const audio = useRef<HTMLAudioElement>(null);
  const want = useRef(false); // keep playing across song changes once the person has tapped play
  useEffect(() => () => { audio.current?.pause(); }, []);
  const load = async (idx: number, autoplay: boolean) => {
    const a = audio.current; if (!a) return;
    a.pause(); setPos(0); setPv(undefined);
    const p = await lookupPreview(tracks[idx]).catch(() => null);
    setPv(p);
    if (p && autoplay) { a.src = p.url; try { if (current && current !== a) current.pause(); current = a; await a.play(); } catch { setPlaying(false); want.current = false; } }
  };
  const toggle = () => {
    const a = audio.current; if (!a) return;
    if (playing) { want.current = false; a.pause(); return; }
    want.current = true;
    if (pv && a.src === pv.url) { if (current && current !== a) current.pause(); current = a; void a.play().catch(() => {}); } else void load(i, true);
  };
  const pick = (n: number) => { if (n === i) { toggle(); return; } setI(n); void load(n, want.current); };
  const next = () => { const n = (i + 1) % tracks.length; setI(n); void load(n, true); };
  const credit = playing || pos > 0 ? PREVIEW_CREDIT + " · " + mmss(pos) : pv === null ? "No preview found for this song" : pv === undefined && want.current ? "Finding a preview…" : "Tap play for a 30 s preview";
  return (
    <>
      <div className="wf-face wf-mcard" style={{ ["--mc" as string]: "rgb(" + Math.round(r) + "," + Math.round(g) + "," + Math.round(b) + ")" }}>
        <div className="wf-mcard__top">
          <span className="wf-mcard__sp">{t.spotifyId ? <SpotifyGlyph size={20} /> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 18V6l10-2v12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><circle cx="6.5" cy="18" r="2.5" fill="currentColor" /><circle cx="16.5" cy="16" r="2.5" fill="currentColor" /></svg>}<b>Playlist</b></span>
          <a className="wf-mcard__open" href={t.spotifyId || !t.am ? spotifyTrackUrl(t) : t.am} target="_blank" rel="noopener noreferrer" aria-label={"Open " + t.title + (t.spotifyId || !t.am ? " in Spotify" : " in Apple Music")}>{t.spotifyId || !t.am ? "Open in Spotify" : "Open in Apple Music"} <ExtI /></a>
        </div>
        <button type="button" className="wf-mcard__art" onClick={onOpenPlayer} aria-label={title + ", tap in"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art} alt="" draggable={false} />
        </button>
        <div className="wf-mcard__row">
          <div className="wf-mcard__t">
            <b>{t.title}</b>
            <span>{t.artist}</span>
          </div>
          <button type="button" className="wf-mcard__play" onClick={toggle} aria-label={(playing ? "Pause " : "Play a preview of ") + t.title}>{playing ? <PauseBlack /> : <PlayBlack />}</button>
        </div>
        <div className="wf-mcard__bar" aria-hidden><i style={{ width: Math.min(100, (pos / 30) * 100) + "%" }} /></div>
        {t.note && <p className="wf-mcard__aw">{t.note}</p>}
        <p className="wf-mcard__c">{credit}</p>
        <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} onEnded={next} />
      </div>
      <ul className="wf-sides" aria-label="Songs in this playlist">
        {tracks.map((s, n) => (
          <li key={s.id}>
            <button type="button" className={"wf-side" + (n === i ? " is-on" : "")} aria-pressed={n === i} aria-label={s.title + " by " + s.artist} onClick={() => pick(n)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="wf-side-media" src={s.art ?? pl.cover} alt="" draggable={false} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
