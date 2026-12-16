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

/** Huge bottom title. SVG so it fits the width exactly at any length; dot = dot-matrix fill (white dots inside the letters, like the reference). */
export function BigTitle({ text, dot }: { text: string; dot?: boolean }) {
  const t = text.toUpperCase().replace(/\s*\(.*?\)\s*/g, "").slice(0, 18);
  const w = Math.max(4, t.length) * 66; const k = t.replace(/[^A-Z0-9]/g, "") + t.length;
  const txt = (fill: string) => <text x={w / 2} y="90" textAnchor="middle" textLength={w - 10} lengthAdjust="spacingAndGlyphs" fill={fill} stroke={dot ? fill : "none"} strokeWidth={dot ? 7 : 0} strokeLinejoin="round">{t}</text>;
  return (
    <svg className={"wmh__big" + (dot ? " is-dot" : "")} viewBox={"0 0 " + w + " 100"} preserveAspectRatio="xMidYMax meet" aria-hidden>
      {dot ? (
        <>
          <defs>
            <pattern id={"wmhp" + k} width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="3.1" fill="#fff" /></pattern>
            <mask id={"wmhm" + k} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height="100">{txt("#fff")}</mask>
          </defs>
          <rect x="0" y="0" width={w} height="100" fill={"url(#wmhp" + k + ")"} mask={"url(#wmhm" + k + ")"} />
        </>
      ) : txt("#fff")}
    </svg>
  );
}

/** A real frame of the official video (YouTube's auto frames 1-3, no thumbnail text or logos); maxres when YouTube has it, else the 4:3 hq frame (bars cropped in CSS). */
export const heroStill = (mv: NonNullable<MusicTrack["mv"]>) => "https://i.ytimg.com/vi/" + mv.id + "/" + (mv.maxres === false ? "hq" : "maxres") + (mv.frame ?? 2) + ".jpg";

let current: HTMLAudioElement | null = null;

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
  return (
    <div className="wf-face wmh" style={{ ["--g1" as string]: rgb(grade[0]), ["--g2" as string]: rgb(grade[1]) }}>
      <div className="wmh__media">
        {mv.loop
          ? <WineYt key={mv.id} id={mv.id} title={t.title + " by " + t.artist} poster={still} regId={"loop:" + mv.id} loopFrom={mv.from} loopTo={mv.to} silent onOpen={toggle} />
          // eslint-disable-next-line @next/next/no-img-element
          : <img key={mv.id} className={mv.maxres === false ? "is-hq" : ""} src={still} alt="" draggable={false} style={{ objectPosition: (mv.pos ?? 50) + "% 35%" }} />}
      </div>
      <span className="wmh__tint" aria-hidden />
      <span className="wmh__grade" aria-hidden />
      {!mv.loop && <button type="button" className="wmh__tap" onClick={toggle} aria-label={(playing ? "Pause " : "Play ") + t.title + " by " + t.artist} />}
      <div className="wmh__mini">
        <p className="wmh__t"><b>{t.title}</b>{t.explicit && <span className="wmh__e" aria-label="Explicit">E</span>}</p>
        <p className="wmh__a">{t.artist}</p>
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
      {popArtist && pop > 0 && <span key={pop} className="wmh__pop" aria-live="polite"><img src={heroStill(mv)} alt="" style={{ objectPosition: (mv.pos ?? 50) + "% 35%" }} /><span><small>Now playing</small><b>{t.artist}</b></span></span>}
      <BigTitle text={t.title} dot={t.dot} />
      <button type="button" className="wmh__credit" onClick={onOpenPlayer}>{pv === null ? "No preview found" : "video · " + mv.channel + " · preview Apple Music"}</button>
      <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 30)} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} onEnded={() => go(i + 1)} />
    </div>
  );
}
