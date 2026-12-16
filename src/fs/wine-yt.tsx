"use client";
/* YouTube player for Wine: official trailers (film posts) and official music videos (music profile).
   It is YouTube's own embedded player (youtube-nocookie.com), shown INSIDE our card, but never before the person taps OUR play button: until then it is
   just the poster. The tap swaps the poster for the iframe with autoplay, so nothing loads from YouTube until then. It never links out on its own.
   The box is 16:9 at the card's width (height adapts), so there is no letterboxing. No blur. */
import { useEffect, useRef, useState } from "react";
import { claimPlayback, releasePlayback, useInView60, useWineSound, toggleSound, SpeakerIcon, usePageHidden, savePosition, loadPosition, fadeOutThenPause, fadeIn } from "./wine-sound";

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

/** v12 clean autoplay, Instagram style.
    YouTube iframe API on youtube-nocookie: controls=0, rel=0, iv_load_policy=3, playsinline=1, disablekb=1, fs=0, enablejsapi=1, loop + playlist=<id>.
    A transparent overlay takes every touch, so YouTube's hover UI never appears. The iframe is scaled up inside the overflow:hidden box so the title strip, logo and bars are cropped.
    The clean still sits on top until PLAYING and comes back on pause / end, so YouTube's pause and end screens never show. Thin progress line at the bottom, small mute icon bottom-right.
    Gestures (latest request): tap = mute / unmute, with the mute icon flashing in the centre; press and hold = pause while held, overlay UI hidden during the hold, resume on release.
    Feed behaviour: starts at 60% visible; one player at a time via the global controller; leaving view fades the audio (~200 ms) then pauses and remembers the position; scrolling back
    resumes from there; pauses while the page is hidden; the iframe is preloaded well before the post arrives so it starts instantly. */
