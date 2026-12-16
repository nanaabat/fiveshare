"use client";
/* YouTube player for Wine: official trailers (film posts) and official music videos (music profile).
   It is YouTube's own embedded player (youtube-nocookie.com), shown INSIDE our card, but never before the person taps OUR play button: until then it is
   just the poster. The tap swaps the poster for the iframe with autoplay, so nothing loads from YouTube until then. It never links out on its own.
   The box is 16:9 at the card's width (height adapts), so there is no letterboxing. No blur. */
import { useEffect, useRef, useState } from "react";
import { claimPlayback, releasePlayback, useOnPlaybackFree, useInView60, useWineSound, toggleSound, SpeakerIcon, usePageHidden, savePosition, loadPosition, fadeOutThenPause, fadeIn } from "./wine-sound";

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
    YouTube iframe API on youtube-nocookie: controls=0, rel=0, iv_load_policy=3, cc_load_policy=0, playsinline=1, disablekb=1, fs=0, enablejsapi=1. No loop/playlist params
    (those add YouTube's prev/next buttons); looping is done here with seekTo.
    Measured on the real embed (Dec 16): even with controls=0 YouTube paints its title bar, centre pause button, logo and "more videos" strip for ~3.5 s after every
    play start, resume, seek or loop restart, then auto-hides them. Mute / unmute / volume changes do NOT bring them back. So the clean still stays on top until the player
    has been PLAYING for REVEAL_MS (wall clock) and its currentTime has advanced at least REVEAL_S, and it comes back at once on PAUSED, ENDED, our own seeks/loops, and
    BUFFERING longer than 400 ms. A resume pre-rolls: it seeks back REVEAL_S (muted while hidden) so nothing is skipped when the picture appears.
    The iframe has pointer-events:none under a transparent capture layer, and is scaled up inside overflow:hidden.
    Gestures: tap = onOpen when given (feed: open the full-screen viewer), otherwise mute / unmute with the centre flash (viewer); press and hold = pause while held.
    Feed behaviour: starts at 60% visible; one player at a time via the global controller; leaving view fades the audio (~200 ms) then pauses and remembers the position;
    scrolling back resumes; pauses while the page is hidden; the iframe loads well before the post arrives. */
const REVEAL_MS = 3900; const REVEAL_S = 3.6; const BUFFER_HIDE_MS = 400;
export function WineYt({ id, title, poster, regId, vertical = false, loopFrom, loopTo, onOpen, silent = false, onEnded }: { id: string; title: string; poster: string; regId: string; vertical?: boolean; loopFrom?: number; loopTo?: number; onOpen?: (el: HTMLElement) => void; silent?: boolean; onEnded?: () => void }) {
  const box = useRef<HTMLDivElement>(null); const frame = useRef<HTMLIFrameElement>(null);
  const [near, setNear] = useState(false); const [ready, setReady] = useState(false); const [shown, setShown] = useState(false);
  const [held, setHeld] = useState(false); const [flash, setFlash] = useState(0);
  const [prog, setProg] = useState(0);
  const inView = useRef(false); const holdPaused = useRef(false); const wasPlaying = useRef(false); const time = useRef(0); const restored = useRef(false);
  const fadeTimer = useRef<number | null>(null);
  const endedRef = useRef(onEnded); endedRef.current = onEnded; const firedEnd = useRef(false);
  // reveal bookkeeping
  const state = useRef(-1); const playWall = useRef(0); const playCt = useRef<number | null>(null); const bufTimer = useRef<number | null>(null);
  const shownRef = useRef(false); const quietUntilShown = useRef(false); const dur = useRef(0);
  const { on, muted } = useWineSound();
  const pageHidden = usePageHidden();
  const mutedRef = useRef(muted); mutedRef.current = muted;
  const pageHiddenRef = useRef(pageHidden); pageHiddenRef.current = pageHidden;
  const cmd = (func: string, args: unknown[] = []) => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*"); } catch { /* not ready */ } };
  const stopFade = () => { if (fadeTimer.current !== null) { window.clearInterval(fadeTimer.current); fadeTimer.current = null; } };
  const applySound = () => { if (silent || mutedRef.current || (quietUntilShown.current && !shownRef.current)) cmd("mute"); else { cmd("unMute"); cmd("setVolume", [100]); } };
  const setShownBoth = (v: boolean) => { shownRef.current = v; setShown(v); };
  const clearBuf = () => { if (bufTimer.current !== null) { window.clearTimeout(bufTimer.current); bufTimer.current = null; } };
  /** cover the player again and restart the reveal clock (any start, resume, seek or loop) */
  const rearm = () => { setShownBoth(false); playWall.current = 0; playCt.current = null; };
  const from = () => loopFrom ?? 0;
  const seekPreroll = (t: number) => { const back = Math.max(from(), t - REVEAL_S); quietUntilShown.current = t - back > 0.5; cmd("seekTo", [back, true]); };
  const tryReveal = (ct?: number) => {
    if (shownRef.current || state.current !== 1 || !playWall.current) return;
    if (performance.now() - playWall.current < REVEAL_MS) return;
    if (playCt.current !== null && ct !== undefined && ct - playCt.current < REVEAL_S && ct >= playCt.current) return;
    setShownBoth(true);
    if (quietUntilShown.current) { quietUntilShown.current = false; if (!mutedRef.current && !silent) { cmd("unMute"); cmd("setVolume", [0]); let v = 0; const t = window.setInterval(() => { v += 25; cmd("setVolume", [Math.min(100, v)]); if (v >= 100) window.clearInterval(t); }, 50); } }
  };
  const sync = () => {
    if (!ready || pageHiddenRef.current) return;
    if (inView.current && !holdPaused.current) {
      stopFade(); if (!silent) claimPlayback(regId, () => { cmd("pauseVideo"); rearm(); });
      if (!restored.current) { restored.current = true; const t = loadPosition(regId); if (t > 0) { rearm(); seekPreroll(t); } }
      applySound(); cmd("playVideo");
    }
  };
  useEffect(() => { const el = box.current; if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; } const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "1200px 0px" }); io.observe(el); return () => io.disconnect(); }, []);
  useInView60(box, () => { inView.current = true; sync(); }, () => {
    inView.current = false; holdPaused.current = false; setHeld(false);
    savePosition(regId, time.current); restored.current = false;
    stopFade();
    if (!mutedRef.current && !silent && shownRef.current) { let v = 100; fadeTimer.current = window.setInterval(() => { v -= 20; if (v <= 0) { stopFade(); cmd("pauseVideo"); cmd("setVolume", [100]); } else cmd("setVolume", [v]); }, 40); }
    else cmd("pauseVideo");
    if (!silent) releasePlayback(regId); rearm();
  }, [ready, muted]);
  useOnPlaybackFree(() => { if (inView.current) { restored.current = false; sync(); } }, [ready]);
  useEffect(() => { if (ready) applySound(); }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sync(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pageHidden) { wasPlaying.current = inView.current; savePosition(regId, time.current); restored.current = false; cmd("pauseVideo"); rearm(); }
    else if (wasPlaying.current) { wasPlaying.current = false; sync(); }
  }, [pageHidden]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = window.setInterval(() => tryReveal(), 250); return () => { window.clearInterval(t); stopFade(); clearBuf(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      try {
        const d = JSON.parse(e.data);
        const st = d.event === "onStateChange" ? d.info : d.event === "infoDelivery" ? d.info?.playerState : undefined;
        if (typeof st === "number" && st !== state.current) {
          const prev = state.current; state.current = st;
          if (st !== 3) clearBuf();
          if (st === 1) { if (prev !== 1) { cmd("unloadModule", ["captions"]); if (!shownRef.current || prev !== 3) { rearm(); playWall.current = performance.now(); } } }
          else if (st === 3) { clearBuf(); bufTimer.current = window.setTimeout(() => { bufTimer.current = null; if (state.current === 3) rearm(); }, BUFFER_HIDE_MS); }
          else if (st === 0) { rearm(); if (endedRef.current) { if (!firedEnd.current) { firedEnd.current = true; endedRef.current(); } } else { cmd("seekTo", [from(), true]); if (inView.current && !holdPaused.current) cmd("playVideo"); } }
          else rearm(); // paused, unstarted, cued
          // a buffering blip that we covered needs a fresh clock when playing resumes
          if (st === 1 && !playWall.current) playWall.current = performance.now();
        }
        const info = d.event === "infoDelivery" ? d.info : undefined;
        if (info && typeof info.duration === "number" && info.duration > 0) dur.current = info.duration;
        if (info && typeof info.currentTime === "number") {
          const ct = info.currentTime as number;
          if (state.current === 1 && playCt.current === null && playWall.current) playCt.current = ct;
          time.current = ct;
          const f = from(); const end = loopTo ?? dur.current;
          if (end > f) setProg(Math.max(0, Math.min(1, (ct - f) / (end - f))));
          // loop before YouTube's end screen can appear
          if (end > f && ct >= end - 0.35) { if (endedRef.current) { if (!firedEnd.current) { firedEnd.current = true; endedRef.current(); } } else { rearm(); cmd("seekTo", [f, true]); } }
          tryReveal(ct);
        }
      } catch { /* not json */ }
    };
    window.addEventListener("message", onMsg); return () => window.removeEventListener("message", onMsg);
  }, [loopFrom, loopTo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && loopFrom !== undefined) cmd("seekTo", [loopFrom, true]); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // gestures: tap = open viewer (feed) or mute toggle + flash (viewer); press and hold = pause while held
  const pressTimer = useRef<number | null>(null); const longFired = useRef(false); const startXY = useRef<[number, number]>([0, 0]);
  const down = (e: React.PointerEvent) => { longFired.current = false; startXY.current = [e.clientX, e.clientY]; pressTimer.current = window.setTimeout(() => { longFired.current = true; holdPaused.current = true; setHeld(true); cmd("pauseVideo"); rearm(); }, 320); };
  const cancelPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } };
  const up = () => { cancelPress(); if (longFired.current) { longFired.current = false; holdPaused.current = false; setHeld(false); restored.current = true; seekPreroll(time.current); sync(); } };
  const move = (e: React.PointerEvent) => { if (pressTimer.current !== null && Math.hypot(e.clientX - startXY.current[0], e.clientY - startXY.current[1]) > 10) cancelPress(); };
  const onTap = () => { if (held || longFired.current) return; if (onOpen && box.current) { onOpen(box.current); return; } toggleSound(); setFlash((n) => n + 1); };
  useEffect(() => () => cancelPress(), []);

  const src = "https://www.youtube-nocookie.com/embed/" + id + "?enablejsapi=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&cc_load_policy=0&fs=0&disablekb=1" + (loopFrom !== undefined ? "&start=" + Math.floor(loopFrom) : "") + (typeof location !== "undefined" ? "&origin=" + encodeURIComponent(location.origin) : "");
  return (
    <div ref={box} className={"wyt wyt--auto wyt--clean" + (vertical ? " wyt--vert" : "") + (shown ? " is-playing" : "") + (held ? " is-held" : "")}>
      {near && <iframe ref={frame} className="wyt__frame" src={src} title={title} tabIndex={-1} aria-hidden allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch { /* ignore */ } window.setTimeout(() => setReady(true), 400); }} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="wyt__still" src={poster} alt="" draggable={false} />
      <button type="button" className="wyt__tap" aria-label={onOpen ? "Open " + title : (on ? "Turn sound off" : "Turn sound on") + ". Hold to pause"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()} onClick={onTap} />
      {flash > 0 && <span key={flash} className="wyt__flash" aria-hidden><SpeakerIcon on={on} /></span>}
      <span className="wyt__prog" aria-hidden><i style={{ width: (prog * 100).toFixed(1) + "%" }} /></span>
      {!silent && <button type="button" className="wf-snd" aria-label={on ? "Turn sound off" : "Turn sound on"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleSound(); }}><SpeakerIcon on={on} /></button>}
    </div>
  );
}

