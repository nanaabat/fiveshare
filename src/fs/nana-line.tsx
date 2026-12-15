"use client";
/* The Line, copied from nanaabat/nana new/esi (Ii1LineCard, Ii1LineEngagementRail, Ii1PublicLinesFeed, Ii1LineWorldsFeed,
   Ii1LineSurface, Ii1ShipLineComposer, Ii1LineShareSheet, Ii1ProfileMessages "Chains", TimeMachineMark).
   Same markup and class names, wired to the Fiveshare API. Names render lowercase with no @handle. */
import { createPortal } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Ico, FloatDock } from "./nana-ui";
import { TimeMachineMark } from "./TimeMachineMark";
import { lineFallbackAv } from "./avatar";
import { cuteLineName } from "./line-names";
import { LINE_LIMITS, mediaCaptionOk, splitIntoLines } from "../../worker/line-rules.mjs";

export type NLine = {
  id: string; userId: string; world: string; eventId: string | null; body: string; imageUrl: string | null; createdAt: string; parentId: string | null; rootId: string | null;
  forkFromId: string | null; isAddon: boolean; expiresAt: string | null; name: string; username: string | null; school: string; avatarUrl: string | null; verified?: boolean; verifiedType?: "school" | "student" | null;
  likes: number; seals: number; addons: number; forks: number; liked: boolean; saved: boolean; omg: number; reposts: number; views: number; omgByMe: boolean; repostedByMe: boolean;
  curation?: { category: string; score: number; reason: string } | null;
  avatarPermalink?: string | null;
  external?: boolean;
  unclaimed?: boolean;
  permalink?: string | null;
  embedHtml?: string | null;
  quote: { id: string; body: string; name: string; username: string | null; createdAt: string } | null; forkHandle: string | null; forkName: string | null;
  lastAt?: string; lastBody?: string; lastHandle?: string;
  seeded?: boolean; featured?: number | null; tint?: string | null; tone?: string | null; card?: LineCardData | null; handle?: string | null;
};
type Eng = { loves: number; omg: number; reposts: number; views: number; saves: number; seals: number; lovedByMe: boolean; omgByMe: boolean; repostedByMe: boolean; savedByMe: boolean };
type EvLite = { id: string; title: string; when: string; img: string | null };
export type LineEnv = {
  api: <T>(path: string, init?: RequestInit & { token?: string | null }) => Promise<T>;
  token: string | null;
  me: { id: string; username: string | null; name: string; avatarUrl: string | null } | null;
  signIn: () => void;
  flash: (m: string) => void;
  site: string;
  event: (id: string) => EvLite | null;
  searchEvents: (q: string) => EvLite[];
  openEvent: (id: string) => void;
  shrink: (f: File) => Promise<string>;
  onProfile?: (handle: string) => void;
};

/* ---------------------------------------------------------------- helpers */
const MAX = 280;
/** Line length rules live in worker/line-rules.mjs (shared with the server): text-only 280 like X; with a photo or video, one sentence on one line.
 *  A longer draft drops as a chain of lines, like an X thread. */
const DRAFT_MAX = MAX * 8;
export { LINE_LIMITS };
const fmtCount = (n: number | null | undefined) => { if (!n || n <= 0) return null; if (n < 1000) return String(n); const k = n / 1000; return (k >= 10 ? Math.round(k) : Math.round(k * 10) / 10).toString().replace(/\.0$/, "") + "K"; };
export function feedTime(iso: string, now = new Date()) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";
  const diff = now.getTime() - d.getTime(); if (diff < 60000) return "now";
  const m = Math.floor(diff / 60000); if (m < 60) return m + "m"; const h = Math.floor(m / 60); if (h < 24) return h + "h"; const dd = Math.floor(h / 24); if (dd < 7) return dd + "d";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }).toLowerCase();
}
/** Line page names are the person's name only, all lowercase. Handles stay off the page. */
function lineName(name: string | null | undefined, fallback = "") {
  return (name || fallback || "").replace(/^@/, "").trim().toLowerCase();
}
function liveLeft(expiresAt: string | null, now = new Date()) {
  if (!expiresAt) return null; const ms = new Date(expiresAt).getTime() - now.getTime(); if (!(ms > 0)) return null;
  const h = Math.ceil(ms / 3600000); return h <= 1 ? "~1h left" : h > 48 ? "~" + Math.ceil(h / 24) + "d left" : "~" + h + "h left";
}
const seedWindow = (l: { createdAt: string; expiresAt: string | null }, now = new Date()) => { const t0 = Date.parse(l.createdAt), d = 24 * 3600000; const day = t0 + Math.max(1, Math.ceil((now.getTime() - t0) / d)) * d; const end = l.expiresAt ? Date.parse(l.expiresAt) : NaN; return new Date(Number.isFinite(end) ? Math.min(day, end) : day).toISOString(); };
const isActive = (l: { expiresAt: string | null }) => !l.expiresAt || new Date(l.expiresAt).getTime() > Date.now();
const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
const heat = (l: NLine) => { const age = Math.max(0.25, (Date.now() - Date.parse(l.createdAt)) / 3600000); return (l.likes * 3 + l.omg * 4 + l.reposts * 5 + l.seals * 2 + Math.min(l.views, 200) * 0.02) / Math.pow(age + 2, 1.15); };
const byHeat = (ls: NLine[]) => [...ls].sort((a, b) => heat(b) - heat(a));
const SPORTS = ["sport", "nba", "nfl", "soccer", "football", "basketball", "tennis", "golf", "game", "match", "hockey", "team", "beanpot", "playoff"];
const ENT = ["movie", "film", "music", "concert", "album", "show", "comedy", "festival", "podcast", "party", "dj", "play", "theater", "dance"];
const topic = (l: NLine, kws: string[]) => { const h = (l.body + " " + (l.username || "") + " " + l.name).toLowerCase(); return kws.some((k) => h.includes(k)); };
const viewed = new Set<string>();

function Avatar({ src, name }: { src: string | null; name: string }) {
  const photo = Boolean(src);
  return <span className={"ii1-msgs__avatar" + (photo ? "" : " is-fallback")} aria-hidden title={name}><img src={src || lineFallbackAv()} alt="" /></span>;
}
function displayBody(line: NLine) {
  if (!line.permalink) return line.body || "";
  return (line.body || "").split(line.permalink).join("").trim();
}
function IgEmbed({ html }: { html: string }) {
  useEffect(() => {
    const w = window as unknown as { instgrm?: { Embeds?: { process?: () => void } } };
    if (document.querySelector("script[data-ig-embed]")) { w.instgrm?.Embeds?.process?.(); return; }
    const s = document.createElement("script");
    s.src = "https://www.instagram.com/embed.js";
    s.async = true;
    s.dataset.igEmbed = "1";
    s.onload = () => w.instgrm?.Embeds?.process?.();
    document.body.appendChild(s);
  }, [html]);
  return <div className="ii1-line-oembed" dangerouslySetInnerHTML={{ __html: html }} />;
}
export function ProfileMenu({ username, api, flash, email = "" }: { username: string; api: LineEnv["api"]; flash: (m: string) => void; email?: string }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const [addr, setAddr] = useState(email);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/sources/" + encodeURIComponent(username) + "/takedown", { method: "POST", body: JSON.stringify({ email: addr, note }) });
      flash("Reported.");
      setReport(false);
      setNote("");
    } catch (e) { flash((e as Error).message); }
    setBusy(false);
  };
  return (
    <span className="ii1-profile-more" ref={ref}>
      <button type="button" className="ii1-profile-more__btn" aria-label="More" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)}>...</button>
      {open && <span className="ii1-profile-more__menu" role="menu"><button type="button" role="menuitem" onClick={() => { setOpen(false); setReport(true); }}>Report</button></span>}
      {report && (
        <form className="ii1-profile-more__form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <input value={addr} onChange={(e) => setAddr(e.target.value)} type="email" required placeholder="Email" aria-label="Email" />
          <textarea value={note} onChange={(e) => setNote(e.target.value)} required placeholder="Note" aria-label="Note" />
          <button type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
        </form>
      )}
    </span>
  );
}
function Body({ text, env }: { text: string; env: LineEnv }) {
  const parts = text.split(/(@[a-z0-9_]+(?:\.[a-z0-9_]+)*)/gi);
  return <>{parts.map((p, i) => /^@[a-z0-9_]+(?:\.[a-z0-9_]+)*$/i.test(p) ? <button key={i} type="button" className="ii1-line-card__mention" onClick={(e) => { e.stopPropagation(); env.onProfile?.(p.slice(1).toLowerCase()); }}>{p}</button> : <span key={i}>{p}</span>)}</>;
}

/* ------------------------------------------------------------ rail */
function Rail({ eng, sealCount, sealVerb, onLove, onOmg, onRepost, onQuote, onSave, onSeal, onSend, onLines, lineCount, origin, extra }: { eng: Eng; sealCount: number; sealVerb: string; onLove: () => void; onOmg: () => void; onRepost: () => void; onQuote: () => void; onSave: () => void; onSeal: () => void; onSend: () => void; onLines?: () => void; lineCount?: number; origin?: Origin | null; extra?: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!menu) return;
    const f = (e: MouseEvent | TouchEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setMenu(false); };
    document.addEventListener("mousedown", f); document.addEventListener("touchstart", f);
    return () => { document.removeEventListener("mousedown", f); document.removeEventListener("touchstart", f); };
  }, [menu]);
  const c = (n: number) => { const s = fmtCount(n); return s ? <span className="ii1-post__count">{s}</span> : null; };
  return (
    <div className="ii1-line-rail">
      <div className="ii1-line-rail__actions">
        <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (eng.lovedByMe ? " is-on" : "")} aria-pressed={eng.lovedByMe} aria-label="Love" title="Love" onClick={onLove}>{Ico.heart(eng.lovedByMe)}</button>{c(eng.loves)}</span>
        <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (eng.omgByMe ? " is-on" : "")} aria-pressed={eng.omgByMe} aria-label="OMG" title="OMG" onClick={onOmg}><span className="ii1-line-rail__omg" aria-hidden>OMG</span></button>{c(eng.omg)}</span>
        <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className="ii1-post__action" aria-label={sealVerb} title={sealVerb} onClick={onSeal}>{Ico.comment}</button>{c(sealCount)}</span>
        <span className="ii1-post__action-wrap ii1-line-rail__pair ii1-line-rail__repost" ref={ref}>
          <button type="button" className={"ii1-post__action" + (eng.repostedByMe || menu ? " is-on" : "")} aria-pressed={eng.repostedByMe} aria-expanded={menu} aria-haspopup="menu" aria-label="Repost" title="Repost" onClick={() => setMenu((v) => !v)}>{Ico.repost}</button>{c(eng.reposts)}
          {menu && <div className="ii1-line-rail__repost-menu" role="menu" aria-label="Repost options">
            <button type="button" role="menuitem" className="ii1-line-rail__repost-item" onClick={() => { setMenu(false); onRepost(); }}>{eng.repostedByMe ? "Undo Repost" : "Repost"}</button>
            <button type="button" role="menuitem" className="ii1-line-rail__repost-item" onClick={() => { setMenu(false); onQuote(); }}>Repost with quote</button>
          </div>}
        </span>
        <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (eng.savedByMe ? " is-on" : "")} aria-pressed={eng.savedByMe} aria-label="Save" title="Save" onClick={onSave}>{Ico.save(eng.savedByMe)}</button></span>
        {fmtCount(eng.views) && <span className="ii1-post__action-wrap ii1-line-rail__pair ii1-line-rail__views" aria-label={fmtCount(eng.views) + " views"}><span className="ii1-line-rail__stats-icon" aria-hidden>{Ico.stats}</span><span className="ii1-post__count">{fmtCount(eng.views)}</span></span>}
        <button type="button" className="ii1-post__action" aria-label="Send" title="Send" onClick={onSend}>{Ico.share}</button>
        {extra}
        {onLines && (lineCount ? <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className="ii1-post__action ii1-post__action--fork" aria-label={"Lines, " + lineCount} title="Lines" onClick={onLines}>{Ico.fork}</button>{c(lineCount)}</span> : <button type="button" className="ii1-post__action ii1-post__action--fork" aria-label="Lines" title="Lines" onClick={onLines}>{Ico.fork}</button>)}
        {origin && <OriginTag origin={origin} />}
      </div>
    </div>
  );
}

