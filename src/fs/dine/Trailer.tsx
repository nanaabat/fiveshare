"use client";
/* Official trailer / teaser that always plays, Netflix style.
   - YouTube IFrame API: autoplay=1, mute=1, playsinline=1, controls=0, loop + playlist=<id>, modestbranding, rel=0.
   - Hosted mp4/HLS (item field "mp4") uses <video muted autoplay playsinline loop preload>.
   - The poster stays on top until the player really reports PLAYING, then the video fades in over it: never a black, blank or
     half-loaded frame, and no play button.
   - role "active": plays. role "preload": loads muted and pauses itself as soon as it is ready, so a swipe starts it instantly.
   - If autoplay is refused (e.g. iOS Low Power Mode), the poster stays and gets a slow Ken Burns zoom (class "kb" on the parent).
   - prefers-reduced-motion or data saver: poster only, no player.
   The parent owns the sound state (session-wide, see sound.ts). */
import { useEffect, useRef, useState } from "react";

type YTPlayer = {
  playVideo(): void; pauseVideo(): void; mute(): void; unMute(): void; isMuted(): boolean;
  seekTo(s: number, allow: boolean): void; getPlayerState(): number; getCurrentTime(): number; destroy(): void;
  getIframe(): HTMLIFrameElement;
};
type YTNS = { Player: new (el: HTMLElement, opts: object) => YTPlayer; PlayerState: Record<string, number> };
declare global { interface Window { YT?: YTNS; onYouTubeIframeAPIReady?: () => void } }

let apiP: Promise<YTNS> | null = null;
export function loadYT(): Promise<YTNS> {
  if (apiP) return apiP;
  apiP = new Promise<YTNS>((resolve) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch {} if (window.YT) resolve(window.YT); };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.async = true; document.head.appendChild(s);
    }
    const poll = window.setInterval(() => { if (window.YT?.Player) { clearInterval(poll); resolve(window.YT); } }, 120);
  });
  return apiP;
}

/* Warm the YouTube connection early so the hero starts sooner. */
export function warmYouTube() {
  for (const h of ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://i.ytimg.com", "https://www.google.com"]) {
    if (document.querySelector('link[rel="preconnect"][href="' + h + '"]')) continue;
    const l = document.createElement("link"); l.rel = "preconnect"; l.href = h; l.crossOrigin = ""; document.head.appendChild(l);
  }
  loadYT().catch(() => {});
}

export function stillOnly(): boolean {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (c?.saveData) return true;
  } catch {}
  return false;
}

/* Reels-style loading for a row: "near" once it is within ~1.5 screens (clips start loading, preload="auto"),
   "seen" once it is at least half on screen (the active clip plays). */
/* Loading order: the hero clip gets the network first. Rows below only start preloading once a clip has actually
   played (or after 5 s), so on a slow phone connection they never compete with what is on screen. */
let rowsGo = false;
const goSubs = new Set<() => void>();
function releaseRows() { if (rowsGo) return; rowsGo = true; goSubs.forEach((f) => f()); goSubs.clear(); }
function useRowsGo() {
  const [go, setGo] = useState(rowsGo);
  useEffect(() => {
    if (rowsGo) { setGo(true); return; }
    const f = () => setGo(true); goSubs.add(f);
    const t = window.setTimeout(releaseRows, 5000);
    return () => { goSubs.delete(f); clearTimeout(t); };
  }, []);
  return go;
}

export function useRowView(ref: { current: Element | null }, ratio = 0.5, dep: unknown = 0) {
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const a = new IntersectionObserver((es) => { for (const e of es) setNear(e.isIntersecting); }, { rootMargin: "150% 0px 150% 0px" });
    const b = new IntersectionObserver((es) => { for (const e of es) setSeen(e.intersectionRatio >= ratio); }, { threshold: [0, ratio, 0.8] });
    a.observe(el); b.observe(el);
    return () => { a.disconnect(); b.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep]);
  const go = useRowsGo();
  return { near: (near && go) || seen, seen };
}

/* Once a hosted clip has been mounted it stays mounted (paused when off screen) so a swipe back or scroll back is instant.
   YouTube iframes are still unmounted when not near (they are heavy). */
export function useSticky(on: boolean, keep: boolean) {
  const [s, setS] = useState(on);
  useEffect(() => { if (on && !s) setS(true); }, [on, s]);
  return on || (keep && s);
}

