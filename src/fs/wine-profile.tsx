"use client";
/* Wine music profile (MOCKUP people, REAL songs). Spotify-style: big round avatar over a colour sampled from it fading to dark, bold name, follower line,
   green round play (green is for play only), Follow. Sections: Top artists this month (round photos, horizontal scroll), Top tracks (numbered rows: cover,
   title, artist, duration, Open in Spotify; tap a row and the song plays inline: its OFFICIAL music video in YouTube's player, 16:9, or, when there is no
   verified official video, the 30s Apple Music preview over the cover art), Public playlists (Apple Music-style 2-column grid of square covers with
   title + subtitle below). Opens from a listener / host avatar or name in the player and on playlist posts. No blur. */
import { useEffect, useRef, useState } from "react";
import { ARTIST_IMG } from "./wine-music-catalog";
import { SpotifyGlyph, useCoverColor, PlayBlack, PauseBlack } from "./wine-music";
import { track, profileFor, spotifyTrackUrl, spotifyPlaylistUrl, type MusicTrack } from "./wine-music-services";
import { lookupPreview, PREVIEW_CREDIT, type Preview } from "./wine-preview";
import { YtPlayer, ytWatchUrl } from "./wine-yt";

const mmss = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const Back = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden><path d="M10.5 2.5 5 8l5.5 5.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Film = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="2" /><path d="M10 9.5v5l4.5-2.5-4.5-2.5Z" fill="currentColor" /></svg>;

/** Inline player for one top track: official music video if verified, else the iTunes 30s preview over the cover art. */
function PreviewStage({ t }: { t: MusicTrack }) {
  const [pv, setPv] = useState<Preview | null | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [pt, setPt] = useState(0);
  const a = useRef<HTMLAudioElement>(null);
  useEffect(() => { let live = true; void lookupPreview(t).then((p) => { if (live) setPv(p); }); return () => { live = false; a.current?.pause(); }; }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = () => { const el = a.current; if (!el || !pv) return; if (!playing) { if (el.getAttribute("src") !== pv.url) el.src = pv.url; void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false)); } else { el.pause(); setPlaying(false); } };
  const c = t.rgb ?? [60, 60, 60];
  return (
    <div className="wpf__prev" style={{ background: "rgb(" + Math.round(c[0] * 0.5) + "," + Math.round(c[1] * 0.5) + "," + Math.round(c[2] * 0.5) + ")" }}>
      <audio ref={a} preload="none" onTimeUpdate={(e) => setPt(e.currentTarget.currentTime)} onEnded={() => { setPlaying(false); setPt(0); }} onError={() => { setPv(null); setPlaying(false); }} />
      <div className="wpf__prev-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {t.art && <img src={t.art} alt="" draggable={false} />}
        <button type="button" className="wpf__prev-play" aria-label={(playing ? "Pause " : "Play a preview of ") + t.title} disabled={!pv} onClick={toggle}>{playing ? <PauseBlack /> : <PlayBlack />}</button>
      </div>
      <div className="wpf__prev-bar" aria-hidden><i style={{ width: (pt / 30) * 100 + "%" }} /></div>
      <p className="wpf__prev-c">{pv ? PREVIEW_CREDIT + " · " + mmss(pt) + " / 0:30" : pv === undefined ? "Finding a preview…" : "No preview found for this song"}</p>
    </div>
  );
}

