"use client";
/* Dock + icons ported from nanaabat/nana (new/esi): Ii1DesktopShell phone tabs, Ii1LineFloatingDock, Ii1LineDockIcons, Ii1ActionIcons, LineWaterDropIcon. */
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { liveLineFallbackAv } from "./avatar";

export const Ico = {
  heart: (filled = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 7.5a3.8 3.8 0 0 1 7 3.3C19 15.6 12 20 12 20Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={filled ? "currentColor" : "none"} /></svg>,
  comment: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4 3.2V16H7.5A2.5 2.5 0 0 1 5 13.5v-7Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /></svg>,
  share: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round" /></svg>,
  repost: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M17 1v4H7a4 4 0 0 0-4 4v2M7 23v-4h10a4 4 0 0 0 4-4v-2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /><path d="m17 1 3 3-3 3M7 23l-3-3 3-3" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  stats: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 19V11M10 19V5M16 19v-7M22 19V8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>,
  save: (filled = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.2L6 20V5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={filled ? "currentColor" : "none"} /></svg>,
  fork: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="6" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="18" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="6" cy="18" r="2.25" stroke="currentColor" strokeWidth="1.55" /><path d="M6 8.25v7.5M18 8.25v1.5A5.25 5.25 0 0 1 12.75 15H6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  drop: <svg className="ii1-line-drop" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 3.2c0 0 6.4 7.1 6.4 11.2A6.4 6.4 0 0 1 12 20.8 6.4 6.4 0 0 1 5.6 14.4C5.6 10.3 12 3.2 12 3.2Z" fill="currentColor" /></svg>,
  /* Line dock */
  ladder: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M8 3v18M16 3v18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><path d="M8 7h8M8 12h8M8 17h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>,
  chains: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M8.5 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM15.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" strokeWidth="1.55" /><path d="M10.5 9.2 13.5 14.8" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  yours: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 4.5c-2.2 3.2-4 5.8-4 8.5a4 4 0 1 0 8 0c0-2.7-1.8-5.3-4-8.5Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /><path d="M7 19.5h10" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  worlds: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.55" /><path d="M4.5 12h15M12 3.8c2.4 2.6 3.6 5.4 3.6 8.2S14.4 17.6 12 20.2C9.6 17.6 8.4 14.8 8.4 12S9.6 6.4 12 3.8Z" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" /></svg>,
  /* generic dock extras in the same stroke language */
  search: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.55" /><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  top10: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7 5v9M7 5 5 6.5M13 9.5a2.5 2.5 0 1 1 5 0v1a2.5 2.5 0 1 1-5 0v-1Z" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 19h16" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  ticket: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v2a2 2 0 0 0 0 3v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-2a2 2 0 0 0 0-3v-2Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /><path d="M14 7v10" stroke="currentColor" strokeWidth="1.55" strokeDasharray="1.8 2.2" /></svg>,
  fork2: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M16.5 3c-1.7 1.4-2.5 3.6-2.5 6 0 1.8.8 3 2.5 3V21" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  plane: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M3 13.5 21 4l-4.5 16-4.2-5.2L8 17v-4.2L3 13.5Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /></svg>,
  car: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 15.5V12l1.6-4.2A2 2 0 0 1 8.5 6.5h7a2 2 0 0 1 1.9 1.3L19 12v3.5M5 15.5h14M5 15.5v2.2M19 15.5v2.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /><circle cx="8.5" cy="13" r=".9" fill="currentColor" /><circle cx="15.5" cy="13" r=".9" fill="currentColor" /></svg>,
  split: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.55" /><path d="M12 7.5v9M14.3 9.4c-.4-.9-1.3-1.4-2.3-1.4-1.3 0-2.3.7-2.3 1.7s.9 1.5 2.3 1.8c1.4.3 2.3.8 2.3 1.8s-1 1.7-2.3 1.7c-1.1 0-2-.5-2.4-1.5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" /></svg>,
  help: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.55" /><path d="M9.8 9.6a2.3 2.3 0 0 1 4.4.8c0 1.5-2.2 1.8-2.2 3.2M12 16.6v.01" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  pin: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /><circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.55" /></svg>,
  people: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="9" cy="9" r="3.2" stroke="currentColor" strokeWidth="1.55" /><path d="M3.5 19c.9-3 3-4.4 5.5-4.4s4.6 1.4 5.5 4.4M16 6.2a3 3 0 0 1 0 5.6M17.5 14.9c1.6.6 2.7 1.9 3.2 4.1" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  plus: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  bookmark: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.2L6 20V5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /></svg>,
  user: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="8.6" r="3.6" stroke="currentColor" strokeWidth="1.65" /><path d="M4.6 19.6c1.7-2.8 4.1-4.2 7.4-4.2s5.7 1.4 7.4 4.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" /></svg>,
  /* Pine bar (Verse mock): custom icons in the Line dock stroke language */
  pineVerse: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 5.5c1.2-1 3.6-1.3 7 .6 3.4-1.9 5.8-1.6 7-.6v13c-1.2-1-3.6-.7-7 1.2-3.4-1.9-5.8-2.2-7-1.2v-13Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M12 6.1v13.6M7.5 9.6c.9-.2 1.8 0 2.6.4M7.5 12.8c.9-.2 1.8 0 2.6.4M14 10c.8-.4 1.7-.6 2.6-.4M14 13.2c.8-.4 1.7-.6 2.6-.4" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round"/></svg>,
  pineVaurs: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4.5 5.5v6.2a7.5 7.5 0 0 0 15 0V5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><path d="M9 5.5v6a3 3 0 0 0 6 0v-6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round"/></svg>,
  pineVous: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.6"/><path d="M8.1 8.1a5.5 5.5 0 0 0 0 7.8M15.9 8.1a5.5 5.5 0 0 1 0 7.8" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round"/><path d="M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round"/></svg>,
  pineVault: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3.8" y="4.3" width="16.4" height="15.4" rx="3.2" stroke="currentColor" strokeWidth="1.6"/><circle cx="11.4" cy="12" r="3.1" stroke="currentColor" strokeWidth="1.55"/><path d="M11.4 12h3.4M17.4 9.6v4.8" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round"/></svg>,
  back: <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M14.5 6 9 12l5.5 6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

/* Bottom phone tabs. Labels match the Line screenshot. Ids still open the existing pages:
   Dine → wine id (events), Mine → mine, Line → line, Pine → pine, Wine → dine id (plans hub). Dine/Wine are restored from before PR #10 (which had relabeled them Here/How). */
const TAB_ICONS = {
  wine: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3.2" y="3.2" width="9.2" height="9.2" rx="2.2" stroke="currentColor" strokeWidth="2" /><rect x="12.4" y="4.4" width="7.6" height="7.6" rx="2" stroke="currentColor" strokeWidth="2" /><rect x="4.4" y="12.4" width="7.6" height="7.6" rx="2" stroke="currentColor" strokeWidth="2" /><circle cx="16.6" cy="16.6" r="3.7" stroke="currentColor" strokeWidth="2" /></svg>,
  mine: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="8.6" r="3.6" stroke="currentColor" strokeWidth="2.15" /><path d="M4.6 19.6c1.7-2.8 4.1-4.2 7.4-4.2s5.7 1.4 7.4 4.2" stroke="currentColor" strokeWidth="2.15" strokeLinecap="round" /></svg>,
  line: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 3.1s-5.7 6.6-5.7 10.6a5.7 5.7 0 1 0 11.4 0C17.7 9.7 12 3.1 12 3.1Z" stroke="currentColor" strokeWidth="2.05" strokeLinejoin="round" /></svg>,
  pine: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3.95" y="7.05" width="10.3" height="10.3" rx="2.9" stroke="currentColor" strokeWidth="1.9" /><rect x="9.75" y="7.05" width="10.3" height="10.3" rx="2.9" stroke="currentColor" strokeWidth="1.9" /></svg>,
  dine: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20.2 3.8 5.8h16.4L12 20.2Z" stroke="currentColor" strokeWidth="2.05" strokeLinejoin="round" /><path d="M12 8.2v5.4" stroke="currentColor" strokeWidth="2.05" strokeLinecap="round" /><path d="M12 13.6 15.1 15.2" stroke="currentColor" strokeWidth="2.05" strokeLinecap="round" /><circle cx="12" cy="13.6" r="1.05" fill="currentColor" /></svg>,
};
export type PhoneTabId = "wine" | "mine" | "line" | "pine" | "dine";
export const PHONE_TABS: { id: PhoneTabId; label: string }[] = [
  { id: "wine", label: "Dine" }, { id: "mine", label: "Mine" }, { id: "line", label: "Line" }, { id: "pine", label: "Pine" }, { id: "dine", label: "Wine" },
];

export function PhoneTabs({ active, onSelect, avatarUrl, avatarFallback, pineTiles = [], dot }: { active: PhoneTabId; onSelect: (id: PhoneTabId) => void; avatarUrl?: string | null; avatarFallback?: string; pineTiles?: string[]; dot?: PhoneTabId | null }) {
  const minePhoto = Boolean(avatarUrl);
  const mineFace = avatarUrl || liveLineFallbackAv();
  /* Pine: up to three equal tiles of what you engaged with most recently (people, event posts). App passes real, deduped images only; with none it falls back to the drawn glyph. */
  const pineShown = pineTiles.filter(Boolean).slice(0, 3);
  return (
    <nav className="ii1-phone-tabs" aria-label="five tabs">
      {PHONE_TABS.map((tab) => {
        const on = active === tab.id;
        return (
          <button key={tab.id} type="button" className={"ii1-phone-tabs__item" + (on ? " is-active" : "") + (tab.id === "mine" ? " ii1-phone-tabs__item--avatar" : "") + (tab.id === "pine" ? " ii1-phone-tabs__item--ours" : "") + (tab.id === "line" ? " ii1-phone-tabs__item--line" : "")}
            aria-label={tab.label} aria-current={on ? "page" : undefined} onClick={() => onSelect(tab.id)}>
            <span className="ii1-phone-tabs__icon">
              {tab.id === "mine" ? <img src={mineFace} alt="" className={"ii1-phone-tabs__avatar" + (minePhoto ? "" : " is-fallback")} />
                : tab.id === "pine" && pineShown.length > 0 ? <span className="ii1-phone-tabs__pine" data-n={pineShown.length} aria-hidden>{pineShown.map((src, i) => <img key={src + i} src={src} alt="" className={"ii1-phone-tabs__pine-face" + (avatarUrl && src === avatarUrl ? " is-own" : "")} />)}</span>
                : TAB_ICONS[tab.id]}
            </span>
            <span className="ii1-phone-tabs__label">{tab.label}</span>
            {dot === tab.id && <i className="ii1-phone-tabs__dot" aria-hidden />}
          </button>
        );
      })}
    </nav>
  );
}

export type DockItem = { id: string; label: string; icon: ReactNode };
/** nana Line floating dock: two icons, a wide pill, two icons. Used on every tab as the upper dock. */
const DOCK_DOUBLE_TAP_MS = 320;
export function FloatDock({ items, active, onSelect, pill, onPill, ariaLabel = "Section navigation", pillDoubleTap = false, hintKey = "fs_dock_drop_hint", squareSlide = false }: { items: DockItem[]; active: string; onSelect: (id: string) => void; pill: string; onPill: () => void; ariaLabel?: string; pillDoubleTap?: boolean; hintKey?: string; squareSlide?: boolean }) {
  const lastTap = useRef<number | null>(null); const armTimer = useRef<number | undefined>(undefined);
  const [armed, setArmed] = useState(false); const [hint, setHint] = useState(false);
  const needDouble = () => pillDoubleTap && !(typeof window !== "undefined" && window.matchMedia?.("(min-width: 821px)").matches);
  useEffect(() => { if (!pillDoubleTap) return; try { if (!localStorage.getItem(hintKey) && needDouble()) setHint(true); } catch { /* ignore */ } return () => window.clearTimeout(armTimer.current); }, [pillDoubleTap, hintKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const fire = () => { setArmed(false); window.clearTimeout(armTimer.current); lastTap.current = null; if (hint) { setHint(false); try { localStorage.setItem(hintKey, "1"); } catch { /* ignore */ } } onPill(); };
  const tapPill = () => {
    if (!needDouble()) { fire(); return; }
    const now = Date.now();
    if (lastTap.current != null && now - lastTap.current <= DOCK_DOUBLE_TAP_MS) { fire(); return; }
    lastTap.current = now; setArmed(true); window.clearTimeout(armTimer.current); armTimer.current = window.setTimeout(() => { setArmed(false); lastTap.current = null; }, DOCK_DOUBLE_TAP_MS);
  };
  const pillLabel = pillDoubleTap ? pill + ", double tap to drop" : pill;
  /* Pine mock (squareSlide): ONE shared black filleted-square indicator that slides to the selected icon. */
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useEffect(() => {
    if (!squareSlide) return;
    const place = () => {
      const nav = navRef.current; const ic = nav?.querySelector<HTMLElement>(".ii1-line-dock__icon-btn.is-on .ii1-line-dock__icon");
      if (!nav || !ic) { setInd(null); return; }
      const a = nav.getBoundingClientRect(), b = ic.getBoundingClientRect();
      setInd({ x: b.left - a.left - 3, y: b.top - a.top - 3, w: b.width + 6, h: b.height + 6 });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [squareSlide, active]);
  const btn = (it: DockItem) => (
    <button key={it.id} type="button" className={"ii1-line-dock__icon-btn" + (active === it.id ? " is-on" : "")} aria-current={active === it.id ? "page" : undefined} aria-label={it.label} title={it.label} onClick={() => onSelect(it.id)}>
      <span className="ii1-line-dock__icon" aria-hidden>{it.icon}</span>
      <span className="ii1-line-dock__label">{it.label}</span>
    </button>
  );
  return (
    <nav ref={navRef} className={"ii1-line-dock is-edge-bottom is-horizontal ii1-line-dock--locked" + (squareSlide ? " pc-verse-dock" : "")} aria-label={ariaLabel}>
      {squareSlide && ind && <span className="pc-verse-ind" aria-hidden style={{ width: ind.w, height: ind.h, transform: "translate(" + ind.x + "px, " + ind.y + "px)" }} />}
      {items.slice(0, 2).map(btn)}
      <button type="button" className={"ii1-line-dock__drop" + (armed ? " is-compose-armed" : "")} aria-label={pillLabel} title={pillDoubleTap ? "Double tap to drop" : pill} onClick={tapPill}>{pill}{hint ? <span className="ii1-line-dock__action-hint" aria-hidden>Double tap</span> : null}</button>
      {items.slice(2, 4).map(btn)}
    </nav>
  );
}

/** five verified mark: nana's scalloped orange seal with a white check. The only orange in the app. School accounts/sources are orange; students are black. Admin-set only. */
const SEAL_D = (() => { const n = 10, N = 96; let d = ""; for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2, r = 9.2 + 0.85 * Math.cos(n * t); d += (i ? "L" : "M") + (12 + r * Math.cos(t)).toFixed(2) + " " + (12 + r * Math.sin(t)).toFixed(2); } return d + "Z"; })();
export function VerifiedSeal({ size = 16, title = "Verified", kind = "school" }: { size?: number; title?: string; kind?: "school" | "student" }) {
  return <svg className="five-seal" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={title}><title>{title}</title><path d={SEAL_D} fill={kind === "student" ? "#111111" : "#f5821f"} /><path d="M7.9 12.3l2.8 2.8 5.5-5.8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