export const isFile = (s: string | null | undefined) => Boolean(s && (/^https?:\/\//.test(s) || /\.(mp4|m3u8|webm)(\?|$)/i.test(s)));

type Props = {
  id: string;                 // YouTube id, or a hosted video URL
  muted: boolean;
  start?: number;
  mode?: "cover" | "fit";
  role?: "active" | "preload";
  paused?: boolean;           // e.g. hero scrolled off screen, or the viewer is open on top
  onLive?: (live: boolean) => void;
  poster?: string;            // hosted clip: its own first frame, shown until it plays (no black flash) // true while the clip is actually showing and playing (cards fade their words then)
};

const CHROME_MS = 4600;

export function Trailer({ id, muted, start = 0, mode = "cover", role = "active", paused = false, onLive, poster }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const yt = useRef<YTPlayer | null>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [skip, setSkip] = useState(true);
  const [clean, setClean] = useState(false); // YouTube's own centre controls have faded
  const hideT = useRef(0);
  const st = useRef({ role, paused, muted, playedOnce: false, ready: false, shown: false, unmutedAt: 0, forced: false });
  st.current.role = role; st.current.paused = paused; st.current.muted = muted;
  const file = isFile(id);

  useEffect(() => { setSkip(stillOnly()); }, []);

  /* YouTube flashes its own centre controls for ~3 s when a video is unmuted: keep the poster frame up meanwhile (sound already plays), so no
     play/pause button ever shows. */
  const veil = () => { if (!st.current.shown) return; setClean(false); if (hideT.current) clearTimeout(hideT.current); hideT.current = window.setTimeout(() => { hideT.current = 0; setClean(true); }, CHROME_MS); };
  const kb = (yes: boolean) => { const p = host.current?.parentElement; if (p) p.classList.toggle("kb", yes); };

  /* --- hosted file --- */
  useEffect(() => {
    if (!file || skip) return;
    const v = vid.current; if (!v) return;
    v.muted = true; v.defaultMuted = true; v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
    const playing = () => { st.current.playedOnce = true; setOn(true); kb(false); };
    v.addEventListener("playing", playing);
    if (role === "active" && !paused) v.play().catch(() => kb(true));
    const t = window.setTimeout(() => { if (!st.current.playedOnce && st.current.role === "active") kb(true); }, 4500);
    return () => { v.removeEventListener("playing", playing); clearTimeout(t); kb(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, skip, id]);

  /* --- YouTube --- */
  useEffect(() => {
    if (file || skip) return;
    let dead = false, player: YTPlayer | null = null, stallT = 0, refuseT = 0, revealT = 0;
    const mount = document.createElement("div");
    host.current?.appendChild(mount);
    loadYT().then((YT) => {
      if (dead) return;
      player = new YT.Player(mount, {
        host: "https://www.youtube-nocookie.com",
        videoId: id,
        playerVars: { autoplay: 1, mute: 1, playsinline: 1, controls: 0, loop: 1, playlist: id, modestbranding: 1, rel: 0, iv_load_policy: 3, disablekb: 1, fs: 0, start: Math.max(0, Math.floor(start)), enablejsapi: 1, origin: window.location.origin },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            st.current.ready = true;
            const p = e.target; yt.current = p;
            try { p.mute(); const f = p.getIframe(); f.setAttribute("allow", "autoplay; encrypted-media"); f.setAttribute("tabindex", "-1"); f.setAttribute("title", "Trailer"); } catch {}
            if (st.current.role === "active" && !st.current.paused) { try { p.playVideo(); } catch {} }
          },
          onStateChange: (e: { data: number; target: YTPlayer }) => {
            const p = e.target, s = e.data;
            if (s === 1) {
              if (st.current.role !== "active" || st.current.paused) { try { p.pauseVideo(); } catch {} return; } // preload: buffered, hold
              st.current.playedOnce = true; kb(false);
              if (stallT) { clearTimeout(stallT); stallT = 0; }
              if (!st.current.muted && !st.current.forced) { try { if (p.isMuted()) { st.current.unmutedAt = Date.now(); veil(); p.unMute(); } } catch {} }
              if (!revealT) revealT = window.setTimeout(() => {
                revealT = 0; setOn(true);
                // First reveal waits for YouTube's centre play/pause overlay to fade (~3 s), so no play button ever shows.
                if (!st.current.shown) { if (hideT.current) clearTimeout(hideT.current); hideT.current = window.setTimeout(() => { hideT.current = 0; st.current.shown = true; setClean(true); }, CHROME_MS); }
              }, 250);
            } else if (s === 0) { // ended: loop (loop+playlist normally handles this)
              if (st.current.role === "active" && !st.current.paused) { try { p.seekTo(Math.max(0, start), true); p.playVideo(); } catch {} }
            } else if (s === 2) { // paused
              if (st.current.role === "active" && !st.current.paused) {
                // The browser refused sound (it pauses a video that unmutes without a tap inside it, e.g. iOS): keep playing muted, Netflix style,
                // and try sound again on the next tap. Never leave YouTube's paused overlay (play button) on screen.
                if (!st.current.muted && Date.now() - st.current.unmutedAt < 4000) { st.current.forced = true; try { p.mute(); } catch {} }
                try { p.playVideo(); } catch {}
                window.setTimeout(() => { try { if (p.getPlayerState() === 2 && st.current.role === "active" && !st.current.paused) setOn(false); } catch {} }, 900);
              } else setOn(false);
            } else if (s === 3) { // buffering: keep showing the video unless it stalls long
              if (!stallT) stallT = window.setTimeout(() => { stallT = 0; try { if (p.getPlayerState() === 3) setOn(false); } catch {} }, 2500);
            }
          },
          onError: () => { setOn(false); kb(true); },
        },
      });
      yt.current = player;
    }).catch(() => kb(true));
    refuseT = window.setTimeout(() => { if (!st.current.playedOnce && st.current.role === "active" && !st.current.paused) kb(true); }, 5000);
    return () => {
      dead = true; if (hideT.current) clearTimeout(hideT.current); clearTimeout(refuseT); clearTimeout(stallT); clearTimeout(revealT);
      try { player?.destroy(); } catch {}
      yt.current = null; mount.remove(); kb(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, skip, id]);

  /* role / paused changes */
  useEffect(() => {
    if (skip) return;
    const wantPlay = role === "active" && !paused;
    if (file) {
      const v = vid.current; if (!v) return;
      if (wantPlay) v.play().catch(() => kb(true)); else v.pause();
      return;
    }
    const p = yt.current; if (!p || !st.current.ready) return;
    try { if (wantPlay) { p.mute(); if (!muted && !st.current.forced) { st.current.unmutedAt = Date.now(); veil(); p.unMute(); } p.playVideo(); } else p.pauseVideo(); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, paused, skip]);

  /* after the browser forced a mute, the next tap anywhere tries sound again (the tap is the permission) */
  useEffect(() => {
    if (skip || file) return;
    const retry = () => { const p = yt.current; if (!p || !st.current.forced || st.current.muted || st.current.role !== "active") return; st.current.forced = false; st.current.unmutedAt = Date.now(); veil(); try { p.unMute(); p.playVideo(); } catch {} };
    window.addEventListener("pointerup", retry, true); window.addEventListener("touchend", retry, true);
    return () => { window.removeEventListener("pointerup", retry, true); window.removeEventListener("touchend", retry, true); };
  }, [skip, file]);

  /* sound */
  useEffect(() => {
    if (skip || role !== "active") return;
    if (file) { const v = vid.current; if (v) { v.muted = muted; if (!muted) v.play().catch(() => {}); } return; }
    const p = yt.current; if (!p || !st.current.ready) return;
    st.current.forced = false;
    try { if (muted) p.mute(); else { st.current.unmutedAt = Date.now(); veil(); p.unMute(); p.playVideo(); } } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [muted, role, skip]);

  const visible = on && role === "active" && (file || clean);
  const live = visible && !paused;
  useEffect(() => { if (live) releaseRows(); }, [live]);
  const liveCb = useRef(onLive); liveCb.current = onLive;
  useEffect(() => { liveCb.current?.(live); }, [live]);
  useEffect(() => () => liveCb.current?.(false), []);
  if (skip) return null;
  return (
    <div ref={host} className={"dd-trailer " + mode + (visible ? " on" : "")} data-role={role} data-vid={id} aria-hidden>
      {file && <video ref={vid} src={id} poster={poster || id.replace(/\.mp4(\?.*)?$/i, ".jpg")} muted autoPlay={role === "active"} loop playsInline preload="auto" />}
    </div>
  );
}
