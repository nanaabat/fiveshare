"use client";
/* Desktop chrome for five (>= 1024px only): Pinterest-style search bar, Instagram-sidebar brand link + "More" menu,
   and Netflix-style arrows + arrow-key scrolling on the Dine rows. Ported from the local mock's desk-ipn.js into React.
   Below 1024px nothing is rendered and no class, attribute or listener is added, so phone views are untouched. */
import { useEffect, useState } from "react";
/* desktop-ipn.css is loaded by the effect below as a <link> appended at the END of <head>, so it wins the cascade over the Dine/Wine CSS chunks that components import (those are emitted after layout CSS). */

const DESK = "(min-width: 1024px)";
const CSS_ID = "five-desktop-css";
const RAILS = ".dd-toprow, .dd-rowscroll, .ds-scroll";

function useDesktop() {
  const [desk, setDesk] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(DESK);
    const sync = () => setDesk(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return desk;
}

function placeholderFor() {
  const t = new URLSearchParams(location.search).get("tab") || "";
  return t === "wine" ? "Search dishes, spots, deals" : t === "dine" ? "Search shows, events, nights out" : t === "pine" ? "Search rooms and groups" : "Search Lines, Worlds, people";
}

/* ?tab=search is the app's existing Search view (SearchView in App.tsx). It doesn't read ?q=, so after it mounts we
   type the query into its own input through React's value setter. No new route, no change to App.tsx. */
const PENDING_Q = "five_desk_search_q";
/* Setting location.href unloads this page, so the query is parked in sessionStorage and DeskChrome types it into the
   Search view's input once that view mounts on the next load. */
function goSearch(q: string) {
  try { if (q) sessionStorage.setItem(PENDING_Q, q); else sessionStorage.removeItem(PENDING_Q); } catch {}
  location.href = (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/?tab=search";
}
function fillPendingSearch(): () => void {
  let q = "";
  try { q = sessionStorage.getItem(PENDING_Q) || ""; if (q) sessionStorage.removeItem(PENDING_Q); } catch {}
  if (!q || new URLSearchParams(location.search).get("tab") !== "search") return () => {};
  const started = Date.now();
  let timer = 0;
  const tick = () => {
    const input = document.querySelector<HTMLInputElement>(".searchbox input");
    if (input) {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      set?.call(input, q);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (Date.now() - started < 10000) timer = window.setTimeout(tick, 120);
  };
  timer = window.setTimeout(tick, 60);
  return () => window.clearTimeout(timer);
}

function SearchIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 3a7 7 0 1 0 4.2 12.6l4.6 4.6 1.4-1.4-4.6-4.6A7 7 0 0 0 10 3zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z" /></svg>;
}
function MoreIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" /></svg>;
}

export function DeskChrome() {
  const desk = useDesktop();
  const [ph, setPh] = useState("Search five");
  const [more, setMore] = useState(false);
  useEffect(() => fillPendingSearch(), []);

  useEffect(() => {
    const root = document.documentElement;
    if (!desk) { root.classList.remove("five-desk", "ipn-scrolled"); document.getElementById(CSS_ID)?.remove(); return; }
    let link = document.getElementById(CSS_ID) as HTMLLinkElement | null;
    if (!link) { link = document.createElement("link"); link.id = CSS_ID; link.rel = "stylesheet"; link.href = (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/desktop-ipn.css"; }
    document.head.appendChild(link); // always last
    root.classList.add("five-desk");
    setPh(placeholderFor());
    const onScroll = () => root.classList.toggle("ipn-scrolled", window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    // Netflix rails: arrows, keyboard, focusable
    const step = (r: HTMLElement) => Math.max(200, r.clientWidth * 0.85);
    const sync = (r: HTMLElement) => {
      const host = r.parentElement; if (!host) return;
      const l = host.querySelector<HTMLElement>(":scope > .ipn-arrow.l"), rr = host.querySelector<HTMLElement>(":scope > .ipn-arrow.r");
      if (l) l.hidden = r.scrollLeft < 8;
      if (rr) rr.hidden = r.scrollLeft + r.clientWidth >= r.scrollWidth - 8;
    };
    const onRailKey = (e: KeyboardEvent) => {
      const r = e.currentTarget as HTMLElement;
      if (e.key === "ArrowRight") { e.preventDefault(); r.scrollBy({ left: step(r), behavior: "smooth" }); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); r.scrollBy({ left: -step(r), behavior: "smooth" }); }
    };
    const onRailScroll = (e: Event) => sync(e.currentTarget as HTMLElement);
    const decorate = () => {
      document.querySelectorAll<HTMLElement>(RAILS).forEach((r) => {
        if (r.dataset.ipnRail) { sync(r); return; }
        r.dataset.ipnRail = "1";
        if (!r.hasAttribute("tabindex")) { r.tabIndex = 0; r.dataset.ipnTi = "1"; }
        const host = r.parentElement, h = host?.querySelector("h2, h3");
        if (h && !r.getAttribute("aria-label")) r.setAttribute("aria-label", (h.textContent || "").trim() + " row");
        if (host && getComputedStyle(host).position === "static") host.style.position = "relative";
        [-1, 1].forEach((d) => {
          const b = document.createElement("button");
          b.type = "button"; b.className = "ipn-arrow " + (d < 0 ? "l" : "r"); b.tabIndex = -1;
          b.setAttribute("aria-label", d < 0 ? "Scroll left" : "Scroll right");
          b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="' + (d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7") + '"/></svg>';
          b.addEventListener("click", () => r.scrollBy({ left: d * step(r), behavior: "smooth" }));
          host?.appendChild(b);
        });
        r.addEventListener("keydown", onRailKey);
        r.addEventListener("scroll", onRailScroll, { passive: true });
        sync(r);
      });
    };
    let raf = 0;
    decorate();
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(decorate); });
    mo.observe(document.body, { childList: true, subtree: true });

    const onKey = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(a?.tagName || "") && !a?.isContentEditable) {
        const i = document.querySelector<HTMLInputElement>("#ipn-top input");
        if (i) { e.preventDefault(); i.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const onPop = () => setPh(placeholderFor());
    window.addEventListener("popstate", onPop);
    const iv = window.setInterval(() => setPh((p) => { const n = placeholderFor(); return n === p ? p : n; }), 800);

    return () => {
      root.classList.remove("five-desk", "ipn-scrolled");
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      window.clearInterval(iv);
      mo.disconnect(); cancelAnimationFrame(raf);
      document.querySelectorAll(".ipn-arrow").forEach((n) => n.remove());
      document.querySelectorAll<HTMLElement>("[data-ipn-rail]").forEach((r) => {
        delete r.dataset.ipnRail;
        if (r.dataset.ipnTi === "1") { r.removeAttribute("tabindex"); delete r.dataset.ipnTi; }
        r.removeEventListener("keydown", onRailKey); r.removeEventListener("scroll", onRailScroll);
      });
    };
  }, [desk]);

  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent) => { if (!(e.target as Element)?.closest?.("#ipn-more")) setMore(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMore(false); document.querySelector<HTMLButtonElement>("#ipn-more > button")?.focus(); } };
    document.addEventListener("click", close, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("click", close, true); document.removeEventListener("keydown", esc); };
  }, [more]);

  if (!desk) return null;
  const toggleTheme = () => {
    const cur = document.documentElement.getAttribute("data-esi-theme");
    const u = new URL(location.href); u.searchParams.set("theme", cur === "dark" ? "light" : "dark"); location.href = u.toString();
  };
  return (
    <>
      <div id="ipn-top" role="search">
        <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); const q = (e.currentTarget.elements.namedItem("q") as HTMLInputElement)?.value.trim() || ""; goSearch(q); }}>
          <SearchIcon />
          <input type="search" name="q" aria-label="Search five" placeholder={ph} />
          <kbd aria-hidden="true">/</kbd>
        </form>
      </div>
      <a id="ipn-brand" href={(process.env.NEXT_PUBLIC_BASE_PATH || "") + "/"} aria-label="five home"><span>five</span></a>
      <div id="ipn-more" className={more ? "open" : undefined}>
        <button type="button" aria-haspopup="menu" aria-expanded={more} onClick={() => setMore((m) => !m)}><MoreIcon /><span>More</span></button>
        <div className="ipn-menu" role="menu">
          <a role="menuitem" href="#" onClick={(e) => { e.preventDefault(); toggleTheme(); }}>Switch appearance</a>
          <a role="menuitem" href="?tab=mine">Your activity</a>
          <a role="menuitem" href="?tab=mine">Settings</a>
          <a role="menuitem" href="?tab=mine">Sign in / Switch account</a>
        </div>
      </div>
    </>
  );
}
