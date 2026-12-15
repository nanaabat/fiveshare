"use client";
/**
 * five Wrapped: a full-screen, tap-through story of your year on five (like Instagram / Spotify stories).
 * Tap the right side for the next slide, the left side for the previous one, hold to pause. Every slide has a Share button that opens the
 * regular share sheet with that slide as a 1080x1920 PNG. The slides you see are those same PNGs (wrapped-draw.ts), so what you tap through is what you share.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cardFont, loadImage, setCardFont } from "./share-card";
import { SHARE_CLOSED, openShare } from "./share-sheet";
import { drawWrappedSlide } from "./wrapped-draw";
import { wrappedAvailable, buildSlides, slideImageUrls, type EventInfo, type Slide, type WrappedApi } from "./wrapped-model";

const SLIDE_MS = 6500;
const HOLD_MS = 220;

const OPEN = "five:wrapped";
/** Open the Wrapped story from anywhere (the host lives in App next to the share sheet host). */
export function openWrapped(year: number) { if (!wrappedAvailable()) return; window.dispatchEvent(new CustomEvent<number>(OPEN, { detail: year })); }

/** Mounts the viewer when openWrapped() is called. Needs the signed-in user's token (via load), the feed (via resolve) and the profile link Share sends. */
export function WrappedHost({ enabled, load, resolve, shareUrl }: { enabled: boolean; load: (year: number) => Promise<WrappedApi>; resolve: (id: string) => EventInfo | null; shareUrl: string | null }) {
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => { const on = (e: Event) => setYear((e as CustomEvent<number>).detail); window.addEventListener(OPEN, on); return () => window.removeEventListener(OPEN, on); }, []);
  if (year == null || !enabled || !shareUrl) return null;
  return <WrappedViewer key={year} year={year} load={() => load(year)} resolve={resolve} shareUrl={shareUrl} onClose={() => setYear(null)} />;
}

/** A slim December banner (Line). */
export function WrappedBanner({ year, onOpen, onDismiss }: { year: number; onOpen: () => void; onDismiss: () => void }) {
  return (
    <div className="wr-banner">
      <button type="button" className="wr-banner-go" onClick={onOpen}><b>{year}</b><span>Your {year} Wrapped is here</span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <button type="button" className="wr-banner-x" onClick={onDismiss} aria-label="Dismiss"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /></svg></button>
    </div>
  );
}

