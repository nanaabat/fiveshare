"use client";
/* Pull to refresh, Instagram style. Reusable: wrap any scroll area (or the window) .
   Rubber-band pull (resistance grows with distance), a small spinner that turns with the pull and spins while refreshing,
   then new content fades in at the top. Touch only; does nothing when the page is not at the top.
   Usage: const ptr = usePullRefresh(async () => { await reload(); }); <PullSpinner {...ptr} />  plus class "ptr-fresh" on newly added items. */
import { useEffect, useRef, useState } from "react";

const THRESHOLD = 64; // px of resisted pull that triggers a refresh
const MAX = 110;

export function usePullRefresh(onRefresh: () => Promise<void> | void, enabled = true) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const pullRef = useRef(0);
  const busy = useRef(false);
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;
    const ts = (e: TouchEvent) => { if (busy.current || !atTop() || e.touches.length !== 1) { startY.current = null; return; } startY.current = e.touches[0].clientY; };
    const tm = (e: TouchEvent) => {
      if (startY.current === null || busy.current) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy <= 0 || !atTop()) { if (pullRef.current) { pullRef.current = 0; setPull(0); } return; }
      const resisted = Math.min(MAX, dy * 0.5 * (1 - Math.min(0.5, dy / 1200))); // rubber band
      pullRef.current = resisted; setPull(resisted);
      if (e.cancelable) e.preventDefault();
    };
    const te = async () => {
      if (startY.current === null) return;
      startY.current = null;
      if (pullRef.current >= THRESHOLD) {
        busy.current = true; setRefreshing(true); pullRef.current = THRESHOLD; setPull(THRESHOLD);
        try { await onRefresh(); } finally { busy.current = false; setRefreshing(false); pullRef.current = 0; setPull(0); }
      } else { pullRef.current = 0; setPull(0); }
    };
    window.addEventListener("touchstart", ts, { passive: true });
    window.addEventListener("touchmove", tm, { passive: false });
    window.addEventListener("touchend", te, { passive: true });
    window.addEventListener("touchcancel", te, { passive: true });
    return () => { window.removeEventListener("touchstart", ts); window.removeEventListener("touchmove", tm); window.removeEventListener("touchend", te); window.removeEventListener("touchcancel", te); };
  }, [enabled, onRefresh]);
  return { pull, refreshing, threshold: THRESHOLD };
}

export function PullSpinner({ pull, refreshing, threshold }: { pull: number; refreshing: boolean; threshold: number }) {
  const k = Math.min(1, pull / threshold);
  if (pull <= 0 && !refreshing) return null;
  return (
    <div className={"ptr" + (refreshing ? " is-refreshing" : "")} style={{ transform: "translate(-50%," + (pull - 36) + "px)", opacity: refreshing ? 1 : k }} aria-hidden>
      <svg width="22" height="22" viewBox="0 0 24 24" style={{ transform: "rotate(" + (k * 270) + "deg)" }}>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="2.4" />
        <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </div>
  );
}
