"use client";
/* YouTube player for Wine: official trailers (film posts) and official music videos (music profile).
   It is YouTube's own embedded player (youtube-nocookie.com), shown INSIDE our card, but never before the person taps OUR play button: until then it is
   just the poster. The tap swaps the poster for the iframe with autoplay, so nothing loads from YouTube until then. It never links out on its own.
   The box is 16:9 at the card's width (height adapts), so there is no letterboxing. No blur. */
import { useEffect, useRef, useState } from "react";
import { claimPlayback, releasePlayback, useInView60, useWineSound, toggleSound, SpeakerIcon } from "./wine-sound";

export const ytEmbedUrl = (id: string) => "https://www.youtube-nocookie.com/embed/" + id + "?playsinline=1&modestbranding=1&rel=0&autoplay=1";
/** YouTube serves a 4:3 hqdefault with black bars baked in; object-fit: cover into the 16:9 box crops them away exactly. */
export const ytPoster = (id: string) => "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
export const ytWatchUrl = (id: string) => "https://www.youtube.com/watch?v=" + id;

const PlayGlyph = () => <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2Z" fill="currentColor" /></svg>;

export function YtPlayer({ id, title, poster, autoStart = false, className = "" }: { id: string; title: string; poster?: string; autoStart?: boolean; className?: string }) {
  const [on, setOn] = useState(autoStart);
  return (
    <div className={"wyt " + className + (on ? " is-on" : "")}>
      {on ? (
        <iframe className="wyt__frame" src={ytEmbedUrl(id)} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" className="wyt__poster" aria-label={"Play " + title} onClick={() => setOn(true)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster ?? ytPoster(id)} alt="" draggable={false} />
          <span className="wyt__play" aria-hidden><PlayGlyph /></span>
        </button>
      )}
    </div>
  );
}

/** v11 autoplaying trailer: YouTube iframe API (enablejsapi=1, youtube-nocookie, playsinline). The clean still is the poster until the video is actually playing (and the fallback if it never does).
    Plays when 60% of the card is on screen, pauses when it leaves; only one plays at a time; sound follows the global Wine sound state; the speaker button (bottom-right) flips it. A tap on the card pauses / plays. */
export function WineYt({ id, title, poster, regId }: { id: string; title: string; poster: string; regId: string }) {
  const box = useRef<HTMLDivElement>(null); const frame = useRef<HTMLIFrameElement>(null);
  const [near, setNear] = useState(false); const [ready, setReady] = useState(false); const [playing, setPlaying] = useState(false);
  const inView = useRef(false); const userPaused = useRef(false);
  const { on, muted } = useWineSound();
  const cmd = (func: string, args: unknown[] = []) => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*"); } catch { /* not ready */ } };
  const sync = () => { if (!ready) return; if (inView.current && !userPaused.current) { claimPlayback(regId, () => cmd("pauseVideo")); if (muted) cmd("mute"); else { cmd("unMute"); cmd("setVolume", [100]); } cmd("playVideo"); } };
  useEffect(() => { const el = box.current; if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; } const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "300px 0px" }); io.observe(el); return () => io.disconnect(); }, []);
  useInView60(box, () => { inView.current = true; sync(); }, () => { inView.current = false; userPaused.current = false; cmd("pauseVideo"); releasePlayback(regId); setPlaying(false); }, [ready, muted]);
  useEffect(() => { sync(); }, [muted, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.source !== frame.current?.contentWindow || typeof e.data !== "string") return; try { const d = JSON.parse(e.data); const st = d.event === "onStateChange" ? d.info : d.event === "infoDelivery" ? d.info?.playerState : undefined; if (st === 1) setPlaying(true); else if (st === 2 || st === 0 || st === -1 || st === 5) setPlaying(false); } catch { /* not json */ } };
    window.addEventListener("message", onMsg); return () => window.removeEventListener("message", onMsg);
  }, []);
  const src = "https://www.youtube-nocookie.com/embed/" + id + "?enablejsapi=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&fs=0&disablekb=1&loop=1&playlist=" + id + (typeof location !== "undefined" ? "&origin=" + encodeURIComponent(location.origin) : "");
  return (
    <div ref={box} className={"wyt wyt--auto" + (playing ? " is-playing" : "")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="wyt__still" src={poster} alt="" draggable={false} />
      {near && <iframe ref={frame} className="wyt__frame" src={src} title={title} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch { /* ignore */ } window.setTimeout(() => setReady(true), 400); }} />}
      <button type="button" className="wyt__tap" aria-label={playing ? "Pause " + title : "Play " + title} onClick={() => { if (playing) { userPaused.current = true; cmd("pauseVideo"); } else { userPaused.current = false; inView.current = true; sync(); } }} />
      <button type="button" className="wf-snd" aria-label={on ? "Turn sound off" : "Turn sound on"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleSound(); }}><SpeakerIcon on={on} /></button>
    </div>
  );
}

/** v11 autoplaying clip (five-hosted <video>): plays when 60% is on screen, pauses when not, one at a time, sound follows the global Wine sound state, speaker button bottom-right, tap = pause / play. */
export function WineVid({ src, poster, title, regId }: { src: string; poster: string; title: string; regId: string }) {
  const box = useRef<HTMLDivElement>(null); const vid = useRef<HTMLVideoElement>(null);
  const inView = useRef(false); const userPaused = useRef(false);
  const [playing, setPlaying] = useState(false);
  const { on, muted } = useWineSound();
  useEffect(() => { if (vid.current) vid.current.muted = muted; }, [muted]);
  const go = () => { const v = vid.current; if (!v) return; claimPlayback(regId, () => v.pause()); v.muted = muted; void v.play().catch(() => { v.muted = true; void v.play().catch(() => {}); }); };
  useInView60(box, () => { inView.current = true; if (!userPaused.current) go(); }, () => { inView.current = false; userPaused.current = false; vid.current?.pause(); releasePlayback(regId); }, [muted]);
  return (
    <div ref={box} className="wvid">
      <video ref={vid} className="wf-media" src={src} poster={poster} aria-label={title} muted loop playsInline preload="metadata" disablePictureInPicture onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button type="button" className="wyt__tap" aria-label={playing ? "Pause " + title : "Play " + title} onClick={() => { if (playing) { userPaused.current = true; vid.current?.pause(); } else { userPaused.current = false; go(); } }} />
      <button type="button" className="wf-snd" aria-label={on ? "Turn sound off" : "Turn sound on"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleSound(); }}><SpeakerIcon on={on} /></button>
    </div>
  );
}