/** v12 five-hosted clip, same Instagram-style behaviour as WineYt: 60% to start, one at a time, tap = mute (+ flash), hold = pause while held, fade out then pause on leaving,
    resume from where it left off, pause while hidden, preload early, seamless loop. */
export function WineVid({ src, poster, title, regId, onOpen, onEnded }: { src: string; poster: string; title: string; regId: string; onOpen?: (el: HTMLElement) => void; onEnded?: () => void }) {
  const box = useRef<HTMLDivElement>(null); const vid = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false); const [held, setHeld] = useState(false); const [flash, setFlash] = useState(0); const [prog, setProg] = useState(0);
  const inView = useRef(false); const holdPaused = useRef(false); const wasPlaying = useRef(false); const cancelFade = useRef<(() => void) | null>(null);
  const { on, muted } = useWineSound();
  const pageHidden = usePageHidden(); const pageHiddenRef = useRef(pageHidden); pageHiddenRef.current = pageHidden;
  useEffect(() => { if (vid.current) vid.current.muted = muted; }, [muted]);
  const go = () => { const v = vid.current; if (!v || pageHiddenRef.current) return; cancelFade.current?.(); cancelFade.current = null; claimPlayback(regId, () => v.pause()); v.muted = muted; void v.play().then(() => { if (!v.muted) fadeIn(v); }).catch(() => { v.muted = true; void v.play().catch(() => {}); }); };
  useEffect(() => { const el = box.current; if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; } const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: "1200px 0px" }); io.observe(el); return () => io.disconnect(); }, []);
  useOnPlaybackFree(() => { if (inView.current && !holdPaused.current) go(); }, [muted]);
  useInView60(box, () => { inView.current = true; if (!holdPaused.current) go(); }, () => { const v = vid.current; inView.current = false; holdPaused.current = false; setHeld(false); if (v) { savePosition(regId, v.currentTime); cancelFade.current = v.muted || v.paused ? (v.pause(), null) : fadeOutThenPause(v, 200); } releasePlayback(regId); }, [muted]);
  useEffect(() => { const v = vid.current; if (!v) return; if (pageHidden) { wasPlaying.current = inView.current && !v.paused; v.pause(); } else if (wasPlaying.current) { wasPlaying.current = false; go(); } }, [pageHidden]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const v = vid.current; if (v && near) { const t = loadPosition(regId); if (t > 0) { try { v.currentTime = t; } catch { /* not ready */ } } } }, [near, regId]);

  const pressTimer = useRef<number | null>(null); const longFired = useRef(false); const startXY = useRef<[number, number]>([0, 0]);
  const cancelPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } };
  const down = (e: React.PointerEvent) => { longFired.current = false; startXY.current = [e.clientX, e.clientY]; pressTimer.current = window.setTimeout(() => { longFired.current = true; holdPaused.current = true; setHeld(true); vid.current?.pause(); }, 320); };
  const up = () => { cancelPress(); if (longFired.current) { longFired.current = false; holdPaused.current = false; setHeld(false); go(); } };
  const move = (e: React.PointerEvent) => { if (pressTimer.current !== null && Math.hypot(e.clientX - startXY.current[0], e.clientY - startXY.current[1]) > 10) cancelPress(); };
  const onTap = () => { if (held || longFired.current) return; if (onOpen && box.current) { onOpen(box.current); return; } toggleSound(); setFlash((n) => n + 1); };
  return (
    <div ref={box} className={"wvid wyt--clean" + (held ? " is-held" : "")}>
      <video ref={vid} className="wf-media" src={near ? src : undefined} poster={poster} aria-label={title} muted loop={!onEnded} onEnded={onEnded} playsInline preload={near ? "auto" : "metadata"} disablePictureInPicture
        onLoadedMetadata={(e) => { const t = loadPosition(regId); if (t > 0 && t < e.currentTarget.duration) e.currentTarget.currentTime = t; }}
        onTimeUpdate={(e) => { const v = e.currentTarget; if (v.duration) setProg(v.currentTime / v.duration); }} />
      <button type="button" className="wyt__tap" aria-label={(on ? "Turn sound off" : "Turn sound on") + ". Hold to pause"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()} onClick={onTap} />
      {flash > 0 && <span key={flash} className="wyt__flash" aria-hidden><SpeakerIcon on={on} /></span>}
      <span className="wyt__prog" aria-hidden><i style={{ width: (prog * 100).toFixed(1) + "%" }} /></span>
      <button type="button" className="wf-snd" aria-label={on ? "Turn sound off" : "Turn sound on"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); toggleSound(); }}><SpeakerIcon on={on} /></button>
    </div>
  );
}