/* -------------------------------------------------------- composer */
type CompMode = { reply?: NLine; addon?: boolean; quote?: NLine; fork?: NLine };
function Compose({ env, mode = {}, variant, placeholder, seedEvent, onDone, onClose, open = true }: { env: LineEnv; mode?: CompMode; variant: "inline" | "sheet"; placeholder?: string; seedEvent?: EvLite | null; onDone: (l: NLine) => void; onClose?: () => void; open?: boolean }) {
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [expiry, setExpiry] = useState<"24h" | "keep">("24h");
  const [everyone, setEveryone] = useState(true);
  const [event, setEvent] = useState<EvLite | null>(seedEvent ?? null);
  const [evOpen, setEvOpen] = useState(false); const [q, setQ] = useState("");
  const [attOpen, setAttOpen] = useState(false);
  const [att, setAtt] = useState<{ kind: "event" | "game" | "restaurant" | "trailer"; title: string; place: string; startsAt: string; link: string; reserveUrl: string; videoUrl: string }>({ kind: "event", title: "", place: "", startsAt: "", link: "", reserveUrl: "", videoUrl: "" });
  const attOn = attOpen && att.title.trim().length >= 2;
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  // Sheet open: freeze the page where it is (no scroll jump, no layout shift), restore on close.
  useEffect(() => {
    if (variant !== "sheet") return;
    const y = window.scrollY, b = document.body, h = document.documentElement;
    const prev = { pos: b.style.position, top: b.style.top, w: b.style.width, ov: b.style.overflow, hov: h.style.overflow, sb: h.style.scrollBehavior };
    h.style.scrollBehavior = "auto"; b.style.position = "fixed"; b.style.top = -y + "px"; b.style.width = "100%"; b.style.overflow = "hidden"; h.style.overflow = "hidden";
    return () => { b.style.position = prev.pos; b.style.top = prev.top; b.style.width = prev.w; b.style.overflow = prev.ov; h.style.overflow = prev.hov; window.scrollTo(0, y); h.style.scrollBehavior = prev.sb; };
  }, [variant]);
  useEffect(() => { if (variant === "sheet" || mode.reply || mode.fork || mode.quote) taRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const isReply = Boolean(mode.reply), isFork = Boolean(mode.fork), isQuote = Boolean(mode.quote);
  const verb = mode.addon ? "Add to line" : isReply ? "Seal" : isFork ? "Fork" : isQuote ? "Quote" : "Drop a Line";
  useEffect(() => { setEvent(seedEvent ?? null); }, [seedEvent]);
  if (!open) return null;
  const hasMedia = Boolean(photo) || (attOn && att.videoUrl.trim().length > 0);
  const limit = hasMedia ? LINE_LIMITS.media : LINE_LIMITS.text;
  // A fresh Line (or your own Add to line) can run long: it drops as a chain of lines, like an X thread.
  const chainable = !isQuote && !isFork && (!isReply || Boolean(mode.addon));
  const firstOk = hasMedia ? mediaCaptionOk(body) : body.trim().length <= LINE_LIMITS.text;
  const chain = !firstOk && chainable && body.trim() ? splitIntoLines(body, hasMedia) : null;
  const over = !firstOk && !chain;
  const firstLen = chain ? chain[0].length : body.trim().length;
  const canDrop = !busy && (body.trim().length > 0 || Boolean(photo)) && !over;
  const submit = async () => {
    if (!env.token) { env.signIn(); return; }
    setBusy(true); setError("");
    try {
      const r = await env.api<{ line: NLine }>("/api/line", { method: "POST", token: env.token, body: JSON.stringify({
        body: chain ? chain[0] : body, image: photo, expiry: isReply ? undefined : expiry === "24h" ? "24h" : undefined, world: isReply ? undefined : everyone ? "all" : undefined, eventId: event?.id,
        parentId: mode.reply?.id, isAddon: mode.addon || undefined, forkFromId: mode.fork?.id, quoteOfId: mode.quote?.id,
        attach: attOn ? { kind: att.kind, title: att.title.trim(), place: att.place.trim() || undefined, startsAt: att.startsAt ? new Date(att.startsAt).toISOString() : undefined, link: att.link.trim() || undefined, reserveUrl: att.kind === "restaurant" ? att.reserveUrl.trim() || undefined : undefined, videoUrl: att.videoUrl.trim() || undefined } : undefined }) });
      // The rest of a long draft continues as the next lines in the chain, each one hanging off the line before it.
      if (chain) { let prev = r.line.id; for (const next of chain.slice(1)) { const c = await env.api<{ line: NLine }>("/api/line", { method: "POST", token: env.token, body: JSON.stringify({ body: next, parentId: prev, isAddon: true }) }); prev = c.line.id; } }
      setBody(""); setPhoto(null); setAttOpen(false); setAtt({ kind: "event", title: "", place: "", startsAt: "", link: "", reserveUrl: "", videoUrl: "" }); onDone(r.line);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const ph = placeholder || (mode.addon ? "Add to this line…" : isReply ? "Seal…" : isQuote ? "Quote with your take…" : isFork ? "Fork it with your take…" : "Drop a Line…");
  const evRes = q.trim().length > 1 ? env.searchEvents(q) : [];
  const form = (
    <div className={"ii1-line-compose" + (isReply ? " is-reply" : "") + (isFork ? " is-fork" : "") + (isQuote ? " is-quote" : "")}>
      {isReply && <p className="ii1-line-compose__context" role="status">{mode.addon ? "Add to line continues your Line underneath. Prior text stays." : "Seal adds to this chain"}</p>}
      {isFork && <p className="ii1-line-compose__context" role="status">Fork branches to your ladder{mode.fork?.name ? <> from <strong>{lineName(mode.fork.name)}</strong></> : null}</p>}
      {isQuote && <p className="ii1-line-compose__context" role="status">Quote repost with your take on top</p>}
      {(mode.fork || mode.quote) && <div className="ii1-line-compose__source"><span className="ii1-line-compose__fork-tag">{isFork ? "Fork" : "Quote"}</span><div className="ii1-line-quote"><strong>{cuteLineName((mode.fork || mode.quote)!)}</strong><p className="ii1-line-quote__body">{(mode.fork || mode.quote)!.body.slice(0, 140)}</p></div></div>}
      {photo && <ul className="ii1-line-compose__media" aria-label="Attached media"><li className="ii1-line-compose__media-item"><img src={photo} alt="" /><button type="button" className="ii1-line-compose__media-remove" aria-label="Remove attachment" onClick={() => setPhoto(null)}>×</button></li></ul>}
      <label className="ii1-line-compose__field"><span className="sr-only">Line text</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, chainable ? DRAFT_MAX : MAX))} maxLength={chainable ? DRAFT_MAX : MAX} rows={variant === "inline" ? (isReply ? 2 : 3) : 4} placeholder={ph} aria-label="Line text" ref={taRef} />
      </label>
      {attOpen && !isReply && !isQuote && (
        <div className="ii1-line-compose__attach" role="group" aria-label="Attach a plan">
          <div className="ii1-line-compose__chips">{(["event", "game", "restaurant", "trailer"] as const).map((k) => <button key={k} type="button" className={"ii1-line-compose__chip" + (att.kind === k ? " is-on" : "")} aria-pressed={att.kind === k} onClick={() => setAtt({ ...att, kind: k })}>{k === "trailer" ? "video" : k}</button>)}</div>
          <input value={att.title} onChange={(e) => setAtt({ ...att, title: e.target.value.slice(0, 80) })} placeholder={att.kind === "restaurant" ? "restaurant name" : att.kind === "game" ? "who's playing" : att.kind === "trailer" ? "what it is" : "what's happening"} aria-label="Title" />
          {att.kind !== "trailer" && <input value={att.place} onChange={(e) => setAtt({ ...att, place: e.target.value.slice(0, 80) })} placeholder="where" aria-label="Place" />}
          {(att.kind === "event" || att.kind === "game") && <input type="datetime-local" value={att.startsAt} onChange={(e) => setAtt({ ...att, startsAt: e.target.value })} aria-label="When" />}
          <input value={att.link} onChange={(e) => setAtt({ ...att, link: e.target.value })} placeholder="link (https://…)" aria-label="Link" inputMode="url" />
          {att.kind === "restaurant" && <input value={att.reserveUrl} onChange={(e) => setAtt({ ...att, reserveUrl: e.target.value })} placeholder="reservation link (resy, opentable, tock…)" aria-label="Reservation link" inputMode="url" />}
          <input value={att.videoUrl} onChange={(e) => setAtt({ ...att, videoUrl: e.target.value })} placeholder={att.kind === "trailer" ? "video link (youtube, instagram, tiktok)" : "video link (optional)"} aria-label="Video link" inputMode="url" />
          <p className="ii1-line-compose__context">{att.kind === "restaurant" ? "adds Join (pick a day) and Reserve" : att.kind === "trailer" ? "adds Watch together" : "adds a Tap In button"}</p>
        </div>
      )}
      {event && <div className="ii1-line-embed ii1-line-embed--link"><span className="ii1-line-embed__link-body"><span className="ii1-line-embed__pill">Event</span><span className="ii1-line-embed__title">{event.title}</span><span className="ii1-line-embed__cta">{event.when} · <button type="button" className="ii1-line-card__mention" onClick={() => setEvent(null)}>Remove</button></span></span></div>}
      {body.length > 0 && <p className={"ii1-line-compose__limit" + (over ? " is-over" : "")} role="status"><span className="ii1-line-compose__count">{firstLen}/{limit}</span>{hasMedia ? " · one sentence with a photo or video" : ""}{chain ? " · the rest continues as " + (chain.length - 1 === 1 ? "1 more line" : chain.length - 1 + " more lines") : over ? (hasMedia ? ", keep it to one sentence on one line" : ", keep it to " + LINE_LIMITS.text) : ""}</p>}
      <div className="ii1-line-compose__bar">
        {!isReply && !isQuote && (
          <div className="ii1-line-compose__chips" role="group" aria-label="Line options">
            <button type="button" className="ii1-line-compose__chip" onClick={() => fileRef.current?.click()}>Photo{photo ? " (1)" : ""}</button>
            <button type="button" className={"ii1-line-compose__chip" + (event ? " is-on" : "")} onClick={() => setEvOpen((v) => !v)}>Event</button>
            <button type="button" className={"ii1-line-compose__chip" + (attOpen ? " is-on" : "")} aria-pressed={attOpen} onClick={() => setAttOpen((v) => !v)}>Attach</button>
            <button type="button" className={"ii1-line-compose__chip" + (expiry === "24h" ? " is-on" : "")} aria-pressed={expiry === "24h"} onClick={() => setExpiry("24h")}>24h</button>
            <button type="button" className={"ii1-line-compose__chip" + (expiry === "keep" ? " is-on" : "")} aria-pressed={expiry === "keep"} onClick={() => setExpiry("keep")}>Keep</button>
            <button type="button" className={"ii1-line-compose__chip" + (everyone ? " is-on" : "")} aria-pressed={everyone} onClick={() => setEveryone(true)}>Everyone</button>
            <button type="button" className={"ii1-line-compose__chip" + (!everyone ? " is-on" : "")} aria-pressed={!everyone} onClick={() => setEveryone(false)}>Campus</button>
          </div>
        )}
        <div className="ii1-line-compose__actions">
          <span className="ii1-line-compose__count">{chain ? chain.length + " lines" : body.length + "/" + limit}</span>
          <button type="button" className={"ii1-line-compose__submit" + (!isReply && !isFork && !isQuote ? " ii1-line-compose__submit--drop" : "")} disabled={!canDrop} aria-label={busy ? "Dropping" : chain ? verb + " · " + chain.length + " lines" : verb} title={chain ? verb + " · " + chain.length + " lines" : verb} onClick={() => void submit()}>
            {busy ? "Dropping…" : !isReply && !isFork && !isQuote ? Ico.drop : verb}
          </button>
        </div>
      </div>
      {evOpen && <div className="ii1-line-compose__chips" style={{ flexDirection: "column", alignItems: "stretch" }}><input className="ii1-line-worlds__search-input" style={{ fontSize: 16, padding: "0.55rem 0.7rem", borderRadius: 12, border: "1px solid var(--esi-border-subtle)", background: "var(--esi-surface)", color: "var(--esi-text)" }} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an event to attach" />{evRes.map((e) => <button key={e.id} type="button" className="ii1-line-compose__chip" onClick={() => { setEvent(e); setEvOpen(false); setQ(""); }}>{e.title} · {e.when}</button>)}</div>}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setPhoto(await env.shrink(f)); } catch (x) { setError((x as Error).message); } e.target.value = ""; }} />
      {error && <p className="ii1-line-compose__error" role="alert">{error}</p>}
    </div>
  );
  if (variant === "inline") return form;
  return (
    <div className="ii1-ship-line ii1-ship-line--teardrop ii1-ship-line--bubble" role="dialog" aria-modal="true" aria-label="Drop a Line">
      <button type="button" className="ii1-ship-line__backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-ship-line__panel ii1-ship-line__panel--bubble">
        <button type="button" className="ii1-ship-line__bubble-close" onClick={onClose} aria-label="Close">×</button>
        {form}
      </div>
    </div>
  );
}

/* ------------------------------------------------------ share sheet */
function ShareSheet({ line, env, onClose }: { line: NLine; env: LineEnv; onClose: () => void }) {
  const [status, setStatus] = useState("");
  const link = env.site + "/?line=" + encodeURIComponent(line.id) + (line.username ? "&from=" + line.username : "");
  const text = (line.body.length > 200 ? line.body.slice(0, 197) + "…" : line.body) + " · " + link;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setStatus("Line link copied."); } catch { setStatus(link); } };
  const native = async () => { try { if (navigator.share) { await navigator.share({ title: "Line on Fiveshare", text: line.body.slice(0, 120), url: link }); setStatus("Share opened."); } else await copy(); } catch { /* cancelled */ } };
  return (
    <div className="ii1-line-share" role="dialog" aria-modal="true" aria-label="Share Line">
      <button type="button" className="ii1-line-share__backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-line-share__panel">
        <header className="ii1-line-share__head"><h2>Share Line</h2><button type="button" onClick={onClose}>Close</button></header>
        <p className="ii1-line-share__hint">Permalink opens on Fiveshare.</p>
        <div className="ii1-line-share__preview" aria-hidden>
          <span className="ii1-line-share__brand">LINE · FIVESHARE</span>
          <div className="ii1-line-share__author"><span className={"ii1-line-share__avatar" + (line.avatarUrl ? "" : " is-fallback")}>{line.avatarUrl ? <img src={line.avatarUrl} alt="" /> : <img src={lineFallbackAv()} alt="" />}</span><span className="ii1-line-share__identity"><strong>{cuteLineName(line)}</strong></span></div>
          <p>{line.body.slice(0, 160)}</p>
        </div>
        <ul className="ii1-line-share__actions">
          <li><a href={"https://twitter.com/intent/tweet?text=" + encodeURIComponent(text)} target="_blank" rel="noopener noreferrer">Post on X</a></li>
          <li><a href={"https://www.threads.net/intent/post?text=" + encodeURIComponent(text)} target="_blank" rel="noopener noreferrer">Post on Threads</a></li>
          <li><button type="button" onClick={() => void native()}>Share…</button></li>
          <li><button type="button" onClick={() => void copy()}>Copy Line link</button></li>
        </ul>
        {status && <p className="ii1-line-share__status" role="status">{status}</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ card */

/* ------------------------------------------------ seeded + attached cards (Tap In, Join, Reserve, Watch together) */
export type LineCardData = {
  kind: string; title?: string | null; startsAt: string | null; endsAt: string | null; place: string | null; city: string | null; sourceUrl: string | null;
  actions: string[]; reserveUrl: string | null; reserveAlt: { label: string; url: string }[]; imageCredit: { label: string | null; url: string } | null;
  video: { provider: string; id: string | null; url: string | null; title?: string | null; channel?: string | null; lengthSec?: number | null } | null;
  igPosts: { permalink: string; handle: string; name: string; relation: string }[]; tapinId: string; roomId: string;
};
const ytEmbed = (id: string, start = 0, autoplay = false) => "https://www.youtube-nocookie.com/embed/" + id + "?rel=0&playsinline=1&modestbranding=1" + (start > 0 ? "&start=" + Math.floor(start) : "") + (autoplay ? "&autoplay=1&mute=1" : "");
const whenLabel = (iso: string | null) => {
  if (!iso) return null; const d = new Date(iso); if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).toLowerCase();
};
const hostOf = (u: string | null | undefined) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

/** Big, image-first media. A video shows its poster with a play mark; YouTube plays inline, anything else opens the official post. */
function CardMedia({ line, card }: { line: NLine; card: LineCardData | null }) {
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);
  const v = card?.video || null;
  if (playing && v?.provider === "youtube" && v.id) return <div className="ii1-line-card__hero is-video"><iframe src={ytEmbed(v.id, 0, true)} title={v.title || "Video"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" /></div>;
  if (!line.imageUrl || broken) {
    if (!v) return null;
    if (!v.url) return null;
    return <a className="ii1-line-card__video-link" href={v.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>▶ {v.title || "watch the clip"}{v.channel ? " · " + v.channel : ""}</a>;
  }
  const img = <img src={line.imageUrl} alt="" loading="lazy" onError={() => setBroken(true)} />;
  if (!v) return <div className="ii1-line-card__hero">{img}</div>;
  const play = (e: React.MouseEvent) => { e.stopPropagation(); if (v.provider === "youtube" && v.id) setPlaying(true); else if (v.url) window.open(v.url, "_blank", "noopener,noreferrer"); };
  return (
    <button type="button" className="ii1-line-card__hero is-poster" onClick={play} aria-label={"Play " + (v.title || "video")}>
      {img}<span className="ii1-line-card__play" aria-hidden>▶</span>
      {v.channel && <span className="ii1-line-card__hero-tag">{v.channel.toLowerCase()}</span>}
    </button>
  );
}

/** Where a sourced post came from, as a monochrome tag that sits in the action row. The URL stays stored; nothing shows as a link in the post. */
export type Origin = { url: string; kind: "instagram" | "pinterest" | "web" };
export function originOf(line: { permalink?: string | null; card?: LineCardData | null }): Origin | null {
  const url = line.card?.igPosts?.[0]?.permalink || line.permalink || line.card?.sourceUrl || null;
  if (!url || !/^https:\/\//i.test(url)) return null;
  const host = hostOf(url);
  return { url, kind: /(^|\.)instagram\.com$/.test(host) ? "instagram" : /(^|\.)pinterest\.[a-z.]+$|(^|\.)pin\.it$/.test(host) ? "pinterest" : "web" };
}
const OriginIcon = ({ kind }: { kind: Origin["kind"] }) => kind === "instagram"
  ? <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.55" aria-hidden><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" /></svg>
  : kind === "pinterest"
  ? <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.55" aria-hidden><circle cx="12" cy="12" r="8.5" /><path d="M10.6 16.8l1.6-6.3M10.2 12.6c-.5-1.9.6-3.9 2.6-3.9 1.7 0 2.6 1.1 2.6 2.6 0 1.9-1 3.6-2.5 3.6-.8 0-1.4-.6-1.2-1.4" strokeLinecap="round" /></svg>
  : <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.55" aria-hidden><path d="M8 16L16 8M10 8h6v6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export function OriginTag({ origin }: { origin: Origin }) {
  const label = origin.kind === "instagram" ? "Original post on Instagram" : origin.kind === "pinterest" ? "Original pin on Pinterest" : "Original source";
  return <a className="ii1-post__action ii1-line-rail__origin" href={origin.url} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} onClick={(e) => e.stopPropagation()}><OriginIcon kind={origin.kind} /></a>;
}

/** A Line's continuation: the author's next lines in the chain, shown under it with the connector X and Threads use
 *  (avatar column, a line running from one avatar to the next). The first lines show; the rest open on tap. */
const CONT_SHOWN = 2;
function ContLines({ lines, env, showAll = false }: { lines: NLine[]; env: LineEnv; showAll?: boolean }) {
  const [all, setAll] = useState(showAll);
  if (lines.length === 0) return null;
  const shown = all ? lines : lines.slice(0, CONT_SHOWN);
  const hidden = lines.length - shown.length;
  return (
    <ol className="ii1-line-cont" aria-label="More lines">
      {shown.map((c, i) => (
        <li key={c.id} className={"ii1-line-cont__item" + (i === shown.length - 1 && hidden === 0 ? " is-last" : "")}>
          <span className="ii1-line-cont__gutter"><Avatar src={c.avatarUrl} name={c.name} /></span>
          <div className="ii1-line-cont__main">
            <span className="ii1-line-cont__head"><strong className="ii1-line-card__name">{cuteLineName(c)}</strong>{c.verified ? <TimeMachineMark variant="dial" title="Verified" /> : null}<time className="ii1-line-card__time" dateTime={c.createdAt}>{feedTime(c.createdAt)}</time></span>
            {displayBody(c).trim() && <p className="ii1-line-cont__body"><Body text={displayBody(c)} env={env} /></p>}
            {c.imageUrl && <ul className="ii1-line-card__media" aria-label="Attached media"><li className="ii1-line-card__media-item"><img src={c.imageUrl} alt="" loading="lazy" /></li></ul>}
          </div>
        </li>
      ))}
      {hidden > 0 && <li className="ii1-line-cont__item ii1-line-cont__item--more is-last"><span className="ii1-line-cont__gutter" aria-hidden><span className="ii1-line-cont__dots" /></span><button type="button" className="ii1-line-cont__more" onClick={(e) => { e.stopPropagation(); setAll(true); }}>{hidden === 1 ? "Show 1 more line" : "Show " + hidden + " more lines"}</button></li>}
    </ol>
  );
}

/** Removal for seeded posts: anyone shown or credited can ask, through the existing takedown queue. */
/** Quiet overflow menu on a seeded card. Its one item, Request removal, files a takedown (claim/takedown backend unchanged). */
function CardMore({ line, env }: { line: NLine; env: LineEnv }) {
  const [open, setOpen] = useState(false); const [form, setForm] = useState(false);
  const [email, setEmail] = useState(""); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open && !form) return;
    const f = (e: MouseEvent | TouchEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) { setOpen(false); setForm(false); } };
    document.addEventListener("mousedown", f); document.addEventListener("touchstart", f);
    return () => { document.removeEventListener("mousedown", f); document.removeEventListener("touchstart", f); };
  }, [open, form]);
  const send = async () => { setBusy(true); try { await env.api("/api/line/" + line.id + "/takedown", { method: "POST", body: JSON.stringify({ email, note }) }); env.flash("Removal request sent"); setForm(false); setNote(""); } catch (x) { env.flash((x as Error).message); } setBusy(false); };
  return (
    <span className="ii1-profile-more ii1-line-card__more" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="ii1-profile-more__btn" aria-label="More" title="More" aria-expanded={open} aria-haspopup="menu" onClick={() => { setOpen((v) => !v); setForm(false); }}>…</button>
      {open && <span className="ii1-profile-more__menu" role="menu"><button type="button" role="menuitem" onClick={() => { setOpen(false); setForm(true); }}>Request removal</button></span>}
      {form && <form className="ii1-profile-more__form ii1-line-card__more-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="Email" aria-label="Email" />
        <textarea value={note} onChange={(e) => setNote(e.target.value)} required placeholder="Who you are and why it should come down" aria-label="Note" />
        <button type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
      </form>}
    </span>
  );
}

