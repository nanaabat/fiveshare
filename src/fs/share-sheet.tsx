"use client";
/**
 * One share sheet for Lines, profiles and Tap In events (Spotify-style: swipeable preview card, a Line / Photo / Story switch, background
 * circles, then a row of round share targets; Pinterest-style: the card sits on a soft grey rounded panel with page dots).
 * The cards are canvas PNGs (share-card.ts), so what you swipe through is exactly what Stories, Save image and the share sheet send.
 */
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BG_LABEL, BRAND_ORANGE, VARIANT_LABEL, bgsFor, cardFont, drawCard, kickerOf, loadImage, mainImage, setCardFont, variantsFor,
  type Bg, type Imgs, type ShareTarget, type Variant,
} from "./share-card";
import { drawWrappedSlide } from "./wrapped-draw";
import { slideImageUrls } from "./wrapped-model";

export type { ShareTarget } from "./share-card";
const EVT = "five:share";
/** Fired when the sheet closes (Wrapped listens so its story timer can resume). */
export const SHARE_CLOSED = "five:share-closed";
/** Open the share sheet from anywhere (the host lives in App). */
export function openShare(target: ShareTarget) { window.dispatchEvent(new CustomEvent(EVT, { detail: target })); }

export function ShareHost({ flash, onChannel }: { flash: (m: string) => void; onChannel?: (kind: ShareTarget["kind"], channel: string) => void }) {
  const [target, setTarget] = useState<ShareTarget | null>(null);
  useEffect(() => { const on = (e: Event) => setTarget((e as CustomEvent<ShareTarget>).detail); window.addEventListener(EVT, on); return () => window.removeEventListener(EVT, on); }, []);
  if (!target) return null;
  return <ShareSheet key={target.url + (target.kind === "wrapped" ? "#" + target.slide.id : "")} target={target} onClose={() => { setTarget(null); window.dispatchEvent(new Event(SHARE_CLOSED)); }} flash={flash} onChannel={onChannel} />;
}

/** The small share glyph used in every page header (same drawing as the app's share icon). */
export function ShareIconButton({ onClick, label = "Share this page", overlay = false }: { onClick: () => void; label?: string; overlay?: boolean }) {
  return (
    <button type="button" className={overlay ? "sheet-x pg-share pg-share--ov" : "icon-btn pg-share"} aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" /><path d="M5 12v7.5h14V12" /></svg>
    </button>
  );
}

const mobile = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const message = (t: ShareTarget) => (t.kind === "wrapped" ? "My " + t.year + " on five: " : t.kind === "line" ? (t.chain ? "Join the chain on five: " : "Seal this line on five: ") : t.kind === "profile" ? "Follow " + t.name + " on five: " : t.kind === "page" ? t.title + " on five: " : t.kind === "place" ? t.title + " on five: " : "Tap in to " + t.title + " on five: ") + t.url;
const titleOf = (t: ShareTarget) => (t.kind === "wrapped" ? "Share your Wrapped" : t.kind === "line" ? "Share line" : t.kind === "profile" ? "Share profile" : t.kind === "place" ? "Share spot" : t.kind === "page" ? "Share " + t.title : "Share tap in");

const I = {
  link: <svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>,
  story: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" strokeDasharray="3.2 2.4" /><path d="M12 8v8M8 12h8" /></svg>,
  msg: <svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z" /></svg>,
  wa: <svg viewBox="0 0 24 24"><path d="M4 20l1.3-4.2A8 8 0 1 1 8.4 19z" /><path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z" /></svg>,
  x: <svg viewBox="0 0 24 24"><path d="M5 4l14 16M19 4L5 20" /></svg>,
  save: <svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14" /></svg>,
  more: <svg viewBox="0 0 24 24"><circle cx="5.5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="18.5" cy="12" r="1.3" /></svg>,
  threads: <svg viewBox="0 0 24 24"><path d="M17 8.5C16 5.5 11 4.5 8.5 7.5S6.5 16 10 18c3 1.5 7 0 7-4 0-3-3-4-5-3.5s-2 3 0 3.5 3.5-1 3.5-4" /></svg>,
  mail: <svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="2" /><path d="M4.5 7.5L12 13l7.5-5.5" /></svg>,
};