export function WineProfile({ handle, onClose }: { handle: string; onClose: () => void }) {
  const p = profileFor(handle);
  const [r, g, b] = useCoverColor(p.avatar);
  const [open, setOpen] = useState<string | null>(null);
  const [follow, setFollow] = useState(false);
  const tracks = p.topTracks.map((id) => track(id));
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const style = { "--wpf-a": "rgb(" + r + "," + g + "," + b + ")" } as React.CSSProperties;
  return (
    <div className="wpf" style={style} role="dialog" aria-label={p.name + "'s music profile"}>
      <div className="wpf__scroll">
        <header className="wpf__top">
          <button type="button" className="wpf__back" aria-label="Back" onClick={onClose}><Back /></button>
        </header>
        <div className="wpf__hero">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="wpf__av" src={p.avatar} alt="" draggable={false} />
          <h1 className="wpf__name">{p.name}</h1>
          <p className="wpf__sub">{p.followers} followers · {p.following} following <span className="wpf__ex">Example</span></p>
          <div className="wpf__acts">
            <button type="button" className={"wpf__follow" + (follow ? " is-on" : "")} aria-pressed={follow} onClick={() => setFollow(!follow)}>{follow ? "Following" : "Follow"}</button>
            <a className="wpf__more" href={"https://open.spotify.com/search/" + encodeURIComponent(p.name)} target="_blank" rel="noopener noreferrer" aria-label="Open in Spotify" title="Open in Spotify"><SpotifyGlyph size={22} /></a>
            <button type="button" className="wpf__play" aria-label={"Play " + p.name + "'s top track"} onClick={() => setOpen(tracks[0].id)}><PlayBlack /></button>
          </div>
        </div>

        <section className="wpf__sec" aria-label="Top artists this month">
          <h2>Top artists this month</h2>
          <p className="wpf__note">Example data</p>
          <ul className="wpf__artists">
            {p.topArtists.map((n) => (
              <li key={n}><span className="wpf__artist"><span className="wpf__artist-i">{ARTIST_IMG[n] ? <img src={ARTIST_IMG[n]} alt="" loading="lazy" draggable={false} /> : n[0]}</span><b>{n}</b><small>Artist</small></span></li>
            ))}
          </ul>
        </section>

        <section className="wpf__sec" aria-label="Top tracks this month">
          <h2>Top tracks this month</h2>
          <ol className="wpf__tracks">
            {tracks.map((t, i) => (
              <li key={t.id} className={open === t.id ? "is-open" : ""}>
                <div className="wpf__row">
                  <button type="button" className="wpf__row-b" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
                    <span className="wpf__n">{i + 1}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="wpf__th" src={t.art} alt="" loading="lazy" draggable={false} />
                    <span className="wpf__t">
                      <b>{t.title}</b>
                      <small>{t.explicit && <span className="wp__ex">E</span>}<span>{t.artist}</span></small>
                      {t.yt && <em className="wpf__mv"><Film /> Music video</em>}
                    </span>
                    <span className="wpf__d">{mmss(t.secs)}</span>
                  </button>
                  <a className="wpf__sp" href={spotifyTrackUrl(t)} target="_blank" rel="noopener noreferrer" aria-label={"Open " + t.title + " in Spotify"} title="Open in Spotify"><SpotifyGlyph size={22} /></a>
                </div>
                {open === t.id && (
                  <div className="wpf__stage">
                    {t.yt ? (
                      <>
                        <YtPlayer id={t.yt.id} title={t.title + " (official music video)"} autoStart={false} />
                        <p className="wpf__cap">Official music video · {t.yt.channel} · <a href={ytWatchUrl(t.yt.id)} target="_blank" rel="noopener noreferrer">YouTube</a></p>
                      </>
                    ) : <PreviewStage t={t} />}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section className="wpf__sec" aria-label="Public playlists">
          <h2>Public playlists</h2>
          <ul className="wpf__pls">
            {p.playlists.map((pl) => (
              <li key={pl.id}>
                <a className="wpf__pl" href={spotifyPlaylistUrl({ title: pl.title })} target="_blank" rel="noopener noreferrer" aria-label={"Open " + pl.title + " in Spotify"}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pl.cover} alt="" loading="lazy" draggable={false} />
                  <b>{pl.title}</b><small>{pl.sub}</small>
                </a>
              </li>
            ))}
          </ul>
        </section>
        <p className="wpf__fine">Mockup: the people, follower counts and playlists are examples. The songs are real; each Spotify icon opens the full song in your own Spotify.</p>
      </div>
    </div>
  );
}