type Social = { goingCount: number; isGoing: boolean };
const nextDays = (n = 7) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.now() + i * 864e5); return { key: d.toLocaleDateString("en-CA", { timeZone: "America/New_York" }), label: i === 0 ? "tonight" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", timeZone: "America/New_York" }).toLowerCase() }; });

/** Icons that sit in the engagement row, same size and weight as heart/comment/repost: Tap In (events, games), Join a day + Reserve (restaurants), Watch together (videos). */
const CIco = {
  tapin: (on = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /><path d="m9.4 10.1 1.8 1.8 3.5-3.6" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  join: (on = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" stroke="currentColor" strokeWidth="1.55" fill={on ? "currentColor" : "none"} /><path d="M8 3.5v4M16 3.5v4M4 10h16" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" /><path d="M12 12.6v4.6M9.7 14.9h4.6" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" /></svg>,
  reserve: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7.5 3.5v6.2a2 2 0 0 1-2 2M7.5 9.7a2 2 0 0 0 2 2M7.5 11.7v8.8M5.5 3.5v6M9.5 3.5v6M16.5 20.5V3.6c-2 .9-3 3.5-3 6.4v3.4h3" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  watch: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3" y="5" width="18" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.55" /><path d="M10.4 8.6v4.8l4-2.4-4-2.4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="M8.5 20h7" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
};
function CardActions({ line, card, env, onWatch }: { line: NLine; card: LineCardData; env: LineEnv; onWatch: () => void }) {
  const has = (a: string) => card.actions.includes(a);
  const [tap, setTap] = useState<Social | null>(null);
  const [days, setDays] = useState<Record<string, number>>({});
  const [mine, setMine] = useState<string | null>(null);
  const [pop, setPop] = useState<"join" | "reserve" | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  const opts = useMemo(() => nextDays(7), []);
  const dayId = (k: string) => card.tapinId + ":" + k;
  useEffect(() => {
    if (has("tapin")) env.api<Social>("/api/events/" + encodeURIComponent(card.tapinId) + "/social", { token: env.token }).then((s) => setTap({ goingCount: s.goingCount, isGoing: s.isGoing })).catch(() => {});
    if (has("join")) env.api<{ items: Record<string, { going: number }> }>("/api/events/activity?ids=" + encodeURIComponent(opts.map((o) => dayId(o.key)).join(",")), { token: env.token }).then((r) => { const m: Record<string, number> = {}; for (const o of opts) m[o.key] = r.items[dayId(o.key)]?.going ?? 0; setDays(m); }).catch(() => {});
  }, [card.tapinId, env.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pop) return;
    const f = (e: MouseEvent | TouchEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setPop(null); };
    document.addEventListener("mousedown", f); document.addEventListener("touchstart", f);
    return () => { document.removeEventListener("mousedown", f); document.removeEventListener("touchstart", f); };
  }, [pop]);
  const tapIn = async () => {
    if (!env.token) { env.signIn(); return; }
    try { const s = await env.api<Social>("/api/events/" + encodeURIComponent(card.tapinId) + "/rsvp", { method: "POST", token: env.token, body: JSON.stringify({ title: line.body.slice(0, 120) }) }); setTap({ goingCount: s.goingCount, isGoing: s.isGoing }); env.flash(s.isGoing ? "You're in" : "Removed"); } catch (x) { env.flash((x as Error).message); }
  };
  const join = async (k: string) => {
    if (!env.token) { env.signIn(); return; }
    try {
      if (mine && mine !== k) { await env.api("/api/events/" + encodeURIComponent(dayId(mine)) + "/rsvp", { method: "POST", token: env.token, body: JSON.stringify({ going: false }) }); setDays((d) => ({ ...d, [mine]: Math.max(0, (d[mine] || 1) - 1) })); }
      const s = await env.api<Social>("/api/events/" + encodeURIComponent(dayId(k)) + "/rsvp", { method: "POST", token: env.token, body: JSON.stringify({ going: mine !== k, title: line.body.slice(0, 120) }) });
      setDays((d) => ({ ...d, [k]: s.goingCount })); setMine(s.isGoing ? k : null); setPop(null); env.flash(s.isGoing ? "Joined " + (opts.find((o) => o.key === k)?.label || k) : "Left the outing");
    } catch (x) { env.flash((x as Error).message); }
  };
  const joined = Object.values(days).reduce((a, b) => a + b, 0);
  const c = (n: number | undefined) => { const s = fmtCount(n); return s ? <span className="ii1-post__count">{s}</span> : null; };
  const reserveAll = card.reserveUrl ? [{ label: "reserve", url: card.reserveUrl }, ...card.reserveAlt.map((r) => ({ label: "reserve " + r.label, url: r.url }))] : [];
  return (
    <span className="ii1-line-rail__plan" ref={ref} onClick={(e) => e.stopPropagation()}>
      {has("tapin") && <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (tap?.isGoing ? " is-on" : "")} aria-pressed={Boolean(tap?.isGoing)} aria-label={tap?.isGoing ? "Tapped in" : "Tap In"} title="Tap In" onClick={() => void tapIn()}>{CIco.tapin(Boolean(tap?.isGoing))}</button>{c(tap?.goingCount)}</span>}
      {has("join") && <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (mine || pop === "join" ? " is-on" : "")} aria-expanded={pop === "join"} aria-haspopup="dialog" aria-label={mine ? "Joined " + (opts.find((o) => o.key === mine)?.label || "") : "Join, pick a day"} title="Join" onClick={() => (env.token ? setPop((v) => (v === "join" ? null : "join")) : env.signIn())}>{CIco.join(Boolean(mine))}</button>{c(joined)}</span>}
      {has("reserve") && reserveAll.length === 1 && <a className="ii1-post__action" href={reserveAll[0].url} target="_blank" rel="noopener noreferrer" aria-label="Reserve" title="Reserve">{CIco.reserve}</a>}
      {has("reserve") && reserveAll.length > 1 && <button type="button" className={"ii1-post__action" + (pop === "reserve" ? " is-on" : "")} aria-expanded={pop === "reserve"} aria-haspopup="menu" aria-label="Reserve" title="Reserve" onClick={() => setPop((v) => (v === "reserve" ? null : "reserve"))}>{CIco.reserve}</button>}
      {has("watch") && card.video && <button type="button" className="ii1-post__action" aria-label="Watch together" title="Watch together" onClick={onWatch}>{CIco.watch}</button>}
      {pop === "join" && <div className="ii1-line-plan-pop" role="dialog" aria-label="Pick a day">
        <p className="ii1-line-plan-pop__title">join a day</p>
        <div className="ii1-line-plan-pop__days">{opts.map((o) => <button key={o.key} type="button" className={"ii1-line-compose__chip" + (mine === o.key ? " is-on" : "")} aria-pressed={mine === o.key} onClick={() => void join(o.key)}>{o.label}{days[o.key] ? " · " + days[o.key] : ""}</button>)}</div>
      </div>}
      {pop === "reserve" && <div className="ii1-line-plan-pop" role="menu" aria-label="Reserve">{reserveAll.map((r) => <a key={r.url} role="menuitem" className="ii1-line-rail__repost-item" href={r.url} target="_blank" rel="noopener noreferrer" onClick={() => setPop(null)}>{r.label} ↗</a>)}</div>}
    </span>
  );
}

