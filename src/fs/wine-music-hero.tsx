"use client";
/* v12 music post, after Jesse's Ca$ino reference (v11/ref-music-casino.jpg): the artist leads, full-bleed.
   Media = the artist's OFFICIAL music video on their own channel (checked with YouTube oEmbed: author = the artist / their VEVO / label channel): its still, or a short muted
   loop of it on some posts (youtube-nocookie, same clean player as the feed). A colour grade (radial, from the still's own colours) sits over it. No blur.
   Top: a slim Apple Music style mini player with real state: title, E badge when explicit, artist (muted), thin scrubber with elapsed and remaining, white rewind / forward.
   Tap the picture to play or pause. Audio = the song's real 30 s iTunes preview. Bottom: the title, huge, dot-matrix on some posts. */
import { useEffect, useRef, useState } from "react";
import { lookupPreview, type Preview } from "./wine-preview";
import type { SharedPlaylist, MusicTrack } from "./wine-music-services";
import { WineYt } from "./wine-yt";
import { claimPlayback, releasePlayback } from "./wine-sound";

const mmss = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const rgb = (c: [number, number, number], a = 1) => "rgba(" + c.join(",") + "," + a + ")";
const Rew = () => <svg width="30" height="20" viewBox="0 0 30 20" aria-hidden><path d="M14 2.2v15.6c0 .7-.8 1.1-1.4.7L1.3 10.8a1 1 0 0 1 0-1.6L12.6 1.5c.6-.4 1.4 0 1.4.7Zm14 0v15.6c0 .7-.8 1.1-1.4.7L15.3 10.8a1 1 0 0 1 0-1.6l11.3-7.7c.6-.4 1.4 0 1.4.7Z" fill="currentColor" /></svg>;
const Fwd = () => <svg width="30" height="20" viewBox="0 0 30 20" aria-hidden style={{ transform: "scaleX(-1)" }}><path d="M14 2.2v15.6c0 .7-.8 1.1-1.4.7L1.3 10.8a1 1 0 0 1 0-1.6L12.6 1.5c.6-.4 1.4 0 1.4.7Zm14 0v15.6c0 .7-.8 1.1-1.4.7L15.3 10.8a1 1 0 0 1 0-1.6l11.3-7.7c.6-.4 1.4 0 1.4.7Z" fill="currentColor" /></svg>;

/** Huge title. SVG so it fits the width exactly at any length.
    mode: block = condensed heavy caps (Ca$ino); dot = dot-matrix fill (dots inside the letters); light = the title in its own case, light sans (Focus / Motion pins);
    wide = wide-tracked caps with a gradient fill (Workflow pin wordmark). fill = letter or dot colour; grad = 3-stop gradient for wide. */
export function BigTitle({ text, dot, mode, fill = "#fff", grad }: { text: string; dot?: boolean; mode?: "block" | "dot" | "light" | "wide"; fill?: string; grad?: [string, string, string] }) {
  const m = mode ?? (dot ? "dot" : "block");
  const keepCase = m === "light";
  const t = (keepCase ? text : text.toUpperCase()).replace(/\s*\(.*?\)\s*/g, "").slice(0, m === "wide" ? 14 : 18);
  const w = Math.max(4, t.length) * (m === "light" ? 52 : m === "wide" ? 92 : 66); const k = m + t.replace(/[^A-Za-z0-9]/g, "") + t.length;
  const isDot = m === "dot";
  const txt = (f: string) => <text x={w / 2} y="90" textAnchor="middle" textLength={w - 10} lengthAdjust={m === "wide" ? "spacing" : "spacingAndGlyphs"} fill={f} stroke={isDot ? f : "none"} strokeWidth={isDot ? 7 : 0} strokeLinejoin="round">{t}</text>;
  return (
    <svg className={"wmh__big is-" + m + (isDot ? " is-dot" : "")} viewBox={"0 0 " + w + " 100"} preserveAspectRatio="xMidYMax meet" aria-hidden>
      {isDot ? (
        <>
          <defs>
            <pattern id={"wmhp" + k} width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="3.1" fill={fill} /></pattern>
            <mask id={"wmhm" + k} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height="100">{txt("#fff")}</mask>
          </defs>
          <rect x="0" y="0" width={w} height="100" fill={"url(#wmhp" + k + ")"} mask={"url(#wmhm" + k + ")"} />
        </>
      ) : m === "wide" && grad ? (
        <>
          <defs><linearGradient id={"wmhg" + k} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={grad[0]} /><stop offset=".55" stopColor={grad[1]} /><stop offset="1" stopColor={grad[2]} /></linearGradient></defs>
          {txt("url(#wmhg" + k + ")")}
        </>
      ) : txt(fill)}
    </svg>
  );
}

