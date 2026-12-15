"use client";
// In-app launch intro: the outlined 5 draws on, the neon glow flickers in, the "five" wordmark lands, then it fades into the app (~1.4s).
// CSS + SVG only. The app mounts and loads underneath the whole time. Tap (or Esc) skips. prefers-reduced-motion: a still logo for 300ms.
// Whether to show is decided by splash-boot.ts before first paint (html.fs-splash-pending); this component renders nothing otherwise.
import { useCallback, useEffect, useRef, useState } from "react";
import { CORE_W, FIVE5_D, FILL_OPACITY, GLOW, MARK_VIEWBOX, WM_GLOW, WM_SCALE, WM_X, WM_Y, WORDMARK_D, WORDMARK_FILL } from "./splash-art";

type Mode = { color: "orange" | "red"; reduced: boolean };
const FADE_AT_MS = 1220, END_MS = 1420, REDUCED_FADE_AT_MS = 300, REDUCED_END_MS = 460, SKIP_FADE_MS = 180;

export function Splash() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [leaving, setLeaving] = useState(false);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("fs-splash-pending")) return;
    setMode({ color: root.getAttribute("data-fs-splash") === "orange" ? "orange" : "red", reduced: root.getAttribute("data-fs-splash-motion") === "reduced" });
    return () => { timers.current.forEach(window.clearTimeout); timers.current = []; };
  }, []);

  // Our overlay is on screen now: drop the CSS-only cover that bridged first paint to hydration.
  useEffect(() => { if (mode) document.documentElement.classList.remove("fs-splash-pending"); }, [mode]);

  // Status bar / browser chrome go dark while the intro is up, then back to whatever the app set.
  useEffect(() => {
    if (!mode) return;
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const prev = metas.map((m) => m.content);
    metas.forEach((m) => { m.content = "#141414"; });
    return () => { metas.forEach((m, i) => { m.content = prev[i]; }); };
  }, [mode]);

  const skip = useCallback(() => {
    setLeaving((was) => { if (!was) later(() => setMode(null), SKIP_FADE_MS); return true; });
  }, []);

  useEffect(() => {
    if (!mode) return;
    later(() => setLeaving(true), mode.reduced ? REDUCED_FADE_AT_MS : FADE_AT_MS);
    later(() => setMode(null), mode.reduced ? REDUCED_END_MS : END_MS);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") skip(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [mode, skip]);

  if (!mode) return null;
  return (
    <div className={"fs-splash" + (leaving ? " is-leaving" : "") + (mode.reduced ? " is-reduced" : "")} data-color={mode.color} onPointerDown={skip} role="presentation" aria-hidden="true">
      <svg className="fs-splash__mark" viewBox={MARK_VIEWBOX.join(" ")} overflow="visible" focusable="false">
        <path className="sp-fill" d={FIVE5_D} fillOpacity={FILL_OPACITY} />
        <g className="sp-glow" fill="none" strokeLinejoin="round">
          {GLOW.map(([e, o]) => <path key={e} className="sp-main" d={FIVE5_D} strokeOpacity={o} strokeWidth={+(CORE_W + 2 * e).toFixed(2)} />)}
        </g>
        <path className="sp-core" d={FIVE5_D} pathLength={1} fill="none" strokeWidth={CORE_W} strokeLinejoin="round" />
        <g transform={"translate(" + WM_X.toFixed(3) + " " + WM_Y.toFixed(3) + ") scale(" + WM_SCALE.toFixed(5) + ")"}>
          <g className="sp-wm">
            <g fill="none" strokeLinejoin="round">
              {WM_GLOW.map(([e, o]) => <path key={e} className="sp-main" d={WORDMARK_D} strokeOpacity={o} strokeWidth={+((2 * e) / WM_SCALE).toFixed(2)} />)}
            </g>
            <path d={WORDMARK_D} fill={WORDMARK_FILL} />
          </g>
        </g>
      </svg>
    </div>
  );
}