/**
 * Watch together: everyone who opens the room is on the same clock. Showings start on a fixed
 * cycle (video length + 30s, aligned to the minute grid), so each viewer's player starts at the same
 * second without a server timer. The room chat is a live Room (room:watch:<post>); the Chain is the Line's own chain of lines.
 */
export function showingClock(lengthSec: number, nowMs = Date.now()) {
  const period = Math.max(60, Math.ceil((lengthSec + 30) / 15) * 15);
  const t = Math.floor(nowMs / 1000) % period;
  return t < lengthSec ? { playing: true, offset: t, nextIn: period - t } : { playing: false, offset: 0, nextIn: period - t };
}
type RoomMsg = { id: string; name: string; username: string | null; body: string; createdAt: string };
function WatchRoom({ line, card, env, onClose, onChain }: { line: NLine; card: LineCardData; env: LineEnv; onClose: () => void; onChain: () => void }) {
  const v = card.video!; const len = v.lengthSec || 120;
  const [clock, setClock] = useState(() => showingClock(len));
  const [mount, setMount] = useState(() => Date.now());
  const [msgs, setMsgs] = useState<RoomMsg[]>([]); const [here, setHere] = useState(0); const [text, setText] = useState("");
  const wasPlaying = useRef(clock.playing);
  useEffect(() => { const t = window.setInterval(() => { const c = showingClock(len); if (c.playing && !wasPlaying.current) setMount(Date.now()); wasPlaying.current = c.playing; setClock(c); }, 1000); return () => window.clearInterval(t); }, [len]);
  const load = useCallback(async () => { try { const s = await env.api<{ messages: RoomMsg[] }>("/api/events/" + encodeURIComponent(card.roomId) + "/social", { token: env.token }); setMsgs(s.messages.slice(-40)); setHere(new Set(s.messages.slice(-40).map((m) => m.username || m.name)).size); } catch { /* optional */ } }, [env, card.roomId]);
  useEffect(() => { void load(); const t = window.setInterval(() => void load(), 6000); return () => window.clearInterval(t); }, [load]);
  const send = async () => { if (!env.token) { env.signIn(); return; } const body = text.trim(); if (!body) return; setText(""); try { await env.api("/api/events/" + encodeURIComponent(card.roomId) + "/messages", { method: "POST", token: env.token, body: JSON.stringify({ body }) }); void load(); } catch (x) { env.flash((x as Error).message); } };
  const startAt = clock.playing ? showingClock(len, mount).offset : 0;
  return (
    <div className="ii1-line-detail ii1-watch" role="dialog" aria-modal="true" aria-label="Watch together"><div className="ii1-line-detail__panel">
      <header className="ii1-line-detail__bar"><button type="button" className="ii1-line-detail__back" onClick={onClose}>Back</button><span className="ii1-line-detail__title">watch together</span></header>
      <div className="ii1-line-detail__scroll">
        <div className="ii1-watch__screen">
          {v.provider === "youtube" && v.id && clock.playing
            ? <iframe key={mount} src={ytEmbed(v.id, startAt, true)} title={v.title || "Video"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            : v.provider === "youtube" ? <div className="ii1-watch__wait">{line.imageUrl && <img src={line.imageUrl} alt="" />}<span>next showing in {clock.nextIn}s</span></div>
            : <a className="ii1-watch__wait" href={v.url || undefined} target="_blank" rel="noopener noreferrer"><span>open the official video ↗</span></a>}
        </div>
        <p className="ii1-watch__meta">{v.title ? v.title.toLowerCase() : ""}{v.channel ? " · " + v.channel.toLowerCase() : ""} · {clock.playing ? "playing in sync, starts muted" : "everyone starts together"}{here ? " · " + here + " in the room" : ""}</p>
        <div className="ii1-watch__chat" aria-live="polite">
          {msgs.length === 0 && <p className="ii1-line-card__chain-hint">no one has said anything yet.</p>}
          {msgs.map((m) => <p key={m.id} className="ii1-watch__msg"><strong>{lineName(m.name, m.username || "")}</strong> {m.body}</p>)}
        </div>
        <form className="ii1-watch__form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input value={text} onChange={(e) => setText(e.target.value.slice(0, 500))} placeholder="say something while it plays…" aria-label="Room message" />
          <button type="submit">Send</button>
        </form>
        <button type="button" className="ii1-watch__chain" onClick={onChain}>open the chain ›</button>
      </div>
    </div></div>
  );
}

export function LineCard({ line, env, detailEnabled = false, inChain = false, rootAuthorId = null, onChanged, onDeleted }: { line: NLine; env: LineEnv; detailEnabled?: boolean; inChain?: boolean; rootAuthorId?: string | null; onChanged?: () => void; onDeleted?: (id: string) => void }) {
  const [eng, setEng] = useState<Eng>({ loves: line.likes, omg: line.omg, reposts: line.reposts, views: line.views, saves: 0, seals: line.seals, lovedByMe: line.liked, omgByMe: line.omgByMe, repostedByMe: line.repostedByMe, savedByMe: line.saved });
  useEffect(() => { setEng((e) => ({ ...e, loves: line.likes, omg: line.omg, reposts: line.reposts, views: Math.max(line.views, e.views), seals: line.seals, lovedByMe: line.liked, omgByMe: line.omgByMe, repostedByMe: line.repostedByMe, savedByMe: line.saved })); }, [line.likes, line.omg, line.reposts, line.views, line.seals, line.liked, line.omgByMe, line.repostedByMe, line.saved]);
  const [chainOpen, setChainOpen] = useState(false), [replyOpen, setReplyOpen] = useState(false), [quoteOpen, setQuoteOpen] = useState(false), [forkOpen, setForkOpen] = useState(false);
  const [replies, setReplies] = useState<NLine[]>([]); const [loading, setLoading] = useState(false); const [shareOpen, setShareOpen] = useState(false); const [detailOpen, setDetailOpen] = useState(false);
  const [omgPop, setOmgPop] = useState(false), [lovePop, setLovePop] = useState(false), [now, setNow] = useState(() => new Date());
  const [gone, setGone] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const card = (line.card || null) as LineCardData | null;
  const hasThread = (line.addons || 0) > 0;
  const lineCount = line.addons || 0;
  const [cont, setCont] = useState<NLine[]>([]);
  const art = useRef<HTMLElement>(null);
  const isOwn = Boolean(env.me && env.me.id === line.userId);
  const addonMode = isOwn && (!inChain || (rootAuthorId && rootAuthorId === line.userId));
  // Seeded posts show the same 24h Line clock as everyone's posts, rolling each day until the post's own end date (event dates can be weeks out).
  const live = inChain && line.seeded ? null : liveLeft(line.seeded ? seedWindow(line, now) : line.expiresAt, now);
  useEffect(() => { if (!line.expiresAt) return; const t = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(t); }, [line.expiresAt]);
  const sendView = useCallback(() => {
    if (line.external || viewed.has(line.id)) return; viewed.add(line.id);
    env.api<{ engagement: Eng }>("/api/line/" + line.id + "/view", { method: "POST", token: env.token }).then((r) => setEng((e) => ({ ...e, views: r.engagement.views }))).catch(() => viewed.delete(line.id));
  }, [line.id, env]);
  useEffect(() => {
    const el = art.current; if (!el || inChain || typeof IntersectionObserver === "undefined") return;
    let t = 0; const io = new IntersectionObserver((es) => { for (const e of es) { if (e.isIntersecting) { window.clearTimeout(t); t = window.setTimeout(sendView, 700); } else window.clearTimeout(t); } }, { threshold: 0.6 });
    io.observe(el); return () => { io.disconnect(); window.clearTimeout(t); };
  }, [sendView, inChain]);
  const isCont = useCallback((x: NLine) => x.isAddon && x.userId === line.userId, [line.userId]);
  const loadChain = useCallback(async () => {
    setLoading(true);
    try {
      const r = await env.api<{ lines: NLine[] }>("/api/line?view=chain&root=" + line.id, { token: env.token });
      const rest = r.lines.filter((x) => x.id !== line.id);
      setCont(rest.filter(isCont).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)));
      setReplies(rest.filter((x) => !isCont(x)));
    } catch { setReplies([]); }
    setLoading(false);
  }, [env, line.id, isCont]);
  // The author's next lines never show in the feed. They load when the lines icon opens the lines view.
  const toggle = async (kind: "like" | "omg" | "repost" | "save") => {
    if (line.external) return;
    if (!env.token) { env.signIn(); return; }
    const key = { like: "lovedByMe", omg: "omgByMe", repost: "repostedByMe", save: "savedByMe" }[kind] as keyof Eng;
    const cnt = { like: "loves", omg: "omg", repost: "reposts", save: "saves" }[kind] as keyof Eng;
    const on = !eng[key];
    setEng((e) => ({ ...e, [key]: on, [cnt]: Math.max(0, (e[cnt] as number) + (on ? 1 : -1)) }));
    if (on && kind === "omg") { setOmgPop(true); window.setTimeout(() => setOmgPop(false), 700); }
    if (on && kind === "like") { setLovePop(true); window.setTimeout(() => setLovePop(false), 700); }
    try { const r = await env.api<{ engagement: Eng }>("/api/line/" + line.id + "/" + kind, { method: "POST", token: env.token }); setEng(r.engagement); }
    catch (x) { setEng((e) => ({ ...e, [key]: !on, [cnt]: Math.max(0, (e[cnt] as number) + (on ? -1 : 1)) })); env.flash((x as Error).message); }
  };
  const openSeal = () => { if (!env.token) { env.signIn(); return; } setReplyOpen((v) => !v); setQuoteOpen(false); setForkOpen(false); setChainOpen(true); if (replies.length === 0 && (eng.seals > 0 || hasThread)) void loadChain(); };
  const openLines = () => { if (detailOpen) { document.querySelector(".ii1-line-detail .ii1-line-cont")?.scrollIntoView({ block: "start", behavior: "smooth" }); return; } setDetailOpen(true); setChainOpen(true); sendView(); void loadChain(); };
  const del = async () => { if (!env.token || !confirm("Delete this Line?")) return; try { await env.api("/api/line/" + line.id + "/delete", { method: "POST", token: env.token }); setGone(true); onDeleted?.(line.id); onChanged?.(); } catch (x) { env.flash((x as Error).message); } };
  if (gone) return null;
  const ev = line.eventId ? env.event(line.eventId) : null;
  const inner = (
    <>
      {omgPop && <span className="ii1-line-card__omg-pop" aria-hidden>OMG</span>}
      {lovePop && <span className="ii1-line-card__love-pop" aria-hidden>{Ico.heart(true)}</span>}
      <header className="ii1-line-card__head">
        <button type="button" className="ii1-line-card__profile" disabled={!line.username} onClick={(e) => { e.stopPropagation(); if (line.username) env.onProfile?.(line.username); }} aria-label={line.name + ", view Line profile"}>
          <Avatar src={line.avatarUrl} name={line.name} />
          <span className="ii1-line-card__identity">
            <span className="ii1-line-card__name-row"><strong className="ii1-line-card__name">{!card && !line.imageUrl ? line.name : cuteLineName(line)}</strong>{line.verified ? <TimeMachineMark variant="dial" title="Verified" /> : null}</span>
            <span className="ii1-line-card__meta-row">{line.username && !line.seeded ? <span className="ii1-line-card__handle">@{line.username}</span> : null}<time className="ii1-line-card__time" dateTime={line.createdAt}>{feedTime(line.createdAt, now)}</time></span>
          </span>
        </button>
        <span className="ii1-line-card__badges">
          {line.forkFromId && <span className="ii1-line-card__fork-badge">Fork</span>}
          {inChain && line.isAddon && <span className="ii1-line-card__addon-badge">Add on</span>}
          {live && <span className="ii1-line-card__live" title="24h Line">Live · {live}</span>}
          {line.seeded && !line.featured && !inChain && <CardMore line={line} env={env} />}
        </span>
      </header>
      {line.quote && <div className="ii1-line-quote"><button type="button" className="ii1-line-quote__profile" onClick={(e) => { e.stopPropagation(); if (line.quote?.username) env.onProfile?.(line.quote.username); }}><strong>{cuteLineName({ name: line.quote.name, username: line.quote.username })}</strong><time dateTime={line.quote.createdAt}>{feedTime(line.quote.createdAt)}</time></button><p className="ii1-line-quote__body">{line.quote.body}</p></div>}
      {displayBody(line).trim() && <p className={"ii1-line-card__body" + (card ? " is-caption" : "") + (line.imageUrl || card?.video ? " is-one-line" : "")} title={line.imageUrl || card?.video ? displayBody(line) : undefined}><Body text={displayBody(line)} env={env} /></p>}
      {!line.seeded && line.embedHtml && /instagram\.com/i.test(line.embedHtml) ? <IgEmbed html={line.embedHtml} /> : null}
      {!line.seeded && line.permalink && /^https:\/\/(www\.)?instagram\.com\//i.test(line.permalink) ? <a className="ii1-line-card__credit" href={line.permalink} target="_blank" rel="noopener noreferrer">View on Instagram</a> : null}
      {card && !inChain && <CardMedia line={line} card={card} />}
      {!(card && !inChain) && line.imageUrl && <ul className="ii1-line-card__media" aria-label="Attached media"><li className="ii1-line-card__media-item"><img src={line.imageUrl} alt="" loading="lazy" onError={(e) => { const li = e.currentTarget.closest("ul"); if (li) (li as HTMLElement).style.display = "none"; }} /></li></ul>}
      {ev && <button type="button" className="ii1-line-embed ii1-line-embed--link" onClick={(e) => { e.stopPropagation(); env.openEvent(ev.id); }} style={{ textAlign: "left", width: "100%" }}><span className="ii1-line-embed__link-body"><span className="ii1-line-embed__pill">Event</span><span className="ii1-line-embed__title">{ev.title}</span><span className="ii1-line-embed__cta">{ev.when} · Tap In ›</span></span></button>}
      {isActive(line) && !inChain && (
        <Rail eng={eng} sealCount={eng.seals} sealVerb={addonMode ? "Add to line" : "Seal"}
          onLove={() => void toggle("like")} onOmg={() => void toggle("omg")} onRepost={() => void toggle("repost")} onSave={() => void toggle("save")}
          onQuote={() => { if (!env.token) { env.signIn(); return; } setQuoteOpen((v) => !v); setReplyOpen(false); setForkOpen(false); }}
          onSeal={openSeal} onSend={() => setShareOpen(true)} extra={card && !inChain ? <CardActions line={line} card={card} env={env} onWatch={() => setWatchOpen(true)} /> : null} origin={line.seeded || line.external || line.permalink ? originOf(line) : null} onLines={openLines} lineCount={lineCount} />
      )}
      {isOwn && !inChain && !detailOpen && <footer className="ii1-line-card__archive"><button type="button" className="ii1-line-card__action ii1-line-card__action--muted" onClick={() => void del()}>Delete</button></footer>}
      {!inChain && detailOpen && <ContLines lines={cont} env={env} showAll />}
      {quoteOpen && <div className="ii1-line-card__reply-compose"><Compose env={env} variant="inline" mode={{ quote: line }} onDone={() => { setQuoteOpen(false); onChanged?.(); env.flash("Quoted"); }} /></div>}
      {replyOpen && <div className="ii1-line-card__reply-compose ii1-line-card__reply-compose--seal"><Compose env={env} variant="inline" mode={{ reply: line, addon: addonMode || undefined }} onDone={() => { setReplyOpen(false); setChainOpen(true); setEng((e) => ({ ...e, seals: e.seals + 1 })); void loadChain(); onChanged?.(); }} /></div>}
      {forkOpen && <div className="ii1-line-card__reply-compose ii1-line-card__reply-compose--fork"><Compose env={env} variant="inline" mode={{ fork: line }} onDone={() => { setForkOpen(false); onChanged?.(); env.flash("Forked to your Ladder"); }} /></div>}
      {!inChain && detailOpen && (
        <div className="ii1-line-card__chain ii1-line-seal-timeline" aria-label="Chain">
          {eng.seals > 0 && !detailOpen && <button type="button" className="ii1-line-card__chain-toggle" onClick={() => { const n = !chainOpen; setChainOpen(n); if (n && replies.length === 0) void loadChain(); }}>{chainOpen ? "Hide" : "Show"} {eng.seals === 1 ? "1 seal" : eng.seals + " seals"}</button>}
          {detailOpen && <p className="ii1-line-card__chain-title">Chain{eng.seals > 0 ? " · " + (eng.seals === 1 ? "1 seal" : eng.seals + " seals") : ""}</p>}
          {chainOpen && <>
            {loading && <p className="ii1-line-card__chain-hint">Loading chain…</p>}
            {!loading && replies.length === 0 && <p className="ii1-line-card__chain-hint">{isOwn ? "No seals yet." : "No seals yet. Seal to start the conversation."}</p>}
            <ul className="ii1-line-card__chain-list">{replies.map((r) => <li key={r.id} className={"ii1-line-seal-timeline__node" + (r.isAddon ? " is-addon" : "")}><span className="ii1-line-seal-timeline__dot" aria-hidden /><span className="ii1-line-seal-timeline__time">{feedTime(r.createdAt)}</span><LineCard line={r} env={env} inChain rootAuthorId={line.userId} onChanged={() => void loadChain()} /></li>)}</ul>
          </>}
        </div>
      )}
      {shareOpen && <ShareSheet line={line} env={env} onClose={() => setShareOpen(false)} />}
      {watchOpen && card?.video && <WatchRoom line={line} card={card} env={env} onClose={() => setWatchOpen(false)} onChain={() => { setWatchOpen(false); setChainOpen(true); if (replies.length === 0) void loadChain(); }} />}
    </>
  );
  return (
    <>
      <article ref={art} className={"ii1-line-card" + (card && !inChain ? " is-seed" : "") + (!card && !line.imageUrl ? " is-text" : "") + (line.seeded && inChain ? " is-seed-thread" : "") + (isActive(line) ? "" : " is-inactive") + (inChain ? " is-in-chain" : "") + (detailOpen ? " is-detail-open" : "")} id={!inChain ? "ii1-line-" + line.id : undefined} style={line.tint ? ({ "--tint": line.tint, "--tone": line.tone || line.tint } as import("react").CSSProperties) : undefined}
        >
        {detailOpen ? <p className="ii1-line-card__detail-placeholder" aria-hidden>Open in detail…</p> : inner}
      </article>
      {detailOpen && createPortal(
        <div className="ii1-line-detail" role="dialog" aria-modal="true" aria-label="Lines"><div className="ii1-line-detail__panel">
          <header className="ii1-line-detail__bar"><button type="button" className="ii1-line-detail__back" onClick={() => setDetailOpen(false)}>Back</button><span className="ii1-line-detail__title">Lines</span><button type="button" className="ii1-line-detail__fork" onClick={() => { if (!env.token) { env.signIn(); return; } setForkOpen((v) => !v); setReplyOpen(false); setQuoteOpen(false); }}>Fork</button></header>
          <div className="ii1-line-detail__scroll"><article className={"ii1-line-card is-detail" + (isActive(line) ? "" : " is-inactive")}>{inner}</article></div>
        </div></div>,
        art.current?.closest(".ii1-line-surface") || document.body)}
    </>
  );
}