/** A real frame of the official video (YouTube's auto frames 1-3, no thumbnail text or logos); maxres when YouTube has it, else the 4:3 hq frame (bars cropped in CSS). */
export const heroStill = (mv: NonNullable<MusicTrack["mv"]>) => "https://i.ytimg.com/vi/" + mv.id + "/" + (mv.maxres === false ? "hq" : "maxres") + (mv.frame ?? 2) + ".jpg";

let current: HTMLAudioElement | null = null;
/** tracklist vibe (Bandicoot pin): the scattered zig-zag x positions of the numbered songs, % of the card width */
const TL_X = [5, 30, 58, 10, 44, 20, 54, 8];

export function WineMusicHero({ pl, title, onTrack, onOpenPlayer, popArtist = false }: { pl: SharedPlaylist; title: string; onTrack?: (t: MusicTrack) => void; onOpenPlayer?: () => void; popArtist?: boolean }) {
  const [pop, setPop] = useState(0); // playlist by a maker: the artist pops up while their song plays
  const tracks = pl.tracks.filter((t) => t.mv);
  const [i, setI] = useState(0);
  const t = tracks[i] ?? pl.tracks[0];
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0); const [dur, setDur] = useState(30);
  const [pv, setPv] = useState<Preview | null | undefined>(undefined);
  const audio = useRef<HTMLAudioElement>(null); const want = useRef(false);
  const regId = "music:" + pl.id;
  useEffect(() => { onTrack?.(t); }, [t]);
  useEffect(() => { if (!popArtist || !playing) return; setPop((n) => n + 1); }, [i, playing, popArtist]); // eslint-disable-line react-hooks/exhaustive-deps // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { audio.current?.pause(); releasePlayback(regId); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const load = async (idx: number, autoplay: boolean) => {
    const a = audio.current; if (!a) return; a.pause(); setPos(0); setPv(undefined);
    const p = await lookupPreview(tracks[idx]).catch(() => null); setPv(p);
    if (p && autoplay) { a.src = p.url; try { if (current && current !== a) current.pause(); current = a; claimPlayback(regId, () => a.pause()); await a.play(); } catch { setPlaying(false); want.current = false; } }
  };
  const toggle = () => {
    const a = audio.current; if (!a) return;
    if (playing) { want.current = false; a.pause(); return; }
    want.current = true;
    if (pv && a.src === pv.url) { if (current && current !== a) current.pause(); current = a; claimPlayback(regId, () => a.pause()); void a.play().catch(() => {}); } else void load(i, true);
  };
  const go = (n: number) => { const k = (n + tracks.length) % tracks.length; setI(k); void load(k, want.current || playing); };
  const rew = () => { const a = audio.current; if (a && a.currentTime > 2) { a.currentTime = 0; setPos(0); } else go(i - 1); };
  const grade = t.grade ?? [[150, 70, 40], [20, 32, 26]];
  const mv = t.mv!;
  const still = heroStill(mv);
  // Music cover vibes (one per pin Jesse sent, v12/music-pins): props | tracklist | focus | nrth | workflow | glow, "-b" = the pin's second palette. Every post has its own (vibe, palette).
  const [vk, vb] = (pl.vibe || "classic").split("-"); const isB = vb === "b";
  const artist = t.artist.toLocaleLowerCase(); // five: names are lowercase
  const pos0 = mv.pos ?? 50;
  const winL = Math.max(6, Math.min(64, pos0 - 15)); // focus window (30% wide) centred on the frame's focal point: with object-fit cover the focal x lands at pos% of the card
  const posStyle = { objectPosition: pos0 + "% 35%" };
  const n = tracks.length;
  const big = vk === "tracklist" ? <BigTitle text={t.title} mode="dot" fill={isB ? "#371816" : "#7a1410"} />
    : vk === "nrth" ? <BigTitle text={t.title} mode="dot" />
    : vk === "focus" || vk === "glow" ? <BigTitle text={t.title} mode="light" fill={vk === "glow" && isB ? "#1d1d1f" : "#fff"} />
    : vk === "workflow" ? <BigTitle text={t.title} mode="wide" grad={isB ? ["#f08a3c", "#f7c9a0", "#f08a3c"] : ["#c9d3dc", "#3e78b2", "#9fb6cc"]} />
    : vk === "props" ? <BigTitle text={t.title} mode="block" />
    : <BigTitle text={t.title} dot={t.dot} />;
  return (
    <div className={"wf-face wmh wmh--" + vk + (isB ? " is-b" : "") + (playing ? " is-playing" : "")} style={{ ["--g1" as string]: rgb(grade[0]), ["--g2" as string]: rgb(grade[1]) }}>
      <div className="wmh__media">
        {mv.loop
          ? <WineYt key={mv.id} id={mv.id} title={t.title + " by " + t.artist} poster={still} regId={"loop:" + mv.id} loopFrom={mv.from} loopTo={mv.to} silent onOpen={toggle} />
          // eslint-disable-next-line @next/next/no-img-element
          : <img key={mv.id} className={mv.maxres === false ? "is-hq" : ""} src={still} alt="" draggable={false} style={posStyle} />}
      </div>
      <span className="wmh__tint" aria-hidden />
      <span className="wmh__grade" aria-hidden />
      <span className="wmh__duo" aria-hidden />
      {vk === "focus" && <span className="wmh__tone" aria-hidden />}
      {vk === "focus" && !mv.loop && <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={"wmh__win-img" + (mv.maxres === false ? " is-hq" : "")} src={still} alt="" draggable={false} style={{ ...posStyle, clipPath: "inset(31% " + (100 - winL - 30) + "% 27% " + winL + "%)" }} aria-hidden />
        <span className="wmh__win" style={{ left: winL + "%" }} aria-hidden><i /><i /><i /><i /><b /></span>
      </>}
      {!mv.loop && <button type="button" className="wmh__tap" onClick={toggle} aria-label={(playing ? "Pause " : "Play ") + t.title + " by " + t.artist} />}
      <div className="wmh__mini">
        <p className="wmh__t"><b>{t.title}</b>{t.explicit && <span className="wmh__e" aria-label="Explicit">E</span>}</p>
        <p className="wmh__a">{artist}</p>
        <div className="wmh__scrub">
          <span>{mmss(pos)}</span>
          <i aria-hidden><em style={{ width: Math.min(100, (pos / (dur || 30)) * 100) + "%" }} /></i>
          <span>-{mmss(Math.max(0, (dur || 30) - pos))}</span>
        </div>
        <div className="wmh__ctl">
          <button type="button" onClick={rew} aria-label="Back"><Rew /></button>
          <button type="button" onClick={() => go(i + 1)} aria-label="Next song"><Fwd /></button>
        </div>
      </div>
      {vk === "props" && <>
        <span className="wmh__mono wmh__pl" aria-hidden>{mv.channel.toLocaleLowerCase()}</span>
        <span className="wmh__mono wmh__pr" aria-hidden>official video</span>
        <span className="wmh__prow" aria-hidden><b>{artist}</b><svg viewBox="0 0 40 48" className="wmh__mark"><path d="M20 0C22 12 28 19 40 24 28 29 22 36 20 48 18 36 12 29 0 24 12 19 18 12 20 0Z" fill="currentColor" /></svg><b>{String(i + 1).padStart(2, "0") + " / " + String(n).padStart(2, "0")}</b></span>
      </>}
      {vk === "tracklist" && <ol className="wmh__tl">
        {tracks.slice(0, 8).map((x, k) => (
          <li key={k} className={k === i ? "is-on" : ""} style={{ left: TL_X[k] + "%", top: (26 + k * 7.6) + "%" }}>
            <button type="button" onClick={() => { want.current = true; setI(k); void load(k, true); }}><small>{k + 1}</small><span>{x.title}</span><em>{x.artist.toLocaleLowerCase()}</em></button>
          </li>
        ))}
      </ol>}
      {vk === "focus" && <>
        <span className="wmh__ftop" aria-hidden><span>{artist}</span><span>official video</span><span>preview</span></span>
        <span className="wmh__fcols" aria-hidden><span>{artist}</span><span>{"TRACK " + (i + 1) + " OF " + n}</span></span>
        <span className="wmh__fts" aria-hidden>{mmss(pos) + "  " + mmss(dur || 30)}</span>
      </>}
      {vk === "nrth" && <span className="wmh__vert" aria-hidden><svg viewBox="0 0 22 10" className="wmh__glyph"><path d="M0 1h6M9 1h13M9 1v8M16 1v8" stroke="currentColor" strokeWidth="2" fill="none" /></svg><span>{artist}</span><span>{"NOW PLAYING " + String(i + 1).padStart(2, "0") + "/" + String(n).padStart(2, "0")}</span></span>}
      {vk === "workflow" && <span className="wmh__wwe" aria-hidden>now playing</span>}
      {vk === "glow" && <span className="wmh__dots" aria-hidden>{Array.from({ length: Math.min(5, n) }, (_, k) => <i key={k} className={k === i % 5 ? "is-on" : ""} />)}</span>}
      {popArtist && pop > 0 && <span key={pop} className="wmh__pop" aria-live="polite"><img src={heroStill(mv)} alt="" style={posStyle} /><span><small>Now playing</small><b>{artist}</b></span></span>}
      {big}
      <button type="button" className="wmh__credit" onClick={onOpenPlayer}>{pv === null ? "No preview found" : "video · " + mv.channel + " · preview Apple Music"}</button>
      <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 30)} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} onEnded={() => go(i + 1)} />
    </div>
  );
}