/** The card on Mine (and anywhere else that wants one). */
export function WrappedEntry({ year, onOpen }: { year: number; onOpen: () => void }) {
  return (
    <button type="button" className="wr-entry" onClick={onOpen} aria-label={"Your " + year + " Wrapped"}>
      <span className="wr-entry-year" aria-hidden>{year}</span>
      <span className="wr-entry-tx"><b>Your {year} Wrapped</b><small>See your year on five</small></span>
      <svg className="wr-entry-go" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}

type Props = {
  year: number;
  /** GET /api/wrapped for this year (the caller adds the token and tz). */
  load: () => Promise<WrappedApi>;
  /** Looks an event up in the feed (title, photo, venue, start). */
  resolve: (id: string) => EventInfo | null;
  /** What Share sends: the profile link. */
  shareUrl: string;
  onClose: () => void;
};

export function WrappedViewer({ year, load, resolve, shareUrl, onClose }: Props) {
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; msg: string } | { status: "ready"; data: WrappedApi }>({ status: "loading" });
  const [idx, setIdx] = useState(0);
  const [held, setHeld] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [pngs, setPngs] = useState<Record<string, string>>({});
  const timer = useRef<number | undefined>(undefined);
  const heldRef = useRef(false);
  const reduced = useMemo(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => { let dead = false; load().then((d) => { if (!dead) setState({ status: "ready", data: d }); }).catch((e) => { if (!dead) setState({ status: "error", msg: e instanceof Error ? e.message : "Could not load" }); }); return () => { dead = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const data = state.status === "ready" ? state.data : null;
  const slides: Slide[] = useMemo(() => (data ? buildSlides(data, resolve) : []), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const slide = slides[idx] ?? null;

  // lock the page behind, close on Escape, arrows move
  useEffect(() => {
    document.documentElement.classList.add("shs-lock");
    return () => document.documentElement.classList.remove("shs-lock");
  }, []);
  useEffect(() => { const on = () => setSharing(false); window.addEventListener(SHARE_CLOSED, on); return () => window.removeEventListener(SHARE_CLOSED, on); }, []);

  // render every slide to a PNG with the app's font, current one first
  useEffect(() => {
    if (!slides.length) return; let dead = false; const urls: string[] = [];
    (async () => {
      try { const fam = getComputedStyle(document.body).fontFamily; if (fam) setCardFont(fam); await Promise.all(["500", "700", "800", "900"].map((w) => document.fonts.load(w + " 40px " + cardFont()))); } catch {}
      for (const s of slides) {
        const extra = await Promise.all(slideImageUrls(s).map((u) => loadImage(u)));
        if (dead) return;
        const c = drawWrappedSlide(s, shareUrl, extra);
        const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
        if (dead || !blob) continue;
        const u = URL.createObjectURL(blob); urls.push(u);
        setPngs((p) => ({ ...p, [s.id]: u }));
      }
    })();
    return () => { dead = true; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [slides, shareUrl]);

  const last = slides.length - 1;
  const go = useCallback((n: number) => { if (n < 0) return; if (n > last) { onClose(); return; } setIdx(n); }, [last, onClose]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (sharing) return; if (e.key === "Escape") onClose(); else if (e.key === "ArrowRight" || e.key === " ") go(idx + 1); else if (e.key === "ArrowLeft") go(idx - 1); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [go, idx, onClose, sharing]);

  const ready = Boolean(slide && pngs[slide.id]);
  const playing = ready && !held && !sharing && !reduced && idx < last; // the closing summary waits for you

  const down = (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; heldRef.current = false; window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { heldRef.current = true; setHeld(true); }, HOLD_MS); };
  const up = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    window.clearTimeout(timer.current);
    if (heldRef.current) { heldRef.current = false; setHeld(false); return; }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    go(e.clientX - r.left < r.width * 0.3 ? idx - 1 : idx + 1);
  };
  const cancel = () => { window.clearTimeout(timer.current); if (heldRef.current) { heldRef.current = false; setHeld(false); } };

  const share = () => {
    if (!slide || !data) return;
    setSharing(true);
    openShare({ kind: "wrapped", url: shareUrl, slide, name: data.user.name, handle: data.user.username, year });
  };

  const bg = slide ? slide.theme.bg : "#FF5A00";
  const ink = slide ? slide.theme.ink : "#161616";
  return (
    <div className="wr" style={{ background: bg, color: ink }} role="dialog" aria-modal="true" aria-label={"Your " + year + " Wrapped"}>
      {slides.length > 0 && (
        <div className="wr-bars" aria-hidden>
          {slides.map((s, i) => (
            <span key={s.id} className="wr-bar" style={{ background: ink === "#FFFFFF" ? "rgba(255,255,255,0.35)" : "rgba(22,22,22,0.22)" }}>
              <i key={i === idx ? "on" + idx : "i"} className={i < idx ? "done" : i === idx && playing ? "run" : i === idx && !reduced && idx < last ? "wait" : i === idx ? "done" : ""} style={{ background: ink, animationDuration: SLIDE_MS + "ms", animationPlayState: playing ? "running" : "paused" }} onAnimationEnd={() => { if (i === idx) go(idx + 1); }} />
            </span>
          ))}
        </div>
      )}
      <button type="button" className="wr-x" aria-label="Close" onClick={onClose} style={{ color: ink }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
      </button>
      {state.status === "loading" && <div className="wr-msg"><b>getting your {year}…</b></div>}
      {state.status === "error" && <div className="wr-msg"><b>couldn’t load your Wrapped</b><p>{state.msg}</p><button type="button" className="wr-btn" onClick={onClose}>Close</button></div>}
      {data && slides.length === 0 && <div className="wr-msg"><b>nothing to wrap yet</b><p>Post a line, seal one, or tap in to an event and your {year} will show up here.</p><button type="button" className="wr-btn" onClick={onClose}>Close</button></div>}
      {slide && (
        <>
          <div className="wr-stage" onPointerDown={down} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={(e) => e.preventDefault()}>
            {pngs[slide.id] && <img key={slide.id} className="wr-img" src={pngs[slide.id]} alt={"Wrapped slide " + (idx + 1) + " of " + slides.length} draggable={false} />}
          </div>
          <div className="wr-foot"><button type="button" className="wr-btn" onClick={share} disabled={!ready}>Share</button></div>
        </>
      )}
    </div>
  );
}