/* ------------------------------------------------------------ feeds */
type Tip = "all" | "following";
type PTab = "posts" | "replies" | "reposts";
export function LineFeed({ env, scope, handle, active = true, focusId, refreshKey = 0 }: { env: LineEnv; scope: "feed" | "mine"; handle?: string | null; active?: boolean; focusId?: string | null; refreshKey?: number }) {
  const [lines, setLines] = useState<NLine[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip>(() => { try { return localStorage.getItem("fs_ladder_tip") === "following" ? "following" : "all"; } catch { return "all"; } });
  const [pending, setPending] = useState<NLine[]>([]);
  const [tab, setTab] = useState<PTab>("posts");
  const [reposts, setReposts] = useState<NLine[]>([]);
  const [prof, setProf] = useState<{ name: string; username: string; avatarUrl: string | null; followers: number; following: number; iFollow: boolean; isYou: boolean } | null>(null);
  const [share, setShare] = useState("");
  const [tick, setTick] = useState(0);
  const newest = useRef<string>("");
  const anchorRef = useRef<{ id: string; top: number } | null>(null);
  useLayoutEffect(() => { const a = anchorRef.current; if (!a) return; anchorRef.current = null; if (window.scrollY < 40) return; const el = document.getElementById(a.id); if (!el) return; const d = el.getBoundingClientRect().top - a.top; if (Math.abs(d) > 1) window.scrollBy(0, d); }, [lines]);
  const peer = scope === "mine" && handle ? handle : null;
  const meHandle = env.me?.username || null;
  const profileMode = scope === "mine";
  const target = peer || meHandle;
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      if (scope === "mine") {
        if (!target) { setLines([]); setProf(null); setLoading(false); return; }
        const r = await env.api<{ user: { name: string; username: string; avatarUrl: string | null; followers: number; following: number; iFollow: boolean; isYou: boolean }; lines: NLine[] }>("/api/users/" + encodeURIComponent(target), { token: env.token });
        setProf(r.user); setLines(r.lines);
        const rp = await env.api<{ lines: NLine[] }>("/api/line?view=reposts&handle=" + encodeURIComponent(target), { token: env.token }).catch(() => ({ lines: [] as NLine[] }));
        setReposts(rp.lines);
      } else {
        const r = await env.api<{ lines: NLine[] }>("/api/line?scope=all&limit=60" + (tip === "following" ? "&tip=following" : ""), { token: env.token });
        { const f = document.querySelector<HTMLElement>(".ii1-line-feed__item"); anchorRef.current = f ? { id: f.id, top: f.getBoundingClientRect().top } : null; }
        setLines(r.lines); newest.current = r.lines[0]?.createdAt || new Date().toISOString(); setPending([]);
      }
    } catch (x) { setError((x as Error).message); setLines([]); }
    setLoading(false);
  }, [env, scope, target, tip]);
  useEffect(() => { void load(); }, [load, refreshKey, env.token, tick]);
  useEffect(() => {
    if (!active || scope !== "feed") return;
    const t = window.setInterval(async () => {
      if (document.hidden || !newest.current) return;
      try { const r = await env.api<{ lines: NLine[] }>("/api/line?scope=all&limit=24&since=" + encodeURIComponent(newest.current) + (tip === "following" ? "&tip=following" : ""), { token: env.token }); setPending(r.lines.filter((l) => !lines.some((x) => x.id === l.id))); } catch { /* optional */ }
    }, 25000);
    return () => window.clearInterval(t);
  }, [active, scope, env, tip, lines]);
  useEffect(() => { if (!focusId) return; const t = window.setTimeout(() => document.getElementById("ii1-line-" + focusId)?.scrollIntoView({ block: "center", behavior: "smooth" }), 400); return () => window.clearTimeout(t); }, [focusId, lines.length]);
  const setTipP = (t: Tip) => { if (t === "following" && !env.token) { env.signIn(); return; } setTip(t); try { localStorage.setItem("fs_ladder_tip", t); } catch {} };
  const shown = useMemo(() => {
    if (!profileMode) return lines;
    if (tab === "replies") return lines.filter((l) => l.parentId);
    if (tab === "reposts") return reposts;
    return lines.filter((l) => !l.parentId);
  }, [lines, reposts, tab, profileMode]);
  const follow = async () => { if (!env.token) { env.signIn(); return; } if (!prof) return; try { const r = await env.api<{ following: boolean; followers: number }>("/api/users/" + prof.username + "/follow", { method: "POST", token: env.token }); setProf({ ...prof, iFollow: r.following, followers: r.followers }); env.flash(r.following ? "Following " + (lineName(prof.name) || "them") : "Unfollowed"); } catch (x) { env.flash((x as Error).message); } };
  const shareProfile = async () => { if (!prof) return; const url = env.site + "/?u=" + prof.username; try { if (navigator.share) await navigator.share({ title: prof.name + " on Fiveshare", url }); else { await navigator.clipboard.writeText(url); setShare("Profile link copied"); window.setTimeout(() => setShare(""), 2200); } } catch {} };
  const emptyHint = profileMode ? (tab === "replies" ? "No replies yet." : tab === "reposts" ? "No reposts yet." : "No posts yet. Drop a Line.") : tip === "following" ? "Nothing from people you follow yet. Follow people in Pine to fill this." : "No Lines yet. Drop the first one.";
  const isYou = Boolean(prof?.isYou);
  return (
    <div className={"ii1-line-feed" + (profileMode ? " ii1-line-feed--ladder-yours" : " ii1-line-feed--public")} aria-label={profileMode ? "Line profile" : "Line feed"}>
      {profileMode && (
        <header className="ii1-line-yours">
          {!target ? <p className="ii1-line-feed__hint">Sign in to see Yours.</p> : (
            <div className="ii1-line-yours__drop-zone">
              <div className="ii1-line-yours__identity"><div className="ii1-line-yours__profile-link" aria-label="Line profile">
                <span className={"ii1-line-yours__avatar" + (prof?.avatarUrl ? "" : " is-fallback")} aria-hidden><img src={prof?.avatarUrl || lineFallbackAv()} alt="" /></span>
                <div className="ii1-line-yours__who"><p className="ii1-line-yours__name-row"><span className="ii1-line-yours__name">{cuteLineName({ name: prof?.name || target, username: prof?.username || target })}</span></p></div>
              </div></div>
              <ul className="ii1-line-yours__stats" aria-label="Followers and following">
                <li><span className="ii1-line-yours__stat-link"><strong>{prof?.followers ?? 0}</strong><span>Followers</span></span></li>
                <li><span className="ii1-line-yours__stat-link"><strong>{prof?.following ?? 0}</strong><span>Following</span></span></li>
              </ul>
              <div className="ii1-line-yours__actions">
                <button type="button" className="ii1-line-yours__icon-btn" aria-label="Share Line profile" title="Share Line profile" onClick={() => void shareProfile()}>{Ico.share}</button>
                {prof && !isYou && <button type="button" className="ii1-line-yours__icon-btn ii1-line-yours__icon-btn--primary" style={{ width: "auto", padding: "0 0.9rem", fontWeight: 700, fontSize: "0.82rem" }} onClick={() => void follow()}>{prof.iFollow ? "Following" : "Follow"}</button>}
                {prof && <ProfileMenu username={prof.username} api={env.api} flash={env.flash} />}
              </div>
              {share && <p className="ii1-line-yours__share-msg" role="status">{share}</p>}
            </div>
          )}
          <nav className="ii1-line-yours__tabs" aria-label="Line profile tabs">
            {(["posts", "replies", "reposts"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={"ii1-line-yours__tab" + (tab === t ? " is-on" : "")} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
          </nav>
        </header>
      )}
      {scope === "feed" && (
        <div className="ii1-line-feed__tip-bar" role="group" aria-label="New Lines tip">
          <button type="button" className={"ii1-line-feed__tip-scope" + (tip === "all" ? " is-on" : "")} aria-pressed={tip === "all"} onClick={() => setTipP("all")}>All</button>
          <button type="button" className={"ii1-line-feed__tip-scope" + (tip === "following" ? " is-on" : "")} aria-pressed={tip === "following"} onClick={() => setTipP("following")}>Following</button>
          {pending.length > 0 && <button type="button" className="ii1-line-feed__new-pill" onClick={() => { setLines((l) => [...pending, ...l]); newest.current = pending[0].createdAt; setPending([]); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{pending.length <= 1 ? "New Lines" : pending.length + " new Lines"}{tip === "following" ? " · Following" : ""}</button>}
        </div>
      )}
      {loading && lines.length === 0 && <p className="ii1-line-feed__hint">Loading…</p>}
      {error && <p className="ii1-line-feed__error" role="alert">{error}</p>}
      {!loading && !error && shown.length === 0 && (target || !profileMode) && <p className="ii1-line-feed__hint">{emptyHint}</p>}
      <ul className="ii1-line-feed__list">
        {shown.map((l) => <li key={l.id} id={"ii1-line-" + l.id} className={"ii1-line-feed__item" + (focusId === l.id ? " is-focused" : "")}><LineCard line={l} env={env} detailEnabled onChanged={() => setTick((t) => t + 1)} onDeleted={(id) => setLines((x) => x.filter((y) => y.id !== id))} /></li>)}
      </ul>
    </div>
  );
}

export function WorldsFeed({ env, refreshKey = 0 }: { env: LineEnv; refreshKey?: number }) {
  const [lines, setLines] = useState<NLine[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(""); const [dq, setDq] = useState(""); const [found, setFound] = useState<NLine[]>([]); const [searching, setSearching] = useState(false);
  const [mode, setMode] = useState<"explore" | "trending" | "pills" | "sports" | "entertainment">("explore");
  const [openPill, setOpenPill] = useState<string | null>(null);
  const load = useCallback(async () => { setLoading(true); setError(null); try { const r = await env.api<{ lines: NLine[] }>("/api/line?scope=all&limit=100", { token: env.token }); setLines(r.lines); } catch (x) { setError((x as Error).message); } setLoading(false); }, [env]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => { const t = window.setTimeout(() => setDq(query.trim()), 280); return () => window.clearTimeout(t); }, [query]);
  useEffect(() => {
    if (!dq) { setFound([]); setSearching(false); return; }
    let on = true; setSearching(true);
    env.api<{ lines: NLine[] }>("/api/line?scope=all&limit=24&q=" + encodeURIComponent(dq), { token: env.token }).then((r) => { if (on) { setFound(r.lines); setSearching(false); } }).catch(() => { if (on) { setFound([]); setSearching(false); } });
    return () => { on = false; };
  }, [dq, env]);
  const trending = useMemo(() => byHeat(lines).slice(0, 24), [lines]);
  const sports = useMemo(() => byHeat(lines.filter((l) => topic(l, SPORTS))).slice(0, 24), [lines]);
  const ent = useMemo(() => byHeat(lines.filter((l) => topic(l, ENT))).slice(0, 24), [lines]);
  const pills = useMemo(() => byHeat(lines).slice(0, 48), [lines]);
  const maxHeat = useMemo(() => Math.max(1e-6, ...pills.map(heat)), [pills]);
  const weight = (l: NLine) => { const r = heat(l) / maxHeat; return r >= 0.72 ? 4 : r >= 0.42 ? 3 : r >= 0.18 ? 2 : 1; };
  const snippet = (b: string, w: number) => { const t = b.trim() || "Line"; const cap = w >= 4 ? 72 : w >= 3 ? 56 : w >= 2 ? 42 : 28; return t.length <= cap ? t : t.slice(0, cap).trimEnd() + "…"; };
  const modeLines = mode === "trending" ? trending : mode === "sports" ? sports : mode === "entertainment" ? ent : lines.slice(0, 32);
  const open = openPill ? pills.find((l) => l.id === openPill) : null;
  const searchingNow = dq.length > 0; const quiet = !loading && !error && !searchingNow && lines.length === 0;
  const MODES = [["explore", "Explore"], ["trending", "Trending"], ["pills", "Pills"], ["sports", "Sports"], ["entertainment", "Entertainment"]] as const;
  const item = (l: NLine, rank?: number) => <li key={l.id} className="ii1-line-feed__item">{rank ? <p className="ii1-line-worlds__rank" aria-hidden>#{rank}</p> : null}<LineCard line={l} env={env} detailEnabled onChanged={() => void load()} /></li>;
  return (
    <div className="ii1-line-worlds" aria-label="Worlds">
      <header className="ii1-line-worlds__head">
        <p className="ii1-line-worlds__tag">Search Lines · Explore · Trending · Pills</p>
        <label className="ii1-line-worlds__search"><span className="sr-only">Search Lines</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Lines" autoComplete="off" enterKeyHint="search" />
          {query && <button type="button" className="ii1-line-worlds__search-clear" aria-label="Clear search" onClick={() => setQuery("")}>Clear</button>}
        </label>
        <div className="ii1-line-worlds__modes" role="tablist" aria-label="Worlds mode">
          {MODES.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={mode === id} className={"ii1-line-worlds__mode" + (mode === id ? " is-on" : "")} onClick={() => setMode(id)}>{label}</button>)}
        </div>
      </header>
      {loading && lines.length === 0 && <p className="ii1-line-feed__hint">Loading…</p>}
      {error && <p className="ii1-line-feed__error" role="alert">{error}</p>}
      {quiet && <p className="ii1-line-feed__hint">Worlds is quiet. Drop a Line and Explore, Trending, and Pills start filling.</p>}
      {!searchingNow && !loading && !error && (mode === "sports" || mode === "entertainment") && modeLines.length === 0 && !quiet && <p className="ii1-line-feed__hint">No {mode === "sports" ? "Sports" : "Entertainment"} Lines yet. Try Explore or search.</p>}
      {searchingNow && <>{searching && <p className="ii1-line-feed__hint">Searching…</p>}{!searching && found.length === 0 && <p className="ii1-line-feed__hint">No Lines match “{dq}”.</p>}{found.length > 0 && <ul className="ii1-line-feed__list">{found.map((l) => item(l))}</ul>}</>}
      {!searchingNow && mode !== "pills" && modeLines.length > 0 && <ul className="ii1-line-feed__list">{modeLines.map((l, i) => item(l, mode === "trending" ? i + 1 : undefined))}</ul>}
      {!searchingNow && mode === "pills" && !quiet && (
        <section className={"ii1-line-worlds__pills is-ready" + (open ? " has-focus" : "")} aria-label="Pills">
          <p className="ii1-line-worlds__pills-lede">Pills of text. Heat lifts the loud ones.</p>
          <ul className="ii1-line-worlds__pill-cloud">{pills.map((l, i) => { const w = weight(l); const on = openPill === l.id; return <li key={l.id} className={"ii1-line-worlds__pill-item is-w" + w + (on ? " is-open" : "")} style={{ ["--pill-i" as string]: i }}><button type="button" className={"ii1-line-worlds__pill is-w" + w + (on ? " is-on" : "")} aria-expanded={on} onClick={() => setOpenPill(on ? null : l.id)} title={l.body}><span className="ii1-line-worlds__pill-text">{snippet(l.body, w)}</span></button></li>; })}</ul>
          {open && <div className="ii1-line-worlds__pill-sheet" key={open.id}><div className="ii1-line-worlds__pill-sheet-rail" aria-hidden /><LineCard line={open} env={env} detailEnabled onChanged={() => void load()} /></div>}
        </section>
      )}
    </div>
  );
}

/* Chains: every Line thread you started or sealed, newest activity first. Same inbox/thread layout as nana's Chains room. */
export function ChainsRoom({ env, refreshKey = 0, openId = null }: { env: LineEnv; refreshKey?: number; openId?: string | null }) {
  const [threads, setThreads] = useState<NLine[]>([]); const [loading, setLoading] = useState(true); const [err, setErr] = useState("");
  const [q, setQ] = useState(""); const [folder, setFolder] = useState<"all" | "mine" | "joined">("all");
  const [active, setActive] = useState<NLine | null>(null); const [msgs, setMsgs] = useState<NLine[]>([]); const [draft, setDraft] = useState(""); const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => { if (!env.token) { setLoading(false); return; } setLoading(true); try { const r = await env.api<{ lines: NLine[] }>("/api/line?view=chains&limit=60", { token: env.token }); setThreads(r.lines); setErr(""); } catch (x) { setErr((x as Error).message); } setLoading(false); }, [env]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  const open = useCallback(async (t: NLine) => { setActive(t); try { const r = await env.api<{ lines: NLine[] }>("/api/line?view=chain&root=" + t.id, { token: env.token }); setMsgs(r.lines); } catch { setMsgs([t]); } }, [env]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [msgs.length, active?.id]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!openId || loading || opened.current === openId) return; opened.current = openId;
    const hit = threads.find((t) => t.id === openId);
    if (hit) { void open(hit); return; }
    env.api<{ lines: NLine[] }>("/api/line?view=chain&root=" + openId, { token: env.token }).then((r) => { if (r.lines[0]) { setActive(r.lines[0]); setMsgs(r.lines); } }).catch(() => {});
  }, [openId, loading, threads, open, env]);
  const mine = (t: NLine) => t.userId === env.me?.id;
  const list = threads.filter((t) => (folder === "all" || (folder === "mine" ? mine(t) : !mine(t))) && (!q.trim() || (t.body + " " + (t.lastBody || "") + " " + (t.username || "")).toLowerCase().includes(q.trim().toLowerCase())));
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); if (!active || !draft.trim() || !env.token) return; setBusy(true);
    try { const r = await env.api<{ line: NLine }>("/api/line", { method: "POST", token: env.token, body: JSON.stringify({ body: draft, parentId: active.id }) }); setMsgs((m) => [...m, r.line]); setDraft(""); void load(); } catch (x) { env.flash((x as Error).message); }
    setBusy(false);
  };
  if (!env.token) return <section className="ii1-msgs ii1-msgs--sheet is-embedded"><div className="ii1-msgs__layout"><aside className="ii1-msgs__inbox"><header className="ii1-msgs__topbar"><div className="ii1-msgs__topbar-main"><h1 className="ii1-msgs__topbar-title">Chains</h1></div></header><div className="ii1-msgs__empty"><p className="ii1-msgs__hint">Sign in to see the chains you started or sealed.</p><button type="button" className="ii1-profile__btn ii1-profile__btn--primary" onClick={env.signIn}>Sign in</button></div></aside></div></section>;
  return (
    <section className="ii1-msgs ii1-msgs--sheet is-embedded" aria-label="Chains">
      <div className={"ii1-msgs__layout" + (active ? " is-chat-open" : "")}>
        <aside className="ii1-msgs__inbox" aria-label="Chains">
          <header className="ii1-msgs__topbar"><div className="ii1-msgs__topbar-main"><h1 className="ii1-msgs__topbar-title">Chains</h1><p className="ii1-msgs__topbar-sub">Lines you started or sealed</p></div><div className="ii1-msgs__topbar-actions"><button type="button" className="ii1-msgs__refresh" onClick={() => void load()}>Refresh</button></div></header>
          <label className="ii1-msgs__search"><span className="sr-only">Search chains</span><span className="ii1-msgs__search-icon" aria-hidden>{Ico.search}</span><input type="search" className="ii1-msgs__search-input" placeholder="Search chains" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search chains" /></label>
          <div className="ii1-msgs__folders" role="tablist" aria-label="Chain folders">{([["all", "All"], ["mine", "Started"], ["joined", "Sealed"]] as const).map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={folder === id} className={"ii1-msgs__folder" + (folder === id ? " is-active" : "")} onClick={() => setFolder(id)}>{l}</button>)}</div>
          {loading && threads.length === 0 && <p className="ii1-msgs__hint">Loading…</p>}
          {err && <p className="ii1-msgs__hint" role="alert">{err}</p>}
          {!loading && threads.length === 0 && <div className="ii1-msgs__empty"><p className="ii1-msgs__hint">No chains yet. Seal a Line, or get a seal on yours, and the line lands here.</p></div>}
          <ul className="ii1-msgs__thread-list ii1-msgs__thread-list--chain">
            {list.map((t) => (
              <li key={t.id} className="ii1-msgs__thread-item"><button type="button" className={"ii1-msgs__thread" + (active?.id === t.id ? " is-active" : "")} onClick={() => void open(t)}>
                <span className="ii1-msgs__thread-rail" aria-hidden><span className="ii1-msgs__thread-rail-line" /><span className="ii1-msgs__thread-rail-node" /></span>
                <Avatar src={t.avatarUrl} name={t.name} />
                <span className="ii1-msgs__thread-body">
                  <span className="ii1-msgs__thread-top"><span className="ii1-msgs__thread-name">{mine(t) ? "you" : cuteLineName(t)}{mine(t) ? <span className="ii1-msgs__kind">Started</span> : null}</span><time className="ii1-msgs__thread-time" dateTime={t.lastAt || t.createdAt}>{feedTime(t.lastAt || t.createdAt)}</time></span>
                  <span className="ii1-msgs__thread-bottom"><span className="ii1-msgs__preview">{(t.lastBody || t.body).slice(0, 80)}</span></span>
                </span>
              </button></li>
            ))}
          </ul>
        </aside>
        <section className="ii1-msgs__pane" aria-label="Chain lines">
          {!active ? <div className="ii1-msgs__pane-empty" role="status"><p className="ii1-msgs__hint ii1-msgs__hint--pane">Open a chain to read it and seal it.</p></div> : (
            <>
              <header className="ii1-msgs__chat-head">
                <button type="button" className="ii1-msgs__back" aria-label="Back to Chains" onClick={() => setActive(null)}>{Ico.back}</button>
                <div className="ii1-msgs__chat-peer-btn"><Avatar src={active.avatarUrl} name={active.name} /><div className="ii1-msgs__chat-peer"><strong>{cuteLineName(active)}</strong><span>{msgs.length - 1} seals</span></div></div>
                <button type="button" className="ii1-msgs__chat-close" aria-label="Close chain" onClick={() => setActive(null)}>×</button>
              </header>
              <div className="ii1-msgs__log-wrap"><div className="ii1-msgs__log" role="log" ref={logRef}>
                {msgs.map((m, i) => { const me = m.userId === env.me?.id; return (
                  <div key={m.id} className={"ii1-msgs__bubble-wrap ii1-msgs__bubble-wrap--chain-" + (msgs.length === 1 ? "solo" : i === 0 ? "root" : i === msgs.length - 1 ? "tip" : "mid") + (me ? " is-mine" : "")}>
                    {!me && <span className="ii1-msgs__sender">{cuteLineName(m)}</span>}
                    <div className={"ii1-msgs__bubble" + (me ? " is-mine" : "")}>{m.imageUrl && <img className="ii1-msgs__bubble-image" src={m.imageUrl} alt="" />}{m.body}<time style={{ display: "block", fontSize: "0.66rem", opacity: 0.6, marginTop: 2 }}>{feedTime(m.createdAt)}</time></div>
                  </div>); })}
              </div></div>
              <form className="ii1-msgs__compose" onSubmit={send}><div className="ii1-msgs__compose-row">
                <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, MAX))} placeholder="Continue the chain…" maxLength={MAX} aria-label="Continue the chain" />
                <button type="submit" className="ii1-msgs__compose-drop" disabled={busy || !draft.trim()} aria-label="Drop" title="Drop">{Ico.drop}<span className="ii1-msgs__compose-drop-label">{busy ? "…" : "Drop"}</span></button>
              </div></form>
            </>
          )}
        </section>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- surface */