export function WineYt({ id, title, poster, regId, vertical = false, loopFrom, loopTo }: { id: string; title: string; poster: string; regId: string; vertical?: boolean; loopFrom?: number; loopTo?: number }) {
  const box = useRef<HTMLDivElement>(null); const frame = useRef<HTMLIFrameElement>(null);
  const [near, setNear] = useState(false); const [ready, setReady] = useState(false); const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false); const [flash, setFlash] = useState(0);
  const [prog, setProg] = useState(0);
  const inView = useRef(false); const holdPaused = useRef(false); const wasPlaying = useRef(false); const time = useRef(0); const restored = useRef(false);
  const fadeTimer = useRef<number | null>(null);
  const { on, muted } = useWineSound();
  const pageHidden = usePageHidden();
  const mutedRef = useRef(muted); mutedRef.current = muted;
  const cmd = (func: string, args: unknown[] = []) => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*"); } catch { /* not ready */ } };
  const stopFade = () => { if (fadeTimer.current !== null) { window.clearInterval(fadeTimer.current); fadeTimer.current = null; } };
  const applySound = () => { if (mutedRef.current) cmd("mute"); else { cmd("unMute"); cmd("setVolume", [100]); } };
  const sync = () => { if (!ready || pageHiddenRef.current) return; if (inView.current && !holdPaused.current) { stopFade(); claimPlayback(regId, () => cmd("pauseVideo")); applySound(); if (!restored.current) { restored.current = true; const t = loadPosition(regId); if (t > 0) cmd("seekTo", [t, true]); } cmd("playVideo"); } };
  const pageHiddenRef = useRef(pageHidden); pageHiddenRef.current = pageHidden;
  useEffect(() => { const el = box.current; if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; } const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "1200px 0px" }); io.observe(el); return () => io.disconnect(); }, []);
  useInView60(box, () => { inView.current = true; sync(); }, () => {
    inView.current = false; holdPaused.current = false; setHeld(false);
    savePosition(regId, time.current);
    // quick audio fade, then pause
    stopFade();
    if (!mutedRef.current) { let v = 100; fadeTimer.current = window.setInterval(() => { v -= 20; if (v <= 0) { stopFade(); cmd("pauseVideo"); cmd("setVolume", [100]); } else cmd("setVolume", [v]); }, 40); }
    else cmd("pauseVideo");
    releasePlayback(regId); setPlaying(false);
  }, [ready, muted]);
  useEffect(() => { sync(); }, [muted, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pageHidden) { wasPlaying.current = inView.current; savePosition(regId, time.current); cmd("pauseVideo"); setPlaying(false); }
    else if (wasPlaying.current) { wasPlaying.current = false; sync(); }
  }, [pageHidden]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stopFade(), []);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      try {
        const d = JSON.parse(e.data);
        const st = d.event === "onStateChange" ? d.info : d.event === "infoDelivery" ? d.info?.playerState : undefined;
        if (st === 1) setPlaying(true);
        else if (st === 2) setPlaying(false);
        else if (st === 0) { setPlaying(false); cmd("seekTo", [loopFrom ?? 0, true]); if (inView.current && !holdPaused.current) cmd("playVideo"); }
        const info = d.event === "infoDelivery" ? d.info : undefined;
        if (info && typeof info.currentTime === "number") {
          time.current = info.currentTime;
          const dur = typeof info.duration === "number" && info.duration > 0 ? info.duration : 0;
          const from = loopFrom ?? 0; const to = loopTo ?? dur;
          if (to > from) setProg(Math.max(0, Math.min(1, (info.currentTime - from) / (to - from))));
          if (loopTo !== undefined && info.currentTime >= loopTo) cmd("seekTo", [from, true]);
        }
      } catch { /* not json */ }
    };
    window.addEventListener("message", onMsg); return () => window.removeEventListener("message", onMsg);
  }, [loopFrom, loopTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && loopFrom !== undefined) cmd("seekTo", [loopFrom, true]); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // gestures: tap = mute toggle (+ centre flash); press and hold = pause while held
  const pressTimer = useRef<number | null>(null); const longFired = useRef(false); const startXY = useRef<[number, number]>([0, 0]);
  const down = (e: React.PointerEvent) => { longFired.current = false; startXY.current = [e.clientX, e.clientY]; pressTimer.current = window.setTimeout(() => { longFired.current = true; holdPaused.current = true; setHeld(true); cmd("pauseVideo"); setPlaying(false); }, 320); };
  const cancelPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } };
  const up = () => { cancelPress(); if (longFired.current) { longFired.current = false; holdPaused.current = false; setHeld(false); sync(); } };
  const move = (e: React.PointerEvent) => { if (pressTimer.current !== null && Math.hypot(e.clientX - startXY.current[0], e.clientY - startXY.current[1]) > 10) cancelPress(); };
  const onTap = () => { if (held || longFired.current) return; toggleSound(); setFlash((n) => n + 1); };
  useEffect(() => () => cancelPress(), []);

  const src = "https://www.youtube-nocookie.com/embed/" + id + "?enablejsapi=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&fs=0&disablekb=1&loop=1&playlist=" + id + (loopFrom !== undefined ? "&start=" + Math.floor(loopFrom) : "") + (loopTo !== undefined ? "&end=" + Math.ceil(loopTo) : "") + (typeof location !== "undefined" ? "&origin=" + encodeURIComponent(location.origin) : "");
  return (
    <div ref={box} className={"wyt wyt--auto wyt--clean" + (vertical ? " wyt--vert" : "") + (playing ? " is-playing" : "") + (held ? " is-held" : "")}>
      {near && <iframe ref={frame} className="wyt__frame" src={src} title={title} tabIndex={-1} aria-hidden allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch { /* ignore */ } window.setTimeout(() => setReady(true), 400); }} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="wyt__still" src={poster} alt="" draggable={false} />
      <button type="button" className="wyt__tap" aria-label={(on ? "Turn sound off" : "Turn sound on") + ". Hold to pause"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()} onClick={onTap} />
      {flash > 0 && <span key={flash} className="wyt__flash" aria-hidden><SpeakerIcon on={on} /></span>}
      <span className="wyt__prog" aria-hidden><i style={{ width: (prog * 100).toFixed(1) + "%" }} /></span>
      <button type="button" className="wf-snd" aria-label={on ? "Turn sound off" : "Turn sound on"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleSound(); }}><SpeakerIcon on={on} /></button>
    </div>
  );
}

