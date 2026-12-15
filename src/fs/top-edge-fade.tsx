"use client";
/* Edge fade for the home-screen app: a fixed, click-through strip in the page colour whose opacity follows the scroll (0 at the top, 1 after ~10px). It paints no blur and no dark tint, only the page colour fading to transparent, so content scrolling up eases into the status bar instead of being cut by a flat line. Only shown when the page runs standalone (html.is-standalone). */
import { useEffect } from "react";
export function TopEdgeFade() {
  useEffect(() => {
    const root = document.documentElement;
    const nav = navigator as Navigator & { standalone?: boolean };
    const standalone = nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches || new URLSearchParams(location.search).has("standalone");
    root.classList.toggle("is-standalone", standalone);
    let raf = 0;
    const tick = () => { raf = 0; const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0); root.style.setProperty("--fs-fade-o", String(Math.min(1, y / 10))); };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    tick();
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return <div className="fs-top-fade" aria-hidden="true" />;
}