export type LineRoom = "lines" | "yours" | "worlds" | "inbox";
export function LineSurface({ env, room, setRoom, peer, setPeer, focusId, refreshKey, bump, openChainId = null }: { env: LineEnv; room: LineRoom; setRoom: (r: LineRoom) => void; peer: string | null; setPeer: (h: string | null) => void; focusId?: string | null; refreshKey: number; bump: () => void; openChainId?: string | null }) {
  const [drop, setDrop] = useState(false);
  const title = room === "inbox" ? "Chains" : room === "yours" ? (peer ? "@" + peer : "Yours") : room === "worlds" ? "Worlds" : "Ladder";
  const avatar = env.me?.avatarUrl;
  const items = [
    { id: "lines", label: "Ladder", icon: Ico.ladder },
    { id: "yours", label: "Yours", icon: avatar ? <img src={avatar} alt="" className="ii1-line-dock__avatar" /> : <img src={lineFallbackAv()} alt="" className="ii1-line-dock__avatar is-fallback" /> },
    { id: "worlds", label: "Worlds", icon: Ico.worlds },
    { id: "inbox", label: "Chains", icon: Ico.chains },
  ];
  const pick = (id: string) => { setPeer(null); setRoom(id as LineRoom); window.scrollTo(0, 0); };
  return (
    <section className={"ii1-line-surface ii1-line-surface--lane" + (room === "inbox" ? " is-chains-room" : "")} aria-label="Line">
      {room !== "inbox" && (
        <header className="ii1-line-surface__head">
          {peer && room === "yours" && <button type="button" className="ii1-line-surface__back" onClick={() => { setPeer(null); setRoom("lines"); }} aria-label="Back">Back</button>}
          <h1 className="ii1-line-surface__title">{title}</h1>
        </header>
      )}
      <div className={"ii1-line-surface__body" + (room === "inbox" ? " is-chains-room" : "")} role={room === "inbox" ? undefined : "region"} aria-label={room === "inbox" ? undefined : "Line feed"}>
        {room === "lines" && <div className="ii1-line-surface__panel"><LineFeed env={env} scope="feed" focusId={focusId} refreshKey={refreshKey} /></div>}
        {room === "yours" && <div className="ii1-line-surface__panel ii1-line-surface__panel--yours"><LineFeed env={env} scope="mine" handle={peer} refreshKey={refreshKey} /></div>}
        {room === "worlds" && <div className="ii1-line-surface__panel ii1-line-surface__panel--worlds"><WorldsFeed env={env} refreshKey={refreshKey} /></div>}
        {room === "inbox" && <div className="ii1-line-surface__panel ii1-line-surface__panel--inbox"><ChainsRoom env={env} refreshKey={refreshKey} openId={openChainId} /></div>}
      </div>
      <FloatDock items={items} active={room} onSelect={pick} pill="Drop a Line" onPill={() => { if (!env.token) env.signIn(); else setDrop(true); }} ariaLabel="Line navigation" />
      {drop && <Compose env={env} variant="sheet" onClose={() => setDrop(false)} onDone={() => { setDrop(false); setPeer(null); if (room !== "lines") setRoom("lines"); bump(); env.flash("Dropped on the Line"); }} />}
    </section>
  );
}
export { Compose as LineComposer };