/** v12 five-hosted clip, same Instagram-style behaviour as WineYt: 60% to start, one at a time, tap = mute (+ flash), hold = pause while held, fade out then pause on leaving,
    resume from where it left off, pause while hidden, preload early, seamless loop. */
export function WineVid({ src, poster, title, regId }: { src: string; poster: string; title: string; regId: string }) {
  const box = useRef<HTMLDivElement>(null); const vid = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false); const [held, setHeld] = useState(false); const [flash, setFlash] = useState(0); const [prog, setProg] = useState(0);
  const inView = useRef(false); const holdPaused = useRef(false); const wasPlaying = useRef(false); const cancelFade = useRef<(() => void) | null>(null);
  const { on, muted } = useWineSound();
  const pageHidden = usePageHidden(); const pageHiddenRef = useRef(pageHidden); pageHiddenRef.current = pageHidden;
  useEffect(() => { if (vid.current) vid.current.muted = muted; }, [muted]);
  const go = () => { const v = vid.current; if (!v || pageHiddenRef.current) return; cancelFade.current?.(); cancelFade.current = null; claimPlayback(regId, () => v.pause()); v.muted = muted; void v.play().then(() => { if (!v.muted) fadeIn(v); }).catch(() => { v.muted = true; void v.play().catch(() => {}); }); };
  useEffect(() => { const el = box.current; if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; } const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "1200px 0px" }); io.observe(el); return () => io.disconnect(); }, []);
  useInView60(box, () => { inView.current = true; if (!holdPaused.current) go(); }, () => { const v = vid.current; inView.current = false; holdPaused.current = false; setHeld(false); if (v) { savePosition(regId, v.currentTime); cancelFade.current = v.muted || v.paused ? (v.pause(), null) : fadeOutThenPause(v, 200); } releasePlayback(regId); }, [muted]);
  useEffect(() => { const v = vid.current; if (!v) return; if (pageHidden) { wasPlaying.current = inView.current && !v.paused; v.pause(); } else if (wasPlaying.current) { wasPlaying.current = false; go(); } }, [pageHidden]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const v = vid.current; if (v && near) { const t = loadPosition(regId); if (t > 0) { try { v.currentTime = t; } catch { /* not ready */ } } } }, [near, regId]);

  const pressTimer = useRef<number | null>(null); const longFired = useRef(false); const startXY = useRef<[number, number]>([0, 0]);
  const cancelPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } };
  const down = (e: React.PointerEvent) => { longFired.current = false; startXY.current = [e.clientX, e.clientY]; pressTimer.current = window.setTimeout(() => { longFired.current = true; holdPaused.current = true; setHeld(true); vid.current?.pause(); }, 320); };
  const up = () => { cancelPress(); if (longFired.current) { longFired.current = false; holdPaused.current = false; setHeld(false); go(); } };
  const move = (e: React.PointerEvent) => { if (pressTimer.current !== null && Math.hypot(e.clientX - startXY.current[0], e.clientY - startXY.current[1]) > 10) cancelPress(); };
  const onTap = () => { if (held || longFired.current) return; toggleSound(); setFlash((n) => n + 1); };
  return (
    <div ref={box} className={"wvid wyt--clean" + (held ? " is-held" : "")}>
      <video ref={vid} className="wf-media" src={near ? src : undefined} poster={poster} aria-label={title} muted loop playsInline preload={near ? "auto" : "metadata"} disablePictureInPicture
        onLoadedMetadata={(e) => { const t = loadPosition(regId); if (t > 0 && t < e.currentTarget.duration) e.currentTarget.currentTime = t; }}
        onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) setProg(v.currentTime / v.duration); }} />
      <button type="button" className="wyt__tap" aria-label={(on ? "Turn sound off" : "Turn sound on") + ". Hold to pause"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()} onClick={onTap} />
      {flash > 0 && <span key={flash} className="wyt__flash" aria-hidden><SpeakerIcon on={on} /></span>}
      <span className="wyt__prog" aria-hidden><i style={{ width: (prog * 100).toFixed(1) + "%" }} /></span>
      <button type="button" className="wf-snd" aria-label={on ? "Turn sound off" : "Turn sound on"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleSound(); }}><SpeakerIcon on={on} /></button>
    </div>
  );
}