export function ShareSheet({ target, onClose, flash, onChannel }: { target: ShareTarget; onClose: () => void; flash: (m: string) => void; onChannel?: (kind: ShareTarget["kind"], channel: string) => void }) {
  const variants = useMemo(() => variantsFor(target), [target]);
  const bgs = useMemo(() => bgsFor(target), [target]);
  const [sel, setSel] = useState(() => (target.kind === "line" ? Math.max(0, variants.indexOf("photo")) : 0)); // a photo Line opens on its photo card
  const [bg, setBg] = useState<Bg>("white");
  const [imgs, setImgs] = useState<Imgs | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");
  const [more, setMore] = useState(false);
  const blobs = useRef(new Map<string, Blob>());
  const scroller = useRef<HTMLDivElement>(null);
  const keyOf = (v: Variant, b: Bg) => v + "|" + b;

  // images (avatar + main photo) and the app's own font, once
  useEffect(() => {
    let dead = false;
    (async () => {
      try { const fam = getComputedStyle(document.body).fontFamily; if (fam) setCardFont(fam); await Promise.all([document.fonts.load("700 40px " + cardFont()), document.fonts.load("800 40px " + cardFont()), document.fonts.load("500 40px " + cardFont())]); } catch {}
      const av = target.kind === "line" || target.kind === "profile" ? target.avatarUrl : null;
      if (target.kind === "wrapped") { const extra = await Promise.all(slideImageUrls(target.slide).map((u) => loadImage(u))); if (!dead) setImgs({ avatar: null, photo: null, extra }); return; }
      const [avatar, photo, tiles] = await Promise.all([loadImage(av), target.kind === "profile" ? Promise.resolve(null) : loadImage(mainImage(target)), target.kind === "page" ? Promise.all(target.items.slice(0, 4).map((i) => loadImage(i.imageUrl))) : Promise.resolve(undefined)]);
      if (!dead) setImgs({ avatar, photo: target.kind === "profile" ? avatar : photo, tiles });
    })();
    return () => { dead = true; };
  }, [target]);

  const render = useCallback(async (v: Variant, b: Bg): Promise<Blob> => {
    const k = keyOf(v, b); const have = blobs.current.get(k); if (have) return have;
    const c = target.kind === "wrapped" ? drawWrappedSlide(target.slide, target.url, imgs?.extra ?? []) : drawCard(target, v, b, imgs ?? { avatar: null, photo: null });
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((x) => (x ? res(x) : rej(new Error("render"))), "image/png"));
    blobs.current.set(k, blob); return blob;
  }, [target, imgs]);

  useEffect(() => {
    if (!imgs) return; let dead = false;
    (async () => { for (const v of variants) { const k = keyOf(v, bg); if (urls[k]) continue; const blob = await render(v, bg); if (dead) return; setUrls((u) => (u[k] ? u : { ...u, [k]: URL.createObjectURL(blob) })); } })();
    return () => { dead = true; };
  }, [imgs, bg, variants, render]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { Object.values(urlsRef.current).forEach((u) => URL.revokeObjectURL(u)); }, []);
  const urlsRef = useRef(urls); urlsRef.current = urls;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); document.documentElement.classList.add("shs-lock"); return () => { window.removeEventListener("keydown", k); document.documentElement.classList.remove("shs-lock"); }; }, [onClose]);

  useEffect(() => { const el = scroller.current; if (el && sel > 0) el.scrollTo({ left: sel * el.clientWidth }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = (i: number) => { setSel(i); const el = scroller.current; if (el) el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" }); };
  const onScroll = () => { const el = scroller.current; if (!el) return; const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== sel && i >= 0 && i < variants.length) setSel(i); };
  const current = variants[sel] ?? variants[0];
  const note = (m: string) => { setStatus(m); window.setTimeout(() => setStatus((s) => (s === m ? "" : s)), 2600); };
  const ch = (c: string) => onChannel?.(target.kind, c);

  const download = (blob: Blob, name: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const fileName = (v: Variant) => (target.kind === "wrapped" ? "five-wrapped-" + target.year + "-" + target.slide.id : "five-" + target.kind + "-" + v) + ".png";
  const copy = async () => { ch("copy"); try { await navigator.clipboard.writeText(target.url); note("Link copied"); flash("Link copied"); } catch { note(target.url); } };
  const stories = async () => {
    ch("stories");
    const blob = await render("story", bg); const file = new File([blob], fileName("story"), { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare && nav.canShare({ files: [file] }) && mobile()) { try { await navigator.share({ files: [file] }); return; } catch (x) { if ((x as Error).name === "AbortError") return; } }
    download(blob, fileName("story")); note("Saved the story image. Add it to your Instagram story.");
  };
  const sms = () => { ch("messages"); if (mobile()) { const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent); window.location.href = "sms:" + (ios ? "&" : "?") + "body=" + encodeURIComponent(message(target)); } else { void copy(); note("Link copied. Paste it into a message."); } };
  const whatsapp = () => { ch("whatsapp"); window.open("https://wa.me/?text=" + encodeURIComponent(message(target)), "_blank", "noopener,noreferrer"); };
  const xShare = () => { ch("x"); window.open("https://x.com/intent/post?text=" + encodeURIComponent(kickerOf(target)) + "&url=" + encodeURIComponent(target.url), "_blank", "noopener,noreferrer"); };
  const save = async () => { ch("save"); const blob = await render(current, bg); download(blob, fileName(current)); note("Image saved"); };
  const moreShare = async () => {
    ch("more");
    if (navigator.share) { try { await navigator.share({ title: "five", text: kickerOf(target), url: target.url }); return; } catch (x) { if ((x as Error).name === "AbortError") return; } }
    setMore((m) => !m);
  };
  const targets: { id: string; label: string; icon: React.ReactNode; run: () => void }[] = [
    { id: "copy", label: "Copy link", icon: I.link, run: () => void copy() },
    { id: "stories", label: "Stories", icon: I.story, run: () => void stories() },
    { id: "messages", label: "Messages", icon: I.msg, run: sms },
    { id: "whatsapp", label: "WhatsApp", icon: I.wa, run: whatsapp },
    { id: "x", label: "X", icon: I.x, run: xShare },
    { id: "save", label: "Save image", icon: I.save, run: () => void save() },
    { id: "more", label: "More", icon: I.more, run: () => void moreShare() },
  ];
  const photoThumb = mainImage(target);
  function labelOf(v: Variant) { return v === "event" && target.kind === "place" ? "Spot" : VARIANT_LABEL[v]; }

  return (
    <div className="shs-back" onClick={onClose}>
      <div className="shs" role="dialog" aria-modal="true" aria-label={titleOf(target)} onClick={(e) => e.stopPropagation()}>
        <div className="shs-grab" aria-hidden />
        <header className="shs-head"><h2>{titleOf(target)}</h2><button type="button" className="shs-x" onClick={onClose} aria-label="Close">Done</button></header>
        {variants.length > 1 && (
          <div className="shs-seg" role="tablist" aria-label="Card style">
            {variants.map((v, i) => <button key={v} type="button" role="tab" aria-selected={i === sel} className={i === sel ? "on" : ""} onClick={() => goTo(i)}>{labelOf(v)}</button>)}
          </div>
        )}
        <div className="shs-panel">
          <div className="shs-scroll" ref={scroller} onScroll={onScroll}>
            {variants.map((v) => (
              <div className="shs-slide" key={v}>
                {urls[keyOf(v, bg)] ? <img src={urls[keyOf(v, bg)]} alt={labelOf(v) + " card preview"} draggable={false} className={v === "story" ? "is-story" : ""} /> : <div className={"shs-ph" + (v === "story" ? " is-story" : "")} aria-label="Rendering card" />}
              </div>
            ))}
          </div>
        </div>
        {variants.length > 1 && <div className="shs-dots" aria-hidden>{variants.map((v, i) => <i key={v} className={i === sel ? "on" : ""} />)}</div>}
        {bgs.length > 0 && <div className="shs-bgs" role="radiogroup" aria-label="Card background">
          {bgs.map((b) => (
            <button key={b} type="button" role="radio" aria-checked={b === bg} aria-label={BG_LABEL[b] + " background"} className={"shs-bg shs-bg--" + b + (b === bg ? " on" : "")} style={b === "photo" && photoThumb ? { backgroundImage: "url(" + photoThumb + ")" } : b === "orange" ? { background: BRAND_ORANGE } : undefined} onClick={() => setBg(b)} />
          ))}
        </div>}
        <div className="shs-targets" aria-label="Share to">
          {targets.map((t) => <button key={t.id} type="button" className="shs-t" onClick={t.run}><span className="shs-ic">{t.icon}</span><span className="shs-lb">{t.label}</span></button>)}
        </div>
        {more && (
          <div className="shs-targets shs-more" aria-label="More ways to share">
            <a className="shs-t" href={"https://www.threads.net/intent/post?text=" + encodeURIComponent(message(target))} target="_blank" rel="noopener noreferrer" onClick={() => ch("threads")}><span className="shs-ic">{I.threads}</span><span className="shs-lb">Threads</span></a>
            <a className="shs-t" href={"mailto:?subject=" + encodeURIComponent("five") + "&body=" + encodeURIComponent(message(target))} onClick={() => ch("email")}><span className="shs-ic">{I.mail}</span><span className="shs-lb">Email</span></a>
          </div>
        )}
        <p className="shs-status" role="status">{status}</p>
      </div>
    </div>
  );
}
