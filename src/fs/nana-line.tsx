"use client";
/* The Line, copied from nanaabat/nana new/esi (Ii1LineCard, Ii1LineEngagementRail, Ii1PublicLinesFeed, Ii1LineWorldsFeed,
   Ii1LineSurface, Ii1ShipLineComposer, Ii1LineShareSheet, Ii1ProfileMessages "Chains", TimeMachineMark).
   Same markup and class names, wired to the Fiveshare API. Names render lowercase with no @handle. */
import { createPortal } from "react-dom";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Ico, FloatDock } from "./nana-ui";
import { TimeMachineMark } from "./TimeMachineMark";
import { FiveBar } from "./five-bar";
import { lineFallbackAv } from "./avatar";
import { realFaces } from "./social-proof";
import { nextTap, doubleTapTurnsOn, isInteractiveTarget } from "./line-doubletap";
import { cuteLineName } from "./line-names";
import { shareLineUrl, shareProfileUrl } from "./share-urls";
import { openShare, ShareIconButton, type ShareTarget } from "./share-sheet";
import { sharePage, setPageItems } from "./page-share";
import { LADDER_PAGE, PREFETCH_MARGIN, PULL_TRIGGER, ladderUrl, mergePage, newSeed, pullDistance, type LadderPage } from "./line-pages";
import { LINE_LIMITS, mediaCaptionOk, splitIntoLines } from "../../worker/line-rules.mjs";
import { ChainByline, ChainPage, ChainStrip, LeaveChainConfirm, RequestsSheet, StartChainSheet } from "./line-groupchain-ui";
import { type GroupChain } from "./line-groupchain";
import { ChainsProto, chainProtoOn } from "./chains-proto";
import { WORLD_MODES, WORLD_SOURCE, JOB_CHIPS, REGION_CHIPS, isWorld, worldPath, scoreStatus, showScore, freshnessLabel, postedAgo, regionOfLine, type WorldsMode, type WorldFeed, type WorldsMeta, type Score, type Player, type Job, type JobCat, type Opp, type Region } from "./line-worlds";
import { engagementKind, rowFor, INVITE_LABEL, engPreview, visibleActions, tapIdOf, hintLabels, hintKey, type IgStats, type ActionId, type EngKind } from "./line-engagement";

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
  /** Event chain this feed row is a repost of (see SPEC.md, line-groupchain.ts). Absent on every real row until the Worker returns it. */
  chain?: GroupChain | null;
  /** Line Worlds story or recap (worker/line-worlds.mjs): source, headline, and the lines a long headline continues into. */
  worlds?: WorldsMeta | null;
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
/** Line length rules live in worker/line-rules.mjs (shared with the server): text-only 280 like X; with a photo, one sentence on one line.
 *  A longer draft drops as a chain of lines, each one hanging off the line before it. */
const DRAFT_MAX = MAX * 8;
const PHOTOS_MAX = 4;
const fmtCount = (n: number | null | undefined) => {
  if (!n || n <= 0) return null; if (n < 1000) return String(n);
  const f = (v: number, d: number) => (Math.floor(v * d) / d).toString(); // Instagram truncates: 12,480 reads 12.4K
  if (n < 1e5) return f(n / 1000, 10) + "K"; if (n < 1e6) return Math.floor(n / 1000) + "K"; if (n < 1e7) return f(n / 1e6, 10) + "M"; return Math.floor(n / 1e6) + "M";
};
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
const viewed = new Set<string>();

function Avatar({ src, name, liveFallback = false }: { src: string | null; name: string; liveFallback?: boolean }) {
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
function Rail({ eng, sealCount, sealVerb, onLove, onOmg, onRepost, onQuote, onSave, onSeal, onSend, onLines, lineCount, origin, extra, slots, onInvite, invite, kind, igLikes = 0, igComments = 0, originCount = null, hint = null }: { eng: Eng; sealCount: number; sealVerb: string; onLove: () => void; onOmg: () => void; onRepost: () => void; onQuote: () => void; onSave: () => void; onSeal: () => void; onSend: () => void; onLines?: () => void; lineCount?: number; origin?: Origin | null; extra?: React.ReactNode; slots?: string[]; onInvite?: () => void; invite?: { aria: string }; kind?: EngKind; igLikes?: number; igComments?: number; originCount?: number | null; hint?: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!menu) return;
    const f = (e: MouseEvent | TouchEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setMenu(false); };
    document.addEventListener("mousedown", f); document.addEventListener("touchstart", f);
    return () => { document.removeEventListener("mousedown", f); document.removeEventListener("touchstart", f); };
  }, [menu]);
  const c = (n: number) => { const s = fmtCount(n); return s ? <span className="ii1-post__count">{s}</span> : null; };
  // One slot per action. The row for each kind of post (line-engagement.ts rowFor) just picks which slots show and in what order.
  const items: Record<string, React.ReactNode> = {
    love: <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (eng.lovedByMe ? " is-on" : "")} aria-pressed={eng.lovedByMe} aria-label="Love" title="Love" onClick={onLove}>{Ico.heart(eng.lovedByMe)}</button>{c(eng.loves + igLikes)}</span>,
    omg: <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (eng.omgByMe ? " is-on" : "")} aria-pressed={eng.omgByMe} aria-label="OMG" title="OMG" onClick={onOmg}><span className="ii1-line-rail__omg" aria-hidden>OMG</span></button>{c(eng.omg)}</span>,
    reply: <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className="ii1-post__action" aria-label={sealVerb} title={sealVerb} onClick={onSeal}>{Ico.comment}</button>{c(sealCount + igComments)}</span>,
    repost: <span className="ii1-post__action-wrap ii1-line-rail__pair ii1-line-rail__repost" ref={ref}>
      <button type="button" className={"ii1-post__action" + (eng.repostedByMe || menu ? " is-on" : "")} aria-pressed={eng.repostedByMe} aria-expanded={menu} aria-haspopup="menu" aria-label="Repost" title="Repost" onClick={() => setMenu((v) => !v)}>{Ico.repost}</button>{c(eng.reposts)}
      {menu && <div className="ii1-line-rail__repost-menu" role="menu" aria-label="Repost options">
        <button type="button" role="menuitem" className="ii1-line-rail__repost-item" onClick={() => { setMenu(false); onRepost(); }}>{eng.repostedByMe ? "Undo Repost" : "Repost"}</button>
        <button type="button" role="menuitem" className="ii1-line-rail__repost-item" onClick={() => { setMenu(false); onQuote(); }}>Repost with quote</button>
      </div>}
    </span>,
    save: <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (eng.savedByMe ? " is-on" : "")} aria-pressed={eng.savedByMe} aria-label="Save" title="Save" onClick={onSave}>{Ico.save(eng.savedByMe)}</button></span>,
    views: fmtCount(eng.views) ? <span className="ii1-post__action-wrap ii1-line-rail__pair ii1-line-rail__views" aria-label={fmtCount(eng.views) + " views"}><span className="ii1-line-rail__stats-icon" aria-hidden>{Ico.stats}</span><span className="ii1-post__count">{fmtCount(eng.views)}</span></span> : null,
    send: <button type="button" className="ii1-post__action" aria-label="Send" title="Send" onClick={onSend}>{Ico.share}</button>,
    invite: onInvite ? <button type="button" className="ii1-post__action ii1-eng-invite" aria-label={invite?.aria || "Invite"} title={invite?.aria || "Invite"} onClick={onInvite}>{CIco.friend}</button> : null,
    plan: extra,
    lines: onLines ? (lineCount ? <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className="ii1-post__action ii1-post__action--fork" aria-label={"Lines, " + lineCount} title="Lines" onClick={onLines}>{Ico.fork}</button>{c(lineCount)}</span> : <button type="button" className="ii1-post__action ii1-post__action--fork" aria-label="Lines" title="Lines" onClick={onLines}>{Ico.fork}</button>) : null,
    origin: origin ? <OriginTag origin={origin} count={originCount} /> : null,
  };
  const order = slots || ["love", "omg", "reply", "repost", "save", "views", "send", "plan", "lines", "origin"];
  return (
    <div className="ii1-line-rail" data-eng-kind={kind}>
      <div className="ii1-line-rail__actions">
        {order.map((k) => <Fragment key={k}>{items[k] ?? null}</Fragment>)}
      </div>
      {hint}
    </div>
  );
}

/* -------------------------------------------------------- composer */
type CompMode = { reply?: NLine; addon?: boolean; quote?: NLine; fork?: NLine };
function Compose({ env, mode = {}, variant, placeholder, seedEvent, onDone, onClose, open = true, keepOnDone = false, leaving = false }: { keepOnDone?: boolean; leaving?: boolean; env: LineEnv; mode?: CompMode; variant: "inline" | "sheet" | "bar"; placeholder?: string; seedEvent?: EvLite | null; onDone: (l: NLine) => void; onClose?: () => void; open?: boolean }) {
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const photo = photos[0] ?? null;
  const [expiry, setExpiry] = useState<"24h" | "keep">("24h");
  const [everyone, setEveryone] = useState(true);
  const [event, setEvent] = useState<EvLite | null>(seedEvent ?? null);
  const [evOpen, setEvOpen] = useState(false); const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // iPhone keyboard: keep the sheet sitting right on top of it (visualViewport shrinks, the layout viewport does not).
  useEffect(() => {
    if (variant === "inline" || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const fit = () => { const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); sheetRef.current?.style.setProperty("--kb", kb + "px"); sheetRef.current?.classList.toggle("has-kb", kb > 60); };
    fit(); vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
  }, [variant]);
  // Sheet open: freeze the page where it is (no scroll jump, no layout shift), restore on close.
  useEffect(() => {
    if (variant === "inline") return;
    const y = window.scrollY, b = document.body, h = document.documentElement;
    const prev = { pos: b.style.position, top: b.style.top, w: b.style.width, ov: b.style.overflow, hov: h.style.overflow, sb: h.style.scrollBehavior };
    h.style.scrollBehavior = "auto"; b.style.position = "fixed"; b.style.top = -y + "px"; b.style.width = "100%"; b.style.overflow = "hidden"; h.style.overflow = "hidden";
    return () => { b.style.position = prev.pos; b.style.top = prev.top; b.style.width = prev.w; b.style.overflow = prev.ov; h.style.overflow = prev.hov; window.scrollTo(0, y); h.style.scrollBehavior = prev.sb; };
  }, [variant]);
  useEffect(() => { if (variant !== "inline" || mode.reply || mode.fork || mode.quote) taRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Drop bar: sit just above the Line dock; the field grows upward with what she types (capped in CSS).
  useLayoutEffect(() => {
    if (variant !== "bar") return;
    const m = () => { const d = document.querySelector<HTMLElement>("[aria-label='Line navigation']"); const top = d ? d.getBoundingClientRect().top : window.innerHeight - 96; sheetRef.current?.style.setProperty("--dock-gap", Math.round(window.innerHeight - top + 10) + "px"); };
    m(); window.addEventListener("resize", m); return () => window.removeEventListener("resize", m);
  }, [variant]);
  useLayoutEffect(() => { const t = taRef.current; if (variant !== "bar" || !t) return; t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }, [variant, body, photos.length]);
  const swipe = useRef<{ y: number; dy: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const swStart = (e: React.TouchEvent) => { if ((e.target as HTMLElement).closest("textarea")) return; swipe.current = { y: e.touches[0].clientY, dy: 0 }; };
  const swMove = (e: React.TouchEvent) => { const w = swipe.current; if (!w || !barRef.current) return; w.dy = Math.max(0, e.touches[0].clientY - w.y); barRef.current.style.transform = w.dy ? "translateY(" + w.dy + "px)" : ""; };
  const swEnd = () => { const w = swipe.current; swipe.current = null; if (!w || !barRef.current) return; if (w.dy > 56) { onClose?.(); return; } barRef.current.style.transform = ""; };
  const isReply = Boolean(mode.reply), isFork = Boolean(mode.fork), isQuote = Boolean(mode.quote);
  const verb = mode.addon ? "Add to line" : isReply ? "Seal" : isFork ? "Fork" : isQuote ? "Quote" : "Drop a Line";
  const hasMedia = photos.length > 0;
  const limit = hasMedia ? LINE_LIMITS.media : LINE_LIMITS.text;
  // A fresh Line (or your own Add to line) can run long: it drops as a chain of lines, like X and Threads.
  const chainable = !isQuote && !isFork && (!isReply || Boolean(mode.addon));
  const firstOk = hasMedia ? mediaCaptionOk(body) : body.trim().length <= LINE_LIMITS.text;
  const chain = !firstOk && chainable && body.trim() ? splitIntoLines(body, hasMedia) : null;
  const over = !firstOk && !chain;
  const firstLen = chain ? chain[0].length : body.trim().length;
  const total = (chain ? chain.length : 1) + Math.max(0, photos.length - 1);
  useEffect(() => { setEvent(seedEvent ?? null); }, [seedEvent]);
  if (!open) return null;
  const canDrop = !busy && (body.trim().length > 0 || hasMedia) && !over;
  const submit = async () => {
    if (!env.token) { env.signIn(); return; }
    setBusy(true); setError("");
    try {
      const r = await env.api<{ line: NLine }>("/api/line", { method: "POST", token: env.token, body: JSON.stringify({
        body: chain ? chain[0] : body.trim(), image: photo, expiry: isReply ? undefined : expiry === "24h" ? "24h" : undefined, world: isReply ? undefined : everyone ? "all" : "followers", eventId: event?.id,
        parentId: mode.reply?.id, isAddon: mode.addon || undefined, forkFromId: mode.fork?.id, quoteOfId: mode.quote?.id }) });
      // The rest continues as the next lines: leftover sentences first, then each extra photo on its own line.
      const rest: { body: string; image: string | null }[] = [...(chain ? chain.slice(1).map((b) => ({ body: b, image: null })) : []), ...photos.slice(1).map((im) => ({ body: "", image: im }))];
      let prev = r.line.id;
      for (const next of rest) { const c = await env.api<{ line: NLine }>("/api/line", { method: "POST", token: env.token, body: JSON.stringify({ ...next, parentId: prev, isAddon: true }) }); prev = c.line.id; }
      if (!keepOnDone) { setBody(""); setPhotos([]); } onDone(r.line);
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  const ph = placeholder || (mode.addon ? "Add to this line…" : isReply ? "Seal…" : isQuote ? "Quote with your take…" : isFork ? "Fork it with your take…" : "Drop a Line…");
  const evRes = q.trim().length > 1 ? env.searchEvents(q) : [];
  const form = (
    <div className={"ii1-line-compose" + (variant === "sheet" ? " ii1-line-compose--teardrop" : "") + (isReply ? " is-reply" : "") + (isFork ? " is-fork" : "") + (isQuote ? " is-quote" : "")}>
      {isReply && <p className="ii1-line-compose__context" role="status">{mode.addon ? "Add to line continues your Line underneath. Prior text stays." : "Seal adds to this chain"}</p>}
      {isFork && <p className="ii1-line-compose__context" role="status">Fork branches to your ladder{mode.fork?.name ? <> from <strong>{lineName(mode.fork.name)}</strong></> : null}</p>}
      {isQuote && <p className="ii1-line-compose__context" role="status">Quote repost with your take on top</p>}
      {(mode.fork || mode.quote) && <div className="ii1-line-compose__source"><span className="ii1-line-compose__fork-tag">{isFork ? "Fork" : "Quote"}</span><div className="ii1-line-quote"><strong>{cuteLineName((mode.fork || mode.quote)!)}</strong><p className="ii1-line-quote__body">{(mode.fork || mode.quote)!.body.slice(0, 140)}</p></div></div>}
      {hasMedia && <ul className="ii1-line-compose__media" aria-label="Attached media">{photos.map((src, i) => <li key={i} className="ii1-line-compose__media-item"><img src={src} alt="" /><button type="button" className="ii1-line-compose__media-remove" aria-label="Remove attachment" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}>×</button></li>)}</ul>}
      <label className="ii1-line-compose__field"><span className="sr-only">Line text</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, chainable ? DRAFT_MAX : MAX))} maxLength={chainable ? DRAFT_MAX : MAX} rows={variant === "inline" ? (isReply ? 2 : 3) : 4} placeholder={ph} aria-label="Line text" ref={taRef} />
      </label>
      {(hasMedia || total > 1 || over) && body.length > 0 && <p className={"ii1-line-compose__limit" + (over ? " is-over" : "")} role="status">{variant === "sheet" ? (hasMedia ? "One sentence with a photo" : "") : <><span className="ii1-line-compose__count">{firstLen}/{limit}</span>{hasMedia ? " · one sentence with a photo" : ""}</>}{total > 1 ? " · the rest continues as " + (total - 1 === 1 ? "1 more line" : total - 1 + " more lines") : over ? (hasMedia ? ", keep it to one sentence on one line" : ", keep it to " + LINE_LIMITS.text) : ""}</p>}
      {event && <div className="ii1-line-embed ii1-line-embed--link"><span className="ii1-line-embed__link-body"><span className="ii1-line-embed__pill">Event</span><span className="ii1-line-embed__title">{event.title}</span><span className="ii1-line-embed__cta">{event.when} · <button type="button" className="ii1-line-card__mention" onClick={() => setEvent(null)}>Remove</button></span></span></div>}
      <div className="ii1-line-compose__bar">
        {!isReply && !isQuote && (
          <div className="ii1-line-compose__chips" role="group" aria-label="Line options">
            <button type="button" className="ii1-line-compose__chip" onClick={() => fileRef.current?.click()} disabled={photos.length >= PHOTOS_MAX}>Attach{photos.length && variant === "inline" ? " (" + photos.length + ")" : ""}</button>
            {variant === "inline" && <button type="button" className={"ii1-line-compose__chip" + (event ? " is-on" : "")} onClick={() => setEvOpen((v) => !v)}>Event</button>}
            <button type="button" className={"ii1-line-compose__chip" + (expiry === "24h" ? " is-on" : "")} aria-pressed={expiry === "24h"} onClick={() => setExpiry("24h")}>24h</button>
            <button type="button" className={"ii1-line-compose__chip" + (expiry === "keep" ? " is-on" : "")} aria-pressed={expiry === "keep"} onClick={() => setExpiry("keep")}>Keep</button>
            <button type="button" className={"ii1-line-compose__chip" + (everyone ? " is-on" : "")} aria-pressed={everyone} onClick={() => setEveryone(true)}>Everyone</button>
            <button type="button" className={"ii1-line-compose__chip" + (!everyone ? " is-on" : "")} aria-pressed={!everyone} onClick={() => setEveryone(false)}>Followers</button>
          </div>
        )}
        <div className="ii1-line-compose__actions">
          <span className="ii1-line-compose__count">{total > 1 ? total + " lines" : firstLen + "/" + limit}</span>
          <button type="button" className={"ii1-line-compose__submit" + (!isReply && !isFork && !isQuote ? " ii1-line-compose__submit--drop" : "")} disabled={!canDrop} aria-label={busy ? "Dropping" : total > 1 ? verb + " · " + total + " lines" : verb} title={total > 1 ? verb + " · " + total + " lines" : verb} onClick={() => void submit()}>
            {busy ? "Dropping…" : !isReply && !isFork && !isQuote ? Ico.drop : verb}
          </button>
        </div>
      </div>
      {evOpen && <div className="ii1-line-compose__chips" style={{ flexDirection: "column", alignItems: "stretch" }}><input className="ii1-line-worlds__search-input" style={{ fontSize: 16, padding: "0.55rem 0.7rem", borderRadius: 12, border: "1px solid var(--esi-border-subtle)", background: "var(--esi-surface)", color: "var(--esi-text)" }} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an event to attach" />{evRes.map((e) => <button key={e.id} type="button" className="ii1-line-compose__chip" onClick={() => { setEvent(e); setEvOpen(false); setQ(""); }}>{e.title} · {e.when}</button>)}</div>}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={async (e) => { const fs = [...(e.target.files || [])].slice(0, PHOTOS_MAX - photos.length); e.target.value = ""; for (const f of fs) { try { const src = await env.shrink(f); setPhotos((x) => (x.length < PHOTOS_MAX ? [...x, src] : x)); } catch (x) { setError((x as Error).message); } } }} />
      {error && <p className="ii1-line-compose__error" role="alert">{error}</p>}
    </div>
  );
  if (variant === "inline") return form;
  if (variant === "bar") {
    const near = firstLen >= limit - (hasMedia ? 10 : 30);
    const chip = (on: boolean) => "ii1-drop-bar__chip" + (on ? " is-on" : "");
    return (
      <div ref={sheetRef} className={"ii1-drop-bar-layer" + (leaving ? " is-leaving" : "")} role="dialog" aria-modal="true" aria-label={verb}>
        <button type="button" className="ii1-drop-bar-layer__away" aria-label="Close" onClick={onClose} />
        <div ref={barRef} className="ii1-drop-bar" onTouchStart={swStart} onTouchMove={swMove} onTouchEnd={swEnd} onTouchCancel={swEnd}>
          <div className="ii1-drop-bar__opts" role="group" aria-label="Line options">
            <button type="button" className={chip(false) + " ii1-drop-bar__chip--attach"} onClick={() => fileRef.current?.click()} disabled={photos.length >= PHOTOS_MAX}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>Attach</button>
            <span className="ii1-drop-bar__pair"><button type="button" className={chip(expiry === "24h")} aria-pressed={expiry === "24h"} onClick={() => setExpiry("24h")}>24h</button><button type="button" className={chip(expiry === "keep")} aria-pressed={expiry === "keep"} onClick={() => setExpiry("keep")}>Keep</button></span>
            <span className="ii1-drop-bar__pair"><button type="button" className={chip(everyone)} aria-pressed={everyone} onClick={() => setEveryone(true)}>Everyone</button><button type="button" className={chip(!everyone)} aria-pressed={!everyone} onClick={() => setEveryone(false)}>Followers</button></span>
          </div>
          {(total > 1 || over || error) && <p className={"ii1-drop-bar__note" + (over || error ? " is-over" : "")} role={error ? "alert" : "status"}>{error || (total > 1 ? "The rest continues as " + (total - 1 === 1 ? "1 more line" : total - 1 + " more lines") : hasMedia ? "With a photo, keep it to one sentence" : "Keep it to " + LINE_LIMITS.text)}</p>}
          <div className="ii1-drop-bar__pill">
            {hasMedia && <ul className="ii1-drop-bar__media" aria-label="Attached media">{photos.map((src, i) => <li key={i} className="ii1-drop-bar__thumb"><img src={src} alt="" /><button type="button" className="ii1-drop-bar__thumb-x" aria-label="Remove attachment" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}>×</button></li>)}</ul>}
            <div className="ii1-drop-bar__row">
              <label className="ii1-drop-bar__field"><span className="sr-only">Line text</span>
                <textarea ref={taRef} className="ii1-drop-bar__input" rows={1} value={body} onChange={(e) => setBody(e.target.value.slice(0, chainable ? DRAFT_MAX : MAX))} maxLength={chainable ? DRAFT_MAX : MAX} placeholder={ph} aria-label="Line text" enterKeyHint="enter" />
              </label>
              {(near || total > 1) && <span className={"ii1-drop-bar__count" + (over ? " is-over" : "")}>{total > 1 ? total + " lines" : firstLen + "/" + limit}</span>}
              <button type="button" className="ii1-line-compose__submit ii1-drop-bar__send" disabled={!canDrop} aria-label={busy ? "Dropping" : verb} title={verb} onClick={() => void submit()}>{Ico.drop}</button>
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={async (e) => { const fs = [...(e.target.files || [])].slice(0, PHOTOS_MAX - photos.length); e.target.value = ""; for (const f of fs) { try { const src = await env.shrink(f); setPhotos((x) => (x.length < PHOTOS_MAX ? [...x, src] : x)); } catch (x) { setError((x as Error).message); } } }} />
        </div>
      </div>
    );
  }
  return (
    <div ref={sheetRef} className={"ii1-ship-line ii1-ship-line--teardrop ii1-ship-line--five" + (leaving ? " is-leaving" : "")} role="dialog" aria-modal="true" aria-label={verb}>
      <button type="button" className="ii1-ship-line__backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-ship-line__panel">
        <header className="ii1-ship-line__head"><h2>{verb}</h2><button type="button" className="ii1-ship-line__close" onClick={onClose}>Close</button></header>
        {form}
      </div>
    </div>
  );
}

/* ------------------------------------------------------ share sheet (the shared one lives in share-sheet.tsx) */
export const lineShareTarget = (line: NLine, env: LineEnv): ShareTarget => ({
  kind: "line", url: shareLineUrl(env.site, line.id, env.me?.username || line.username), body: displayBody(line) || line.body, name: cuteLineName(line), handle: line.username,
  avatarUrl: line.avatarUrl, imageUrl: line.imageUrl, chain: (line.seals || 0) > 0 || Boolean(line.rootId),
});

/* ------------------------------------------------------------ card */

/* ------------------------------------------------ seeded + attached cards (Tap In, Join, Reserve, Watch together) */
export type LineCardData = {
  kind: string; title?: string | null; startsAt: string | null; endsAt: string | null; place: string | null; city: string | null; sourceUrl: string | null;
  actions: string[]; reserveUrl: string | null; reserveAlt: { label: string; url: string }[]; imageCredit: { label: string | null; url: string } | null;
  video: { provider: string; id: string | null; url: string | null; title?: string | null; channel?: string | null; lengthSec?: number | null } | null;
  igPosts: { permalink: string; handle: string; name: string; relation: string }[]; tapinId: string; roomId: string;
  ig?: IgStats | null; // real Instagram numbers (worker igFor); null/undefined when none were read
};
const ytEmbed = (id: string, start = 0, autoplay = false) => "https://www.youtube-nocookie.com/embed/" + id + "?rel=0&playsinline=1&modestbranding=1" + (start > 0 ? "&start=" + Math.floor(start) : "") + (autoplay ? "&autoplay=1&mute=1" : "");
const whenLabel = (iso: string | null) => {
  if (!iso) return null; const d = new Date(iso); if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).toLowerCase();
};
const hostOf = (u: string | null | undefined) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

/* ------------------------------------------------ autoplay stage: videos in the Line play like Instagram.
   Every video tile registers here. One IntersectionObserver watches them; the most visible one that shows at least 60% plays,
   every other one pauses. They start muted (iOS and Chrome block sound before a tap); after the first tap anywhere sound is on for
   the rest of the session, and the small sound pill (same pill as the swipe tile's, ladder-multimedia) or a tap on the video toggles it.
   There is no play glyph anywhere: a clip just plays in view. Reduced motion and data saver keep the poster and play on tap. */
type VidPlayer = { el: HTMLElement; play: () => void; pause: () => void };
const VID_VISIBLE = 0.6;
const vidPlayers = new Map<HTMLElement, VidPlayer>();
const vidRatio = new Map<HTMLElement, number>();
const vidSubs = new Set<() => void>();
let vidIO: IntersectionObserver | null = null;
let vidActive: VidPlayer | null = null;
let vidGestured = false;
let vidRaf = 0;
let vidWired = false;
const vidStore = { get: (k: string) => { try { return window.sessionStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { window.sessionStorage.setItem(k, v); } catch { /* private mode */ } } };
let vidMuted = typeof window !== "undefined" && vidStore.get("five.line.muted") === "1";
const vidSilent = () => !vidGestured || vidMuted;
const vidEmit = () => { vidSubs.forEach((f) => f()); };
/** Reduced motion or data saver: no autoplay, the poster stays and a tap plays it. */
const vidAutoOk = () => {
  if (typeof window === "undefined") return false;
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saver = Boolean((navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData);
  return !reduce && !saver;
};
/** The first tap on the video itself (or its sound pill) turns sound on; later taps flip it. */
function vidToggle() {
  if (!vidGestured) { vidGestured = true; vidMuted = false; } else vidMuted = !vidMuted;
  vidStore.set("five.line.muted", vidMuted ? "1" : "0");
  vidEmit();
}
function vidSelect() {
  vidRaf = 0;
  let best: VidPlayer | null = null; let bestScore = -Infinity;
  const modal = document.querySelector(".ii1-line-detail");
  if (!document.hidden && !document.querySelector(".ii1-watch")) {
    const mid = window.innerHeight / 2;
    for (const [el, p] of vidPlayers) {
      const r = vidRatio.get(el) || 0;
      if (r < VID_VISIBLE) continue;
      if (modal && !modal.contains(el)) continue;
      const b = el.getBoundingClientRect();
      const score = Math.round(r * 10) * 100000 - Math.abs(b.top + b.height / 2 - mid);
      if (score > bestScore) { bestScore = score; best = p; }
    }
  }
  if (best === vidActive) return;
  const prev = vidActive; vidActive = best;
  prev?.pause(); best?.play();
}
const vidSched = () => { if (!vidRaf) vidRaf = window.requestAnimationFrame(vidSelect); };
function vidWire() {
  if (vidWired || typeof document === "undefined") return;
  vidWired = true;
  const unlock = (e: Event) => {
    if (vidGestured) return;
    const t = e.target as Element | null;
    if (t && t.closest && t.closest("[data-line-vid]")) return; // a tap on the video itself is handled by the video (it toggles)
    vidGestured = true; vidEmit();
  };
  for (const t of ["touchend", "pointerup", "click", "keydown"]) document.addEventListener(t, unlock, { capture: true, passive: true });
  document.addEventListener("visibilitychange", vidSched);
  window.addEventListener("scroll", vidSched, { capture: true, passive: true });
  new MutationObserver(vidSched).observe(document.body, { childList: true, subtree: true });
}
function vidRegister(p: VidPlayer) {
  vidWire();
  vidPlayers.set(p.el, p); vidRatio.set(p.el, 0);
  if (!vidIO) vidIO = new IntersectionObserver((es) => { for (const e of es) vidRatio.set(e.target as HTMLElement, e.isIntersecting ? e.intersectionRatio : 0); vidSched(); }, { threshold: [0, 0.25, 0.5, 0.6, 0.75, 0.9, 1] });
  vidIO.observe(p.el);
  return () => { vidIO?.unobserve(p.el); vidPlayers.delete(p.el); vidRatio.delete(p.el); if (vidActive === p) { vidActive = null; p.pause(); } vidSched(); };
}
function useVidSilent() { return useSyncExternalStore((cb) => { vidSubs.add(cb); return () => { vidSubs.delete(cb); }; }, vidSilent, () => true); }
const heroKey = (fn: () => void) => (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } };
const SoundPill = ({ silent }: { silent: boolean }) => <button type="button" className="ii1-line-vid__sound" aria-label={silent ? "Turn sound on" : "Turn sound off"} aria-pressed={!silent} onClick={(e) => { e.stopPropagation(); vidToggle(); }}>{silent ? "sound off" : "sound on"}</button>;
/** A direct video file (our own /line/... .mp4 or an mp4/mov/webm link) can play right in the card. */
const clipFile = (v: LineCardData["video"]) => (v && v.url && (v.provider === "file" || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(v.url)) ? v.url : null);

/** A hosted clip. The still (the card's own poster image) stays under it, so the card looks the same until it plays. */
function FileClip({ src, still, onBroken }: { src: string; still: string | null; onBroken: () => void }) {
  const hero = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [auto] = useState(vidAutoOk);
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(false);
  const silent = useVidSilent();
  useEffect(() => {
    const m = vid.current; if (m) m.muted = silent;
    if (m && !silent && !m.paused) void m.play().catch(() => { vidGestured = false; m.muted = true; vidEmit(); void m.play().catch(() => {}); });
  }, [silent]);
  useEffect(() => {
    if (!auto) return;
    const el = hero.current, m = vid.current; if (!el || !m) return;
    const play = () => {
      m.muted = vidSilent();
      const p = m.play();
      if (p && p.catch) p.catch(() => { if (!m.muted) { vidGestured = false; m.muted = true; vidEmit(); void m.play().catch(() => {}); } });
    };
    return vidRegister({ el, play, pause: () => m.pause() });
  }, [auto]);
  const tap = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    const m = vid.current; if (!m) return;
    if (auto) { vidToggle(); return; }
    if (m.paused) { m.muted = false; void m.play().catch(() => {}); } else m.pause();
  };
  return (
    <div ref={hero} className="ii1-line-card__hero is-poster is-clip" data-line-vid data-vid-state={playing ? "playing" : "paused"} role="button" tabIndex={0} aria-label={auto ? "Video, tap to turn sound on or off" : "Video, tap to play or pause"} onClick={tap} onKeyDown={heroKey(() => tap({ stopPropagation() {} } as React.SyntheticEvent))}>
      {still && <img src={still} alt="" loading="lazy" onError={onBroken} />}
      <video ref={vid} className={"ii1-line-vid" + (shown ? " is-on" : "")} src={src} muted loop playsInline preload="metadata" disablePictureInPicture onPlaying={() => { setShown(true); setPlaying(true); }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { if (!still) onBroken(); }} />
      {auto && <SoundPill silent={silent} />}
    </div>
  );
}

/** A YouTube clip (trailers). The poster stays until the player is on screen; the player starts muted and loops, no controls, no play button. */
/** YouTube draws its own pause mark and "More videos" for the first seconds of a player; the clip stays hidden under the still until that is gone, so no play or pause mark ever shows. */
const YT_UI_MS = 3600;
const ytClip = (id: string, auto: boolean) => "https://www.youtube-nocookie.com/embed/" + id + "?rel=0&playsinline=1&modestbranding=1&iv_load_policy=3&autoplay=1&enablejsapi=1&origin=" + encodeURIComponent(typeof window !== "undefined" ? window.location.origin : "") + (auto ? "&mute=1&controls=0&disablekb=1&fs=0&cc_load_policy=0" : "");
function YtClip({ id, title, channel, still, onBroken }: { id: string; title: string; channel: string | null | undefined; still: string | null; onBroken: () => void }) {
  const hero = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [auto] = useState(vidAutoOk);
  const [live, setLive] = useState(false);
  const [shown, setShown] = useState(false);
  const revealT = useRef(0);
  const silent = useVidSilent();
  const cmd = (func: string, args: unknown[] = []) => { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*"); };
  useEffect(() => { if (!auto) return; const el = hero.current; if (!el) return; return vidRegister({ el, play: () => setLive(true), pause: () => { setLive(false); setShown(false); window.clearTimeout(revealT.current); revealT.current = 0; } }); }, [auto]);
  useEffect(() => { if (live && shown) cmd(silent ? "mute" : "unMute"); }, [live, shown, silent]);
  useEffect(() => {
    if (!live) return;
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      try { const d = JSON.parse(e.data); const s = d?.info?.playerState ?? d?.info?.info?.playerState; if (s === 1) { if (!revealT.current) revealT.current = window.setTimeout(() => setShown(true), YT_UI_MS); } else if (s === 0 && auto) { cmd("seekTo", [0, true]); cmd("playVideo"); } } catch { /* not a player message */ }
    };
    window.addEventListener("message", on); return () => window.removeEventListener("message", on);
  }, [live, auto]);
  const tap = (e: React.SyntheticEvent) => { e.stopPropagation(); if (auto) vidToggle(); else { setLive((x) => !x); setShown(false); window.clearTimeout(revealT.current); revealT.current = 0; } };
  return (
    <div ref={hero} className="ii1-line-card__hero is-poster is-clip" data-line-vid data-vid-state={live ? "playing" : "paused"} data-vid-shown={shown ? "1" : "0"} role="button" tabIndex={0} aria-label={"Video " + title} onClick={tap} onKeyDown={heroKey(() => tap({ stopPropagation() {} } as React.SyntheticEvent))}>
      {still && <img src={still} alt="" loading="lazy" onError={onBroken} />}
      {live && <iframe ref={frame} className={"ii1-line-vid__yt" + (shown ? " is-on" : "")} src={ytClip(id, auto)} title={title} allow="autoplay; encrypted-media; picture-in-picture" onLoad={() => { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); }} />}
      {channel && <span className="ii1-line-card__hero-tag">{channel.toLowerCase()}</span>}
      {auto && live && shown && <SoundPill silent={silent} />}
    </div>
  );
}

/** Big, image-first media. A hosted clip or a YouTube trailer plays in view (see the autoplay stage); any other video keeps its poster and
 *  opens the official post. Nothing here draws a play button. */
function CardMedia({ line, card }: { line: NLine; card: LineCardData | null }) {
  const [broken, setBroken] = useState(false);
  const v = card?.video || null;
  const file = clipFile(v);
  if (file && v) return <FileClip src={file} still={broken ? null : line.imageUrl || null} onBroken={() => setBroken(true)} />;
  if (!line.imageUrl || broken) {
    if (!v) return null;
    if (!v.url) return null;
    return <a className="ii1-line-card__video-link" href={v.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{v.title || "watch the clip"}{v.channel ? " · " + v.channel : ""}</a>;
  }
  const img = <img src={line.imageUrl} alt="" loading="lazy" onError={() => setBroken(true)} />;
  if (!v) return <div className="ii1-line-card__hero">{img}</div>;
  if (v.provider === "youtube" && v.id) return <YtClip id={v.id} title={v.title || "video"} channel={v.channel} still={line.imageUrl} onBroken={() => setBroken(true)} />;
  const open = (e: React.MouseEvent) => { e.stopPropagation(); if (v.url) window.open(v.url, "_blank", "noopener,noreferrer"); };
  return (
    <button type="button" className="ii1-line-card__hero is-poster" onClick={open} aria-label={v.url ? "Open " + (v.title || "video") : (v.title || "Video")}>
      {img}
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
export function OriginTag({ origin, count = null }: { origin: Origin; count?: number | null }) {
  const label = origin.kind === "instagram" ? "Original post on Instagram" : origin.kind === "pinterest" ? "Original pin on Pinterest" : "Original source";
  return <a className="ii1-post__action ii1-line-rail__origin" href={origin.url} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} onClick={(e) => e.stopPropagation()}><OriginIcon kind={origin.kind} />{origin.kind === "instagram" && fmtCount(count) ? <span className="ii1-post__count ii1-line-rail__origin-n" title="Instagram likes">{fmtCount(count)}</span> : null}</a>;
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

/** A Worlds story's continuing lines (the rest of a long headline and the source's own whole sentences), drawn with the Ladder's lines connector. */
function worldCont(line: NLine): NLine[] {
  return (line.worlds?.lines || []).map((t, i) => ({ ...line, id: line.id + "-l" + (i + 1), body: t, imageUrl: null, card: null, worlds: null, permalink: null, parentId: line.id, rootId: line.id }));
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

type Face = { id: string; name: string; username: string | null; avatarUrl: string | null };
type Social = { goingCount: number; isGoing: boolean; attendees?: Face[] };
const nextDays = (n = 7) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.now() + i * 864e5); return { key: d.toLocaleDateString("en-CA", { timeZone: "America/New_York" }), label: i === 0 ? "tonight" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", timeZone: "America/New_York" }).toLowerCase() }; });
// Preview-only counts for the two actions that have no backend yet (I was there, next one): stable per post, never shown to real users.
const mockN = (s: string, m: number) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return (h % m) + 3; };

/** Icons that sit in the engagement row, same size and weight as heart/comment/repost: Tap In (events, games), Join a day + Reserve (restaurants), Watch together (videos). */
const CIco = {
  tapin: (on = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /><path d="m9.4 10.1 1.8 1.8 3.5-3.6" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  join: (on = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" stroke="currentColor" strokeWidth="1.55" fill={on ? "currentColor" : "none"} /><path d="M8 3.5v4M16 3.5v4M4 10h16" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" /><path d="M12 12.6v4.6M9.7 14.9h4.6" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" /></svg>,
  reserve: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7.5 3.5v6.2a2 2 0 0 1-2 2M7.5 9.7a2 2 0 0 0 2 2M7.5 11.7v8.8M5.5 3.5v6M9.5 3.5v6M16.5 20.5V3.6c-2 .9-3 3.5-3 6.4v3.4h3" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  watch: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3" y="5" width="18" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.55" /><path d="M10.4 8.6v4.8l4-2.4-4-2.4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /><path d="M8.5 20h7" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  /* bring a friend / invite: a person and a plus, same 1.55 stroke */
  friend: <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="9.5" cy="8.6" r="3.5" stroke="currentColor" strokeWidth="1.55" /><path d="M3.4 19.6c1.5-2.9 3.5-4.3 6.1-4.3 1.5 0 2.8.4 3.8 1.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /><path d="M18 9.4v6M15 12.4h6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>,
  /* I was there: the Tap In pin with a solid dot (you were at this spot) */
  was: (on = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /><circle cx="12" cy="10" r="2.3" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" fill={on ? "var(--esi-surface, #fff)" : "currentColor"} /></svg>,
  /* next one: a calendar with a forward arrow */
  next: (on = false) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" stroke="currentColor" strokeWidth="1.55" fill={on ? "currentColor" : "none"} /><path d="M8 3.5v4M16 3.5v4M4 10h16" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" /><path d="M9 15h6M12.8 12.6 15.2 15l-2.4 2.4" stroke={on ? "var(--esi-surface, #fff)" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};
function CardActions({ line, card, env, onWatch, plan, tapId, onGoing, onFaces, kind, chainMember = null, onLeaveChain }: { chainMember?: GroupChain | null; onLeaveChain?: () => Promise<void> | void; line: NLine; card: LineCardData | null; env: LineEnv; onWatch: () => void; plan: ActionId[]; tapId: string; onGoing: (s: Social | null) => void; onFaces?: (n: number) => void; kind: EngKind }) {
  const has = (a: ActionId) => plan.includes(a);
  const [tap, setTap] = useState<Social | null>(null);
  const [days, setDays] = useState<Record<string, number>>({});
  const [mine, setMine] = useState<string | null>(null);
  const [pop, setPop] = useState<"join" | "reserve" | null>(null);
  // BACKEND NEEDED (preview only): "I was there" and "next one" have no endpoint yet, so they only toggle locally with a stable fake count.
  const [was, setWas] = useState(false); const [nextOn, setNextOn] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const opts = useMemo(() => nextDays(7), []);
  const dayId = (k: string) => tapId + ":" + k;
  useEffect(() => {
    if (has("tapin") || has("going")) env.api<Social>("/api/events/" + encodeURIComponent(tapId) + "/social", { token: env.token }).then((s) => setTap({ goingCount: s.goingCount, isGoing: s.isGoing, attendees: s.attendees })).catch(() => {});
    if (has("join")) env.api<{ items: Record<string, { going: number }> }>("/api/events/activity?ids=" + encodeURIComponent(opts.map((o) => dayId(o.key)).join(",")), { token: env.token }).then((r) => { const m: Record<string, number> = {}; for (const o of opts) m[o.key] = r.items[dayId(o.key)]?.going ?? 0; setDays(m); }).catch(() => {});
  }, [tapId, env.token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pop) return;
    const f = (e: MouseEvent | TouchEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setPop(null); };
    document.addEventListener("mousedown", f); document.addEventListener("touchstart", f);
    return () => { document.removeEventListener("mousedown", f); document.removeEventListener("touchstart", f); };
  }, [pop]);
  const [askLeave, setAskLeave] = useState(false);
  // Tapping out of an event you are chained to asks first: leave the chain too?
  const tapIn = async () => { if (tap?.isGoing && chainMember) { setAskLeave(true); return; } await doTapIn(); };
  const doTapIn = async () => {
    if (!env.token) { env.signIn(); return; }
    try { const s = await env.api<Social>("/api/events/" + encodeURIComponent(tapId) + "/rsvp", { method: "POST", token: env.token, body: JSON.stringify({ title: line.body.slice(0, 120) }) }); setTap({ goingCount: s.goingCount, isGoing: s.isGoing, attendees: s.attendees ?? tap?.attendees }); env.flash(s.isGoing ? "You're in" : "Removed"); } catch (x) { env.flash((x as Error).message); }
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
  const reserveAll = card?.reserveUrl ? [{ label: "reserve", url: card.reserveUrl }, ...card.reserveAlt.map((r) => ({ label: "reserve " + r.label, url: r.url }))] : [];
  const wasN = mockN(tapId + "w", 60) + (was ? 1 : 0);
  const faces = realFaces(tap?.attendees).slice(-3).reverse();
  const moreFaces = Math.max(0, (tap?.goingCount || 0) - faces.length);
  useEffect(() => { onFaces?.(faces.length); }, [faces.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const piece = (id: ActionId): React.ReactNode => {
    switch (id) {
      case "tapin": return <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (tap?.isGoing ? " is-on" : "")} aria-pressed={Boolean(tap?.isGoing)} aria-label={tap?.isGoing ? "Tapped in" : "Tap In"} title="Tap In" onClick={() => void tapIn()}>{CIco.tapin(Boolean(tap?.isGoing))}</button>{c(tap?.goingCount)}</span>;
      case "going": return faces.length > 0 ? <button type="button" className="ii1-eng-faces ii1-eng-wide" aria-label={"Who's going, " + (tap?.goingCount || faces.length)} title="Who's going" onClick={() => onGoing(tap)}>{faces.map((f) => <span key={f.id} className="ii1-eng-faces__av"><img src={f.avatarUrl || lineFallbackAv()} alt="" /></span>)}{moreFaces > 0 && <span className="ii1-post__count ii1-eng-faces__more">+{fmtCount(moreFaces)}</span>}</button> : null;
      case "join": return <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (mine || pop === "join" ? " is-on" : "")} aria-expanded={pop === "join"} aria-haspopup="dialog" aria-label={mine ? "Joined " + (opts.find((o) => o.key === mine)?.label || "") : "Join, pick a day"} title="Join" onClick={() => (env.token ? setPop((v) => (v === "join" ? null : "join")) : env.signIn())}>{CIco.join(Boolean(mine))}</button>{c(joined)}</span>;
      case "reserve": return reserveAll.length === 1 ? <a className="ii1-post__action" href={reserveAll[0].url} target="_blank" rel="noopener noreferrer" aria-label="Reserve" title="Reserve">{CIco.reserve}</a>
        : reserveAll.length > 1 ? <button type="button" className={"ii1-post__action" + (pop === "reserve" ? " is-on" : "")} aria-expanded={pop === "reserve"} aria-haspopup="menu" aria-label="Reserve" title="Reserve" onClick={() => setPop((v) => (v === "reserve" ? null : "reserve"))}>{CIco.reserve}</button> : null;
      case "watch": return card?.video ? <button type="button" className="ii1-post__action" aria-label="Watch together" title="Watch together" onClick={onWatch}>{CIco.watch}</button> : null;
      case "was": return <span className="ii1-post__action-wrap ii1-line-rail__pair"><button type="button" className={"ii1-post__action" + (was ? " is-on" : "")} aria-pressed={was} aria-label={was ? "You were there" : "I was there"} title="I was there" onClick={() => { if (!env.token) { env.signIn(); return; } setWas((v) => !v); }}>{CIco.was(was)}</button>{c(wasN)}</span>;
      case "next": return <button type="button" className={"ii1-post__action" + (nextOn ? " is-on" : "")} aria-pressed={nextOn} aria-label={nextOn ? "You'll hear about the next one" : "Next one"} title="Next one" onClick={() => { if (!env.token) { env.signIn(); return; } setNextOn((v) => !v); env.flash(nextOn ? "Okay, no reminder" : "We'll tell you about the next one"); }}>{CIco.next(nextOn)}</button>;
      default: return null;
    }
  };
  return (
    <span className="ii1-line-rail__plan" ref={ref} onClick={(e) => e.stopPropagation()}>
      {askLeave && chainMember && createPortal(<LeaveChainConfirm chain={chainMember} onClose={() => setAskLeave(false)} onTapOutOnly={() => { setAskLeave(false); void doTapIn(); }} onBoth={() => { setAskLeave(false); void Promise.resolve(onLeaveChain?.()).then(() => doTapIn()); }} />, document.body)}
      {plan.map((id) => <Fragment key={id}>{piece(id)}</Fragment>)}
      {pop === "join" && <div className="ii1-line-plan-pop" role="dialog" aria-label="Pick a day">
        <p className="ii1-line-plan-pop__title">join a day</p>
        <div className="ii1-line-plan-pop__days">{opts.map((o) => <button key={o.key} type="button" className={"ii1-line-compose__chip" + (mine === o.key ? " is-on" : "")} aria-pressed={mine === o.key} onClick={() => void join(o.key)}>{o.label}{days[o.key] ? " · " + days[o.key] : ""}</button>)}</div>
      </div>}
      {pop === "reserve" && <div className="ii1-line-plan-pop" role="menu" aria-label="Reserve">{reserveAll.map((r) => <a key={r.url} role="menuitem" className="ii1-line-rail__repost-item" href={r.url} target="_blank" rel="noopener noreferrer" onClick={() => setPop(null)}>{r.label} ↗</a>)}</div>}
    </span>
  );
}

/** Bring a friend / invite / send to a friend, and who's going. Sends go through the existing private Chains (POST /api/chains with a first message); the link is the same share link the Send sheet uses. */
const CHAIN_ICO = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M8.5 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM15.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" strokeWidth="1.55" /><path d="M10.5 9.2 13.5 14.8" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>;
type FriendRow = { id: string; name: string; username: string | null; avatarUrl: string | null };
function PeopleSheet({ mode, kind, line, link, tapId, going, env, onClose, onInvite, onStartChain }: { mode: "invite" | "going"; kind: EngKind; line: NLine; link: string; tapId: string | null; going: Social | null; env: LineEnv; onClose: () => void; onInvite: () => void; onStartChain?: () => void }) {
  const lab = INVITE_LABEL[kind];
  const [people, setPeople] = useState<FriendRow[] | null>(null);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (mode !== "invite" || !env.token) return;
    env.api<{ people: (FriendRow & { iFollow: boolean })[] }>("/api/me/following", { token: env.token }).then((r) => setPeople(r.people.slice(0, 30))).catch(() => setPeople([]));
  }, [mode, env.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = (line.card?.title || line.body).slice(0, 80);
  const message = (kind === "text" || kind === "photo" || kind === "video" ? title : "come with me to " + title.toLowerCase()) + " " + link;
  const send = async (p: FriendRow) => {
    if (!p.username || sent[p.id]) return;
    try { await env.api("/api/chains", { method: "POST", token: env.token, body: JSON.stringify({ handle: p.username, body: message }) }); setSent((s) => ({ ...s, [p.id]: true })); env.flash("Sent to " + lineName(p.name, p.username) + " in Chains"); } catch (x) { setStatus((x as Error).message); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(link); setStatus("Link copied."); } catch { setStatus(link); } };
  const native = async () => { try { if (navigator.share) { await navigator.share({ title: "five", text: title, url: link }); } else await copy(); } catch { /* cancelled */ } };
  const faces = going?.attendees || [];
  return (
    <div className="ii1-line-share ii1-eng-sheet" role="dialog" aria-modal="true" aria-label={mode === "going" ? "Who's going" : lab.title}>
      <button type="button" className="ii1-line-share__backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-line-share__panel">
        <header className="ii1-line-share__head"><h2>{mode === "going" ? "who's going" + (going?.goingCount ? " · " + going.goingCount : "") : lab.title}</h2><button type="button" onClick={onClose}>Close</button></header>
        <p className="ii1-line-share__hint">{mode === "going" ? "tap in to go too, or bring someone with you" : lab.hint}</p>
        {mode === "going" && <ul className="ii1-eng-people">{faces.length === 0 && <li className="ii1-eng-people__empty">no one yet. be the first.</li>}{faces.slice(0, 50).map((f) => <li key={f.id} className="ii1-eng-people__row"><span className="ii1-msgs__avatar"><img src={f.avatarUrl || lineFallbackAv()} alt="" /></span><span className="ii1-eng-people__name">{lineName(f.name, f.username || "")}</span></li>)}</ul>}
        {mode === "invite" && onStartChain && <button type="button" className="ii1-msgs__compose-row ii1-gchain-start" onClick={onStartChain}><span className="ii1-gchain-start__ic" aria-hidden>{CHAIN_ICO}</span><span className="ii1-msgs__compose-meta"><strong>start a chain</strong><small>pick who can see it and how many. people ask to join, you approve each one.</small></span><span aria-hidden className="ii1-gchain-start__go">›</span></button>}
        {mode === "invite" && (env.token
          ? <ul className="ii1-eng-people">{people == null && <li className="ii1-eng-people__empty">loading…</li>}{people && people.length === 0 && <li className="ii1-eng-people__empty">follow people to send it in a chain, or share the link below.</li>}{(people || []).map((p) => <li key={p.id} className="ii1-eng-people__row"><span className="ii1-msgs__avatar"><img src={p.avatarUrl || lineFallbackAv()} alt="" /></span><span className="ii1-eng-people__name">{lineName(p.name, p.username || "")}</span><button type="button" className={"ii1-eng-people__send" + (sent[p.id] ? " is-sent" : "")} disabled={!p.username || sent[p.id]} onClick={() => void send(p)}>{sent[p.id] ? "sent" : "send"}</button></li>)}</ul>
          : <button type="button" className="ii1-eng-people__signin" onClick={() => env.signIn()}>sign in to send it in a chain</button>)}
        <ul className="ii1-line-share__actions">
          {mode === "going" && tapId && <li><button type="button" onClick={onInvite}>bring a friend</button></li>}
          <li><button type="button" onClick={() => void native()}>Share…</button></li>
          <li><button type="button" onClick={() => void copy()}>Copy link</button></li>
        </ul>
        {status && <p className="ii1-line-share__status" role="status">{status}</p>}
      </div>
    </div>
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

/** First card of each kind to show its rail claims the hint for this page load, so a feed full of events nudges once. */
const hintClaimed: Record<string, string> = {};
export function LineCard({ line, env, detailEnabled = false, inChain = false, rootAuthorId = null, onChanged, onDeleted, openLinesOnMount = false, onLinesClose }: { line: NLine; env: LineEnv; detailEnabled?: boolean; inChain?: boolean; rootAuthorId?: string | null; onChanged?: () => void; onDeleted?: (id: string) => void; openLinesOnMount?: boolean; onLinesClose?: () => void }) {
  const [eng, setEng] = useState<Eng>({ loves: line.likes, omg: line.omg, reposts: line.reposts, views: line.views, saves: 0, seals: line.seals, lovedByMe: line.liked, omgByMe: line.omgByMe, repostedByMe: line.repostedByMe, savedByMe: line.saved });
  useEffect(() => { setEng((e) => ({ ...e, loves: line.likes, omg: line.omg, reposts: line.reposts, views: Math.max(line.views, e.views), seals: line.seals, lovedByMe: line.liked, omgByMe: line.omgByMe, repostedByMe: line.repostedByMe, savedByMe: line.saved })); }, [line.likes, line.omg, line.reposts, line.views, line.seals, line.liked, line.omgByMe, line.repostedByMe, line.saved]);
  const [chainOpen, setChainOpen] = useState(false), [replyOpen, setReplyOpen] = useState(false), [quoteOpen, setQuoteOpen] = useState(false), [forkOpen, setForkOpen] = useState(false);
  const [replies, setReplies] = useState<NLine[]>([]); const [loading, setLoading] = useState(false); const [shareOpen, setShareOpen] = useState(false); const [detailOpen, setDetailOpen] = useState(false);
  const [omgPop, setOmgPop] = useState(false), [lovePop, setLovePop] = useState(false), [now, setNow] = useState(() => new Date());
  const [gone, setGone] = useState(false);
  const [watchOpen, setWatchOpen] = useState(false);
  const [people, setPeople] = useState<{ mode: "invite" | "going"; going: Social | null } | null>(null);
  const [gc, setGc] = useState<GroupChain | null>(line.chain || null); const [gcBusy, setGcBusy] = useState(false); const [gcPage, setGcPage] = useState(false); const [startOpen, setStartOpen] = useState(false); const [reqOpen, setReqOpen] = useState(false); const [tapKey, setTapKey] = useState(0);
  const card = (line.card || null) as LineCardData | null;
  // The engagement row follows the kind of post (event, recap, outing, video, photo, text), see line-engagement.ts.
  const kind = useMemo(() => engagementKind(line), [line]);
  const tapId = tapIdOf(line);
  const rowSpec = useMemo(() => rowFor(kind, card), [kind, card]);
  const engOn = useMemo(() => ({ preview: engPreview() }), []);
  const ig = card?.ig ?? null;
  // One-time nudge naming the icons, once per kind of row (fs_eng_hint_<kind>); dismissed by a tap or by scrolling.
  const [hintOn, setHintOn] = useState(false); const [facesN, setFacesN] = useState(0);
  const dismissHint = useCallback(() => { setHintOn(false); try { localStorage.setItem(hintKey(kind), "1"); } catch {} }, [kind]);
  useEffect(() => {
    if (inChain || detailOpen || typeof IntersectionObserver === "undefined") return;
    try { if (localStorage.getItem(hintKey(kind)) === "1") return; } catch {}
    const rail = art.current?.querySelector(".ii1-line-rail"); if (!rail) return;
    // Show it only once the row has been fully in view for a moment (a fast scroll past it does not use up the nudge).
    let t = 0;
    const inView = () => { const r = rail.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight - 170; };
    const io = new IntersectionObserver((es) => { for (const e of es) {
      window.clearTimeout(t);
      if (e.isIntersecting && e.intersectionRatio >= 0.95) t = window.setTimeout(() => { if (inView() && (!hintClaimed[kind] || hintClaimed[kind] === line.id)) { hintClaimed[kind] = line.id; setHintOn(true); io.disconnect(); } }, 700);
    } }, { threshold: [0, 0.95, 1], rootMargin: "0px 0px -170px 0px" });
    io.observe(rail); return () => { window.clearTimeout(t); io.disconnect(); };
  }, [kind, line.id, inChain, detailOpen]);
  useEffect(() => {
    if (!hintOn) return;
    let armed = false; const t = window.setTimeout(() => { armed = true; }, 900);
    const f = () => { if (armed) dismissHint(); };
    document.addEventListener("scroll", f, true);
    return () => { window.clearTimeout(t); document.removeEventListener("scroll", f, true); };
  }, [hintOn, dismissHint]);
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
  const sealN = eng.seals; // the worker never counts the author's own continuation lines as seals (is_addon = 0)
  const sealsOnly = replies; // replies holds only seals; the author's own next lines are in cont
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
  // Double tap on the card's media or body = OMG (never turns it off). Buttons, links and the rail keep their own taps.
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const onCardTap = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (isInteractiveTarget(e.target as Element)) { lastTap.current = null; return; }
    const r = nextTap(lastTap.current, { t: e.timeStamp || Date.now(), x: e.clientX, y: e.clientY });
    lastTap.current = r.keep;
    if (!r.double) return;
    if (doubleTapTurnsOn(eng.omgByMe)) void toggle("omg");
    else { setOmgPop(true); window.setTimeout(() => setOmgPop(false), 700); }
  };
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
  const railAnchor = useCallback((sel: string) => (b: HTMLElement) => { const btn = b.closest("article")?.querySelector<HTMLElement>(".ii1-line-rail " + sel.split(", ").join(", .ii1-line-rail ")); return (btn?.querySelector<HTMLElement>("svg") as HTMLElement | null) ?? btn ?? null; }, []);
  const openSeal = () => { if (!env.token) { env.signIn(); return; } setReplyOpen((v) => !v); setQuoteOpen(false); setForkOpen(false); setChainOpen(true); if (replies.length === 0 && (eng.seals > 0 || hasThread)) void loadChain(); };
  const openLines = () => { if (detailOpen) { document.querySelector(".ii1-line-detail .ii1-line-cont")?.scrollIntoView({ block: "start", behavior: "smooth" }); return; } setDetailOpen(true); setChainOpen(true); sendView(); void loadChain(); };
  // Deep link (?line=<root id>): open the Lines view on mount, and tell the host when it closes so it can clear the URL.
  const deepOpened = useRef(false), deepWasOpen = useRef(false);
  useEffect(() => { if (openLinesOnMount && !deepOpened.current) { deepOpened.current = true; openLines(); } }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (detailOpen) deepWasOpen.current = true; else if (deepWasOpen.current) { deepWasOpen.current = false; onLinesClose?.(); } }, [detailOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nobody joins a chain by tapping: they ask, and only the creator approves (see SPEC.md).
  const chainCall = async (path: string, msg: string) => {
    if (!gc) return; if (!env.token) { env.signIn(); return; }
    setGcBusy(true);
    try { const r = await env.api<{ chain: GroupChain }>("/api/event-chains/" + encodeURIComponent(gc.id) + "/" + path, { method: "POST", token: env.token }); setGc(r.chain); env.flash(msg); } catch (x) { env.flash((x as Error).message); }
    setGcBusy(false);
  };
  const requestJoin = () => chainCall("request", "Request sent. " + (gc?.by.name || "they").toLowerCase() + " decides");
  const cancelRequest = () => chainCall("cancel", "Request cancelled");
  const leaveChain = () => chainCall("leave", gc?.isCreator ? "Your chain is closed" : "You left the chain");
  const del = async () => { if (!env.token || !confirm("Delete this Line?")) return; try { await env.api("/api/line/" + line.id + "/delete", { method: "POST", token: env.token }); setGone(true); onDeleted?.(line.id); onChanged?.(); } catch (x) { env.flash((x as Error).message); } };
  if (gone) return null;
  const ev = line.eventId ? env.event(line.eventId) : null;
  const planIds = visibleActions(rowSpec.plan, engOn.preview);
  const engSlots = (rowSpec.rail as string[]).filter((k) => k !== "plan" || (planIds.length > 0 && Boolean(tapId)));
  const inviteLink = line.eventId && !card ? env.site.replace(/\/+$/, "") + "/tap/" + encodeURIComponent(line.eventId) + (env.me?.username ? "?from=" + encodeURIComponent(env.me.username) : "") : shareLineUrl(env.site, line.id, env.me?.username);
  const inner = (
    <>
      {omgPop && <span className="ii1-line-card__omg-pop" aria-hidden>OMG</span>}
      {lovePop && <span className="ii1-line-card__love-pop" aria-hidden>{Ico.heart(true)}</span>}
      {gc && !inChain && <ChainByline chain={gc} />}
      <header className="ii1-line-card__head">
        <button type="button" className="ii1-line-card__profile" disabled={!line.username} onClick={(e) => { e.stopPropagation(); if (line.username) env.onProfile?.(line.username); }} aria-label={line.name + ", view Line profile"}>
          <Avatar src={line.avatarUrl} name={line.name} />
          <span className="ii1-line-card__identity">
            <span className="ii1-line-card__name-row"><strong className="ii1-line-card__name">{!card && !line.imageUrl ? line.name : cuteLineName(line)}</strong>{line.verified ? <TimeMachineMark variant="dial" title="Verified" /> : null}</span>
            <span className="ii1-line-card__meta-row">{line.username && !line.seeded ? <span className="ii1-line-card__handle">@{line.username}</span> : null}<time className="ii1-line-card__time" dateTime={line.createdAt}>{feedTime(line.createdAt, now)}</time>{ig?.followers ? <span className="ii1-line-card__ig-followers" title={"Instagram followers on " + (ig.fetchedAt || "")}>{fmtCount(ig.followers)} followers</span> : null}</span>
          </span>
        </button>
        <span className="ii1-line-card__badges">
          {line.forkFromId && <span className="ii1-line-card__fork-badge">Fork</span>}
          {inChain && line.isAddon && <span className="ii1-line-card__addon-badge">Line</span>}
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
      {gc && !inChain && <ChainStrip chain={gc} busy={gcBusy} onRequest={() => void requestJoin()} onCancel={() => void cancelRequest()} onReview={() => setReqOpen(true)} onOpen={() => setGcPage(true)} />}
      {!inChain && !detailOpen && line.worlds?.lines?.length ? <ContLines lines={worldCont(line)} env={env} showAll /> : null}
      {isActive(line) && !inChain && (
        <Rail eng={eng} sealCount={eng.seals} sealVerb={addonMode ? "Add to line" : "Seal"} kind={kind}
          onLove={() => void toggle("like")} onOmg={() => void toggle("omg")} onRepost={() => void toggle("repost")} onSave={() => void toggle("save")}
          onQuote={() => { if (!env.token) { env.signIn(); return; } setQuoteOpen((v) => !v); setReplyOpen(false); setForkOpen(false); }}
          onSeal={openSeal} onSend={() => openShare(lineShareTarget(line, env))} slots={engSlots} invite={INVITE_LABEL[kind]} igLikes={engSlots.includes("love") ? ig?.postLikes ?? 0 : 0} igComments={engSlots.includes("reply") ? ig?.postComments ?? 0 : 0} originCount={engSlots.includes("love") ? null : ig?.postLikes ?? null}
          hint={hintOn ? <button type="button" className="ii1-eng-hint" aria-live="polite" onClick={(e) => { e.stopPropagation(); dismissHint(); }}>{hintLabels(kind, card, engOn.preview, facesN > 0).join(" · ")}</button> : null} onInvite={() => setPeople({ mode: "invite", going: null })}
          extra={planIds.length && tapId && !inChain ? <CardActions key={tapKey} chainMember={gc && gc.isMember && gc.status === "open" ? gc : null} onLeaveChain={leaveChain} line={line} card={card} env={env} onWatch={() => setWatchOpen(true)} plan={planIds} tapId={tapId} kind={kind} onFaces={setFacesN} onGoing={(g) => setPeople({ mode: "going", going: g })} /> : null}
          origin={line.seeded || line.external || line.permalink ? originOf(line) : null} onLines={openLines} lineCount={lineCount} />
      )}
      {isOwn && !inChain && !detailOpen && <footer className="ii1-line-card__archive"><button type="button" className="ii1-line-card__action ii1-line-card__action--muted" onClick={() => void del()}>Delete</button></footer>}
      {!inChain && detailOpen && <ContLines lines={cont} env={env} showAll />}
      {quoteOpen && <div className="ii1-line-card__reply-compose"><DropBubble env={env} mode={{ quote: line }} anchor={railAnchor('[aria-label="Repost options"]')} onInsert={() => { onChanged?.(); env.flash("Quoted"); }} onClose={() => setQuoteOpen(false)} /></div>}
      {replyOpen && <div className="ii1-line-card__reply-compose ii1-line-card__reply-compose--seal"><DropBubble env={env} mode={{ reply: line, addon: addonMode || undefined }} anchor={railAnchor('[aria-label="Seal"], [aria-label="Add to line"]')} onInsert={() => { setChainOpen(true); setEng((e) => ({ ...e, seals: e.seals + 1 })); void loadChain(); onChanged?.(); }} onClose={() => setReplyOpen(false)} /></div>}
      {forkOpen && <div className="ii1-line-card__reply-compose ii1-line-card__reply-compose--fork"><DropBubble env={env} mode={{ fork: line }} anchor={(b: HTMLElement) => b.closest(".ii1-line-detail")?.querySelector<HTMLElement>(".ii1-line-detail__fork") ?? null} onInsert={() => { onChanged?.(); env.flash("Forked to your Ladder"); }} onClose={() => setForkOpen(false)} /></div>}
      {!inChain && detailOpen && (
        <div className="ii1-line-card__chain ii1-line-seal-timeline" aria-label="Chain">
          {sealN > 0 && !detailOpen && <button type="button" className="ii1-line-card__chain-toggle" onClick={() => { const n = !chainOpen; setChainOpen(n); if (n && replies.length === 0) void loadChain(); }}>{chainOpen ? "Hide" : "Show"} {sealN === 1 ? "1 seal" : sealN + " seals"}</button>}
          {detailOpen && <p className="ii1-line-card__chain-title">Chain{sealN > 0 ? " · " + (sealN === 1 ? "1 seal" : sealN + " seals") : ""}</p>}
          {chainOpen && <>
            {loading && <p className="ii1-line-card__chain-hint">Loading chain…</p>}
            {!loading && sealsOnly.length === 0 && <p className="ii1-line-card__chain-hint">{isOwn ? "No add-ons yet." : "No seals yet. Seal to start the conversation."}</p>}
            <ul className="ii1-line-card__chain-list">{sealsOnly.map((r) => <li key={r.id} className={"ii1-line-seal-timeline__node" + (r.isAddon ? " is-addon" : "")}><span className="ii1-line-seal-timeline__dot" aria-hidden /><span className="ii1-line-seal-timeline__time">{feedTime(r.createdAt)}</span><LineCard line={r} env={env} inChain rootAuthorId={line.userId} onChanged={() => void loadChain()} /></li>)}</ul>
          </>}
        </div>
      )}
      {people && createPortal(<PeopleSheet mode={people.mode} kind={kind} line={line} link={inviteLink} tapId={tapId} going={people.going} env={env} onClose={() => setPeople(null)} onInvite={() => setPeople({ mode: "invite", going: null })} onStartChain={(kind === "event" || kind === "outing") && tapId && !line.chain?.isCreator ? () => { setPeople(null); setStartOpen(true); } : undefined} />, document.body)}
      {startOpen && tapId && createPortal(<StartChainSheet env={env} eventId={tapId} postId={line.id} title={(card?.title || line.body).slice(0, 80)} when={[whenLabel(card?.startsAt ?? null), card?.place].filter(Boolean).join(" · ")} image={line.imageUrl} onClose={() => setStartOpen(false)} onStarted={(c) => { setGc(c); onChanged?.(); }} />, document.body)}
      {gc && gcPage && createPortal(<ChainPage env={env} chain={gc} title={(card?.title || line.body).slice(0, 80)} busy={gcBusy} onRequest={() => void requestJoin()} onCancel={() => void cancelRequest()} onReview={() => { setGcPage(false); setReqOpen(true); }} onChanged={setGc} onClose={() => setGcPage(false)} />, document.body)}
      {gc && reqOpen && createPortal(<RequestsSheet env={env} chain={gc} onClose={() => setReqOpen(false)} onChanged={setGc} />, document.body)}
      {watchOpen && card?.video && <WatchRoom line={line} card={card} env={env} onClose={() => setWatchOpen(false)} onChain={() => { setWatchOpen(false); setChainOpen(true); if (replies.length === 0) void loadChain(); }} />}
    </>
  );
  return (
    <>
      <article ref={art} className={"ii1-line-card" + (card && !inChain ? " is-seed" : "") + (!card && !line.imageUrl ? " is-text" : "") + (line.seeded && inChain ? " is-seed-thread" : "") + (isActive(line) ? "" : " is-inactive") + (inChain ? " is-in-chain" : "") + (detailOpen ? " is-detail-open" : "")} id={!inChain && !openLinesOnMount ? "ii1-line-" + line.id : undefined} style={line.tint ? ({ "--tint": line.tint, "--tone": line.tone || line.tint } as import("react").CSSProperties) : undefined}
        onPointerUp={onCardTap}>
        {detailOpen ? <p className="ii1-line-card__detail-placeholder" aria-hidden>Open in detail…</p> : inner}
      </article>
      {detailOpen && createPortal(
        <div className="ii1-line-detail" role="dialog" aria-modal="true" aria-label="Lines"><div className="ii1-line-detail__panel">
          <header className="ii1-line-detail__bar"><button type="button" className="ii1-line-detail__back" onClick={() => setDetailOpen(false)}>Back</button><span className="ii1-line-detail__title">Lines</span><ShareIconButton label="Share this Line" onClick={() => openShare(lineShareTarget(line, env))} /><button type="button" className="ii1-line-detail__fork" onClick={() => { if (!env.token) { env.signIn(); return; } setForkOpen((v) => !v); setReplyOpen(false); setQuoteOpen(false); }}>Fork</button></header>
          <div className="ii1-line-detail__scroll"><article className={"ii1-line-card is-detail" + (isActive(line) ? "" : " is-inactive")}>{inner}</article></div>
        </div></div>,
        art.current?.closest(".ii1-line-surface") || document.body)}
    </>
  );
}

/* ------------------------------------------------------------ feeds */
type Tip = "all" | "following";
type PTab = "posts" | "replies" | "reposts";
/* Your own just-dropped Lines: shown at the top of Ladder and Yours right away (optimistic), then swapped for the
   server copy once it comes back, and kept on top for a while like Instagram does for the person who posted. */
const FRESH_TTL = 10 * 60 * 1000;
const freshDrops: { line: NLine; at: number }[] = [];
let lastDrop: { id: string; at: number } | null = null;
export function rememberDrop(line: NLine) {
  if (line.parentId || line.isAddon) return;
  const i = freshDrops.findIndex((f) => f.line.id === line.id); if (i >= 0) freshDrops.splice(i, 1);
  freshDrops.unshift({ line, at: Date.now() }); lastDrop = { id: line.id, at: Date.now() };
}
function withFresh(lines: NLine[], who: string | null): NLine[] {
  const now = Date.now();
  for (let i = freshDrops.length - 1; i >= 0; i--) if (now - freshDrops[i].at > FRESH_TTL) freshDrops.splice(i, 1);
  const mine = freshDrops.filter((f) => !who || f.line.username === who).map((f) => lines.find((l) => l.id === f.line.id) || f.line);
  if (!mine.length) return lines;
  const ids = new Set(mine.map((l) => l.id));
  return [...mine, ...lines.filter((l) => !ids.has(l.id))];
}
/* One "drop" composer for the whole Line: a soft grey speech bubble whose tail points at what opened it (the pen on Yours,
   your avatar on the Ladder, the Seal / Fork / Repost button on a card). On drop the bubble shrinks into a water drop at its
   tail, the drop falls (ease-in, slight stretch) and splashes where landY says, then onInsert gets the new line while the
   bubble's space closes up. Timing ~1.2s: 0-0.3s shrink, 0.16-0.68s fall, ~0.66s splash, 0.9s insert, 1.24s closed.
   prefers-reduced-motion skips the fall and just fades. */
export function DropBubble({ env, anchor, landY, onInsert, onClose, onDismiss, mode, placeholder, className = "" }: {
  env: LineEnv; anchor: (bubble: HTMLElement) => HTMLElement | null; landY?: (bubble: HTMLElement) => number | null;
  onInsert: (l: NLine) => void; onClose: () => void; onDismiss?: () => void; mode?: CompMode; placeholder?: string; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tailX, setTailX] = useState<number | null>(null);
  const [morph, setMorph] = useState<number | null>(null); const [collapsing, setCollapsing] = useState(false);
  const [fall, setFall] = useState<{ x: number; y0: number; dy: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => { const b = ref.current; if (!b) return; const a = anchor(b); const br = b.getBoundingClientRect(); if (!a) { setTailX(null); return; } const ar = a.getBoundingClientRect(); setTailX(Math.max(22, Math.min(br.width - 22, ar.left + ar.width / 2 - br.left))); };
    place(); const t = window.setTimeout(place, 250); window.addEventListener("resize", place); return () => { window.clearTimeout(t); window.removeEventListener("resize", place); };
  }, [anchor]);
  const dropped = (line: NLine) => {
    rememberDrop(line);
    const b = ref.current;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!b) { onClose(); onInsert(line); return; }
    const br = b.getBoundingClientRect();
    if (reduce) { setMorph(br.height); window.setTimeout(() => { onInsert(line); onClose(); }, 200); return; }
    const x = br.left + (tailX ?? br.width / 2), y0 = br.top + br.height / 2;
    const y1 = (landY ? landY(b) : null) ?? br.bottom + 26;
    setMorph(br.height); setFall({ x, y0, dy: Math.max(60, y1 - y0) });
    window.setTimeout(() => { setCollapsing(true); onInsert(line); }, 900);
    window.setTimeout(() => setFall(null), 1000);
    window.setTimeout(onClose, 1240);
  };
  return (
    <div ref={ref} className={"ii1-drop-bubble" + (className ? " " + className : "") + (morph != null ? " is-morphing" : "") + (collapsing ? " is-collapsing" : "")}
      style={{ ...(tailX != null ? { "--tail-x": tailX + "px" } : {}), ...(morph != null ? { "--bh": morph + "px" } : {}) } as React.CSSProperties}>
      {onDismiss && morph == null && <button type="button" className="ii1-drop-bubble__close" aria-label="Close" onClick={onDismiss}>×</button>}
      <Compose env={env} variant="inline" keepOnDone mode={mode} placeholder={placeholder} onDone={dropped} />
      {fall && typeof document !== "undefined" && createPortal(<div className={"ii1-drop-fall"} aria-hidden style={{ "--x": fall.x + "px", "--y0": fall.y0 + "px", "--dy": fall.dy + "px" } as React.CSSProperties}><span className="ii1-drop-fall__drop">{Ico.drop}</span><span className="ii1-drop-fall__ripple" /><span className="ii1-drop-fall__ripple is-2" /></div>, document.body)}
    </div>
  );
}
const isFreshDrop = (id: string) => Boolean(lastDrop && lastDrop.id === id && Date.now() - lastDrop.at < 4000);

export function LineFeed({ env, scope, handle, active = true, focusId, refreshKey = 0, composeOpen = false, onComposeClose }: { env: LineEnv; scope: "feed" | "mine"; handle?: string | null; active?: boolean; focusId?: string | null; refreshKey?: number; composeOpen?: boolean; onComposeClose?: () => void }) {
  const [lines, setLines] = useState<NLine[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip>(() => { try { return localStorage.getItem("fs_ladder_tip") === "following" ? "following" : "all"; } catch { return "all"; } });
  const [pending, setPending] = useState<NLine[]>([]);
  const [tab, setTab] = useState<PTab>("posts");
  const [reposts, setReposts] = useState<NLine[]>([]);
  const [prof, setProf] = useState<{ name: string; username: string; avatarUrl: string | null; followers: number; following: number; iFollow: boolean; isYou: boolean; verified?: boolean } | null>(null);
  const [penOpen, setPenOpen] = useState(false);
  const [share, setShare] = useState("");
  const [tick, setTick] = useState(0);
  const feedRef = useRef<HTMLDivElement>(null); const penRef = useRef<HTMLButtonElement>(null); 
  const [freshId, setFreshId] = useState<string | null>(null);
  /* Instagram-style: your new line shows at the top straight away (optimistic), then the server copy replaces it. */
  const insertFresh = (line: NLine) => { if (profileModeRef.current) setTab("posts"); setLines((ls) => [line, ...ls.filter((x) => x.id !== line.id)]); setFreshId(line.id); window.setTimeout(() => setFreshId(null), 1300); window.setTimeout(() => setTick((t) => t + 1), 1600); };
  const profileModeRef = useRef(scope === "mine"); profileModeRef.current = scope === "mine";
  const penAnchor = useCallback(() => penRef.current, []);
  /* Drop a Line send: the text folds into the drop button (0-0.22s), a water drop rises from there to the top of the feed
     (0.1-0.66s, stretched), splashes, the sheet slides away (0.18-0.46s), and the new line lands first (0.66s). */
  const [leaving, setLeaving] = useState(false);
  const [rise, setRise] = useState<{ x: number; y0: number; dy: number } | null>(null);
  const sheetDone = (l: NLine) => {
    rememberDrop(l);
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const btn = document.querySelector<HTMLElement>(".ii1-drop-bar__send");
    const list = feedRef.current?.querySelector<HTMLElement>(".ii1-line-feed__list");
    setLeaving(true);
    if (reduce || !btn) { window.setTimeout(() => { onComposeClose?.(); setLeaving(false); insertFresh(l); }, 200); return; }
    const b = btn.getBoundingClientRect(); const x = b.left + b.width / 2, y0 = b.top + b.height / 2;
    const land = Math.max(72, (list?.getBoundingClientRect().top ?? 90) + 8);
    setRise({ x, y0, dy: Math.min(-80, land - y0) });
    window.setTimeout(() => { onComposeClose?.(); setLeaving(false); }, 460);
    window.setTimeout(() => insertFresh(l), 660);
    window.setTimeout(() => setRise(null), 1150);
  };
  const tabsLand = useCallback(() => { const t = feedRef.current?.querySelector<HTMLElement>(".ii1-line-yours__tabs"); return t ? t.getBoundingClientRect().bottom - 14 : null; }, []);
  const newest = useRef<string>("");
  const anchorRef = useRef<{ id: string; top: number } | null>(null);
  useLayoutEffect(() => { const a = anchorRef.current; if (!a) return; anchorRef.current = null; if (window.scrollY < 40) return; const el = document.getElementById(a.id); if (!el) return; const d = el.getBoundingClientRect().top - a.top; if (Math.abs(d) > 1) window.scrollBy(0, d); }, [lines]);
  const peer = scope === "mine" && handle ? handle : null;
  const meHandle = env.me?.username || null;
  const profileMode = scope === "mine";
  const target = peer || meHandle;
  /* Ladder paging: the seed fixes the order for this visit (sessionStorage), nextCursor is where page 2, 3 ... start. */
  const seedRef = useRef<number>(0);
  if (!seedRef.current) { let s0 = 0; try { s0 = Number(sessionStorage.getItem("fs_ladder_seed")) || 0; } catch {} seedRef.current = s0 || newSeed(); try { sessionStorage.setItem("fs_ladder_seed", String(seedRef.current)); } catch {} }
  const nextCursor = useRef<number | null>(null);
  const shownCount = useRef(0);
  const [moreLeft, setMoreLeft] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const moreBusy = useRef(false);
  const sentinelRef = useRef<HTMLLIElement>(null);
  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      if (scope === "mine") {
        if (!target) { setLines([]); setProf(null); setLoading(false); return; }
        const r = await env.api<{ user: { name: string; username: string; avatarUrl: string | null; followers: number; following: number; iFollow: boolean; isYou: boolean; verified?: boolean }; lines: NLine[] }>("/api/users/" + encodeURIComponent(target), { token: env.token });
        setProf(r.user); setLines(r.user.isYou ? withFresh(r.lines, r.user.username) : r.lines);
        const rp = await env.api<{ lines: NLine[] }>("/api/line?view=reposts&handle=" + encodeURIComponent(target), { token: env.token }).catch(() => ({ lines: [] as NLine[] }));
        setReposts(rp.lines);
      } else {
        /* Pages of about 20. A reload after a love or a drop keeps the same seed and refetches what is already on screen (up to 100),
           so the order and the scroll position hold; a pull-to-refresh (fresh) starts over with a new seed. */
        if (fresh) { seedRef.current = newSeed(); try { sessionStorage.setItem("fs_ladder_seed", String(seedRef.current)); } catch {} }
        const span = fresh ? LADDER_PAGE : Math.min(100, Math.max(LADDER_PAGE, shownCount.current));
        const r = await env.api<LadderPage<NLine>>(ladderUrl({ limit: span, seed: seedRef.current, following: tip === "following" }), { token: env.token });
        if (!fresh) { const f = document.querySelector<HTMLElement>(".ii1-line-feed__item"); anchorRef.current = f ? { id: f.id, top: f.getBoundingClientRect().top } : null; }
        const page = mergePage<NLine>([], r.lines);
        setLines(env.me?.username ? withFresh(page, env.me.username) : page); newest.current = page[0]?.createdAt || new Date().toISOString(); setPending([]);
        nextCursor.current = r.nextCursor ?? null; setMoreLeft(r.nextCursor != null);
      }
    } catch (x) { setError((x as Error).message); setLines([]); }
    setLoading(false);
  }, [env, scope, target, tip]);
  useEffect(() => { void load(); }, [load, refreshKey, env.token, tick]);
  shownCount.current = lines.length;
  /* Next page: same seed, from nextCursor; anything already on screen is skipped. */
  const loadMore = useCallback(async () => {
    if (scope !== "feed" || moreBusy.current || nextCursor.current == null) return;
    moreBusy.current = true; setLoadingMore(true);
    try {
      const r = await env.api<LadderPage<NLine>>(ladderUrl({ cursor: nextCursor.current, seed: seedRef.current, following: tip === "following" }), { token: env.token });
      setLines((ls) => mergePage(ls, r.lines));
      nextCursor.current = r.nextCursor ?? null; setMoreLeft(r.nextCursor != null);
    } catch { /* the sentinel tries again when it comes back into view */ }
    moreBusy.current = false; setLoadingMore(false);
  }, [env, scope, tip]);
  /* Infinite scroll: a sentinel after the last card starts the next page about two cards before the end. */
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || scope !== "feed" || !moreLeft || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) void loadMore(); }, { rootMargin: PREFETCH_MARGIN });
    io.observe(el);
    return () => io.disconnect();
  }, [scope, moreLeft, loadMore, lines.length]);
  /* Pull-to-refresh at the top of the Ladder: pull down past the trigger and let go for a fresh mix (new seed, page 1). */
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullRef = useRef({ y0: -1, d: 0 });
  const refresh = useCallback(async () => {
    setRefreshing(true); setPull(PULL_TRIGGER * 0.75);
    await load(true);
    window.scrollTo({ top: 0 });
    setRefreshing(false); setPull(0);
  }, [load]);
  useEffect(() => {
    if (scope !== "feed" || !active) return;
    const start = (e: TouchEvent) => { pullRef.current = { y0: window.scrollY <= 0 && e.touches.length === 1 && !document.body.style.overflow ? e.touches[0].clientY : -1, d: 0 }; };
    const move = (e: TouchEvent) => { const p = pullRef.current; if (p.y0 < 0 || refreshingRef.current) return; if (window.scrollY > 0) { p.y0 = -1; setPull(0); return; } p.d = pullDistance(e.touches[0].clientY - p.y0); setPull(p.d); };
    const end = () => { const p = pullRef.current; if (p.y0 < 0) return; pullRef.current = { y0: -1, d: 0 }; if (p.d >= PULL_TRIGGER) void refresh(); else setPull(0); };
    window.addEventListener("touchstart", start, { passive: true }); window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end); window.addEventListener("touchcancel", end);
    return () => { window.removeEventListener("touchstart", start); window.removeEventListener("touchmove", move); window.removeEventListener("touchend", end); window.removeEventListener("touchcancel", end); };
  }, [scope, active, refresh]);
  const refreshingRef = useRef(false); refreshingRef.current = refreshing;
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
    if (tab === "replies") return lines.filter((l) => l.parentId && !l.isAddon);
    if (tab === "reposts") return reposts;
    return lines.filter((l) => !l.parentId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }, [lines, reposts, tab, profileMode]);
  useEffect(() => {
    if (profileMode || scope !== "feed") return;
    setPageItems("line", shown.filter((l) => l.world === "all" && !l.parentId && !(l.expiresAt && Date.parse(l.expiresAt) < Date.now())).slice(0, 12).map((l) => ({ imageUrl: l.imageUrl || null, label: (displayBody(l) || l.body).slice(0, 140), sub: l.username ? "@" + l.username : l.name })));
  }, [shown, profileMode, scope]);
  const follow = async () => { if (!env.token) { env.signIn(); return; } if (!prof) return; try { const r = await env.api<{ following: boolean; followers: number }>("/api/users/" + prof.username + "/follow", { method: "POST", token: env.token }); setProf({ ...prof, iFollow: r.following, followers: r.followers }); env.flash(r.following ? "Following " + (lineName(prof.name) || "them") : "Unfollowed"); } catch (x) { env.flash((x as Error).message); } };
  const shareProfile = () => { if (!prof) return; openShare({ kind: "profile", url: shareProfileUrl(env.site, prof.username, env.me?.username), name: prof.name, handle: prof.username, bio: null, avatarUrl: prof.avatarUrl }); };
  const emptyHint = profileMode ? (tab === "replies" ? "No replies yet." : tab === "reposts" ? "No reposts yet." : "No posts yet. Drop a Line.") : tip === "following" ? "Nothing from people you follow yet. Follow people in Pine to fill this." : "No Lines yet. Drop the first one.";
  const isYou = Boolean(prof?.isYou);
  return (
    <div ref={feedRef} className={"ii1-line-feed" + (profileMode ? " ii1-line-feed--ladder-yours" : " ii1-line-feed--public") + (rise ? " is-dropping" : "")} aria-label={profileMode ? "Line profile" : "Line feed"}>
      {profileMode && (
        <header className="ii1-line-yours">
          {!target ? <div className="ii1-line-feed__hint"><p>Sign in to see Yours: your Lines, replies and reposts.</p><button type="button" className="ii1-profile__btn ii1-profile__btn--primary" onClick={env.signIn}>Sign in</button></div> : (
            <div className="ii1-line-yours__drop-zone">
              <div className="ii1-line-yours__identity"><div className="ii1-line-yours__profile-link" aria-label="Line profile">
                <span className={"ii1-line-yours__avatar" + (prof?.avatarUrl ? "" : " is-fallback")} aria-hidden><img src={prof?.avatarUrl || lineFallbackAv()} alt="" /></span>
                <div className="ii1-line-yours__who"><p className="ii1-line-yours__handle">@{prof?.username || target}</p><p className="ii1-line-yours__name-row"><span className="ii1-line-yours__name">{cuteLineName({ name: prof?.name || target, username: prof?.username || target })}</span>{prof?.verified ? <TimeMachineMark title="Verified" /> : null}</p></div>
              </div></div>
              <ul className="ii1-line-yours__stats" aria-label="Followers and following">
                <li><span className="ii1-line-yours__stat-link"><strong>{prof?.followers ?? 0}</strong><span>Followers</span></span></li>
                <li><span className="ii1-line-yours__stat-link"><strong>{prof?.following ?? 0}</strong><span>Following</span></span></li>
              </ul>
              <div className="ii1-line-yours__actions">
                <button type="button" className="ii1-line-yours__icon-btn" aria-label="Share Line profile" title="Share Line profile" onClick={() => void shareProfile()}>{Ico.share}</button>
                {isYou && <button ref={penRef} type="button" className={"ii1-line-yours__icon-btn ii1-line-yours__icon-btn--primary" + (penOpen ? " is-on" : "")} aria-label="Drop a Line" aria-expanded={penOpen} title="Drop a Line" onClick={() => setPenOpen((v) => !v)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}
                {prof && !isYou && <button type="button" className="ii1-line-yours__icon-btn ii1-line-yours__icon-btn--primary" style={{ width: "auto", padding: "0 0.9rem", fontWeight: 700, fontSize: "0.82rem" }} onClick={() => void follow()}>{prof.iFollow ? "Following" : "Follow"}</button>}
                {prof && <ProfileMenu username={prof.username} api={env.api} flash={env.flash} />}
              </div>
              {share && <p className="ii1-line-yours__share-msg" role="status">{share}</p>}
              {isYou && penOpen && <DropBubble env={env} className="ii1-line-yours__compose" anchor={penAnchor} landY={tabsLand} onInsert={insertFresh} onClose={() => setPenOpen(false)} />}
            </div>
          )}
          <nav className="ii1-line-yours__tabs" aria-label="Line profile tabs">
            {(["posts", "replies", "reposts"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={"ii1-line-yours__tab" + (tab === t ? " is-on" : "")} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
          </nav>
        </header>
      )}
      {scope === "feed" && (pull > 0 || refreshing) && <div className={"ii1-line-feed__ptr" + (refreshing ? " is-refreshing" : pull >= PULL_TRIGGER ? " is-armed" : "")} style={{ height: Math.round(pull) + "px" }} role="status" aria-label={refreshing ? "Refreshing the Ladder" : "Pull to refresh"}><span className="ii1-line-feed__ptr-ring" style={{ transform: "rotate(" + Math.round(pull * 4) + "deg)", opacity: Math.min(1, pull / PULL_TRIGGER) }} /></div>}
      {scope === "feed" && (
        <div className="ii1-line-feed__tip-bar" role="group" aria-label="New Lines tip">
          <button type="button" className={"ii1-line-feed__tip-scope" + (tip === "all" ? " is-on" : "")} aria-pressed={tip === "all"} onClick={() => setTipP("all")}>All</button>
          <button type="button" className={"ii1-line-feed__tip-scope" + (tip === "following" ? " is-on" : "")} aria-pressed={tip === "following"} onClick={() => setTipP("following")}>Following</button>
          <ShareIconButton label="Share the Line" onClick={() => sharePage("line", env.site, env.me?.username)} />
          {pending.length > 0 && <button type="button" className="ii1-line-feed__new-pill" onClick={() => { setLines((l) => [...pending, ...l]); newest.current = pending[0].createdAt; setPending([]); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{pending.length <= 1 ? "New Lines" : pending.length + " new Lines"}{tip === "following" ? " · Following" : ""}</button>}
        </div>
      )}
      {scope === "feed" && composeOpen && env.token && <Compose env={env} variant="bar" keepOnDone leaving={leaving} onClose={() => onComposeClose?.()} onDone={sheetDone} />}
      {rise && typeof document !== "undefined" && createPortal(<div className="ii1-drop-fall is-rise" aria-hidden style={{ "--x": rise.x + "px", "--y0": rise.y0 + "px", "--dy": rise.dy + "px" } as React.CSSProperties}><span className="ii1-drop-fall__drop">{Ico.drop}</span><span className="ii1-drop-fall__ripple" /><span className="ii1-drop-fall__ripple is-2" /></div>, document.body)}
      {loading && lines.length === 0 && <p className="ii1-line-feed__hint">Loading…</p>}
      {error && <p className="ii1-line-feed__error" role="alert">{error}</p>}
      {!loading && !error && shown.length === 0 && (target || !profileMode) && <p className="ii1-line-feed__hint">{emptyHint}</p>}
      <ul className="ii1-line-feed__list">
        {shown.map((l) => <li key={l.id} id={"ii1-line-" + l.id} className={"ii1-line-feed__item" + (focusId === l.id ? " is-focused" : "") + (freshId === l.id || isFreshDrop(l.id) ? " is-fresh-drop" : "")}><LineCard line={l} env={env} detailEnabled onChanged={() => setTick((t) => t + 1)} onDeleted={(id) => setLines((x) => x.filter((y) => y.id !== id))} /></li>)}
        {scope === "feed" && moreLeft && <li ref={sentinelRef} className="ii1-line-feed__more" aria-hidden={!loadingMore}>{loadingMore && <span className="ii1-line-feed__ptr-ring is-spinning" />}</li>}
      </ul>
    </div>
  );
}

/* Worlds pills: Sports (live scores + top performers + recaps), Sport trending, Entertainment gossip, Explore (college + world
   news), then the community's own Trending and Pills. World pills read /api/line/worlds/feed (verified sources only,
   worker/line-worlds.mjs); each pill keeps what it loaded, so switching back is instant. */
function ScoreTile({ s }: { s: Score }) {
  const row = (t: Score["home"], other: Score["home"]) => (
    <span className={"ii1-worlds-score__team" + (s.state === "post" && t.winner ? " is-win" : "") + (s.state === "post" && !t.winner && other.winner ? " is-loss" : "")}>
      <span className="ii1-worlds-score__logo">{t.logo ? <img src={t.logo} alt="" loading="lazy" /> : null}</span>
      <span className="ii1-worlds-score__abbr">{t.abbr.toLowerCase()}</span>
      {showScore(s, t) ? <span className="ii1-worlds-score__pts">{t.score}</span> : null}
    </span>
  );
  const body = <>
    <span className="ii1-worlds-score__top"><span className="ii1-worlds-score__league">{s.leagueLabel.toLowerCase()}</span><span className={"ii1-worlds-score__state" + (s.state === "in" ? " is-live" : "")}>{scoreStatus(s)}</span></span>
    {row(s.away, s.home)}{row(s.home, s.away)}
    {s.note ? <span className="ii1-worlds-score__note">{s.note.toLowerCase()}</span> : null}
  </>;
  return s.url ? <a className="ii1-worlds-score" href={s.url} target="_blank" rel="noopener noreferrer" data-state={s.state}>{body}</a> : <span className="ii1-worlds-score" data-state={s.state}>{body}</span>;
}
function PlayerChip({ p, mode }: { p: Player; mode: "game" | "trend" }) {
  const sub = mode === "game" ? p.stat : (p.stories || 0) + (p.stories === 1 ? " story" : " stories") + " · " + p.leagueLabel.toLowerCase();
  const under = mode === "game" ? p.game : null;
  const inner = <>
    <span className={"ii1-msgs__avatar ii1-worlds-player__av" + (p.headshot ? "" : " is-fallback")} aria-hidden><img src={p.headshot || lineFallbackAv()} alt="" loading="lazy" onError={(e) => { e.currentTarget.src = lineFallbackAv(); e.currentTarget.parentElement?.classList.add("is-fallback"); }} /></span>
    <span className="ii1-worlds-player__name">{p.name.toLowerCase()}</span>
    {sub ? <span className="ii1-worlds-player__stat">{sub}</span> : null}
    {under ? <span className="ii1-worlds-player__game">{under}</span> : null}
  </>;
  return <li className="ii1-worlds-player">{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer">{inner}</a> : <span>{inner}</span>}</li>;
}
/* Business: one job opening on the employer's own board, and one startup program checked on its official page. Both open the source. */
function JobTile({ j }: { j: Job }) {
  return <a className="ii1-worlds-job" href={j.url} target="_blank" rel="noopener noreferrer" data-cat={j.category}>
    <span className="ii1-worlds-score__top"><span className="ii1-worlds-score__league">{j.category}</span><span className="ii1-worlds-score__state">{postedAgo(j.postedAt)}</span></span>
    <span className="ii1-worlds-job__title">{j.title}</span>
    <span className="ii1-worlds-job__co">{j.company.toLowerCase()}</span>
    {j.place ? <span className="ii1-worlds-job__place">{j.place.toLowerCase()}</span> : null}
  </a>;
}
function OppTile({ o }: { o: Opp }) {
  return <a className="ii1-worlds-job is-opp" href={o.url} target="_blank" rel="noopener noreferrer" data-kind={o.kind}>
    <span className="ii1-worlds-score__top"><span className="ii1-worlds-score__league">{o.place.toLowerCase()}</span></span>
    <span className="ii1-worlds-job__title">{o.org.toLowerCase()} · {o.program.toLowerCase()}</span>
    <span className="ii1-worlds-job__when">{o.when}</span>
    <span className="ii1-worlds-job__place">{o.detail}</span>
  </a>;
}
function Chips<T extends string>({ items, on, pick, label, counts }: { items: readonly (readonly [T, string])[]; on: T; pick: (v: T) => void; label: string; counts?: Partial<Record<T, number>> }) {
  return <div className="ii1-worlds__chips" role="tablist" aria-label={label}>
    {items.filter(([id]) => !counts || id === ("all" as T) || (counts[id] || 0) > 0).map(([id, l]) => <button key={id} type="button" role="tab" data-chip={id} aria-selected={on === id} className={"ii1-worlds__chip" + (on === id ? " is-on" : "")} onClick={() => pick(id)}>{l}{counts && id !== ("all" as T) ? <span className="ii1-worlds__chip-n">{counts[id]}</span> : null}</button>)}
  </div>;
}
export function WorldsFeed({ env, refreshKey = 0 }: { env: LineEnv; refreshKey?: number }) {
  const [lines, setLines] = useState<NLine[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(""); const [dq, setDq] = useState(""); const [found, setFound] = useState<NLine[]>([]); const [searching, setSearching] = useState(false);
  const [mode, setMode] = useState<WorldsMode>("sports");
  const [openPill, setOpenPill] = useState<string | null>(null);
  const [feeds, setFeeds] = useState<Partial<Record<WorldsMode, WorldFeed<NLine>>>>({});
  const [feedErr, setFeedErr] = useState<Partial<Record<WorldsMode, string>>>({});
  const [jobCat, setJobCat] = useState<"all" | JobCat>("all");
  const [region, setRegion] = useState<"all" | Region>("all");
  const load = useCallback(async () => { setLoading(true); setError(null); try { const r = await env.api<{ lines: NLine[] }>("/api/line?scope=all&limit=100", { token: env.token }); setLines(r.lines); } catch (x) { setError((x as Error).message); } setLoading(false); }, [env]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  const loadWorld = useCallback(async (m: WorldsMode, force = false) => {
    const path = worldPath(m); if (!path) return;
    if (!force && feeds[m]) return;
    try { const r = await env.api<WorldFeed<NLine>>(path, { token: env.token }); setFeeds((f) => ({ ...f, [m]: r })); setFeedErr((e) => ({ ...e, [m]: undefined })); }
    catch (x) { setFeedErr((e) => ({ ...e, [m]: (x as Error).message })); }
  }, [env, feeds]);
  useEffect(() => { void loadWorld(mode); }, [mode, loadWorld]);
  useEffect(() => { if (refreshKey) { setFeeds({}); } }, [refreshKey]);
  // Scores move: the Sports pill refreshes every minute while it is open.
  useEffect(() => { if (mode !== "sports") return; const t = window.setInterval(() => void loadWorld("sports", true), 60000); return () => window.clearInterval(t); }, [mode, loadWorld]);
  useEffect(() => { const t = window.setTimeout(() => setDq(query.trim()), 280); return () => window.clearTimeout(t); }, [query]);
  useEffect(() => {
    if (!dq) { setFound([]); setSearching(false); return; }
    let on = true; setSearching(true);
    env.api<{ lines: NLine[] }>("/api/line?scope=all&limit=24&q=" + encodeURIComponent(dq), { token: env.token }).then((r) => { if (on) { setFound(r.lines); setSearching(false); } }).catch(() => { if (on) { setFound([]); setSearching(false); } });
    return () => { on = false; };
  }, [dq, env]);
  const trending = useMemo(() => byHeat(lines).slice(0, 24), [lines]);
  const pills = useMemo(() => byHeat(lines).slice(0, 48), [lines]);
  const maxHeat = useMemo(() => Math.max(1e-6, ...pills.map(heat)), [pills]);
  const weight = (l: NLine) => { const r = heat(l) / maxHeat; return r >= 0.72 ? 4 : r >= 0.42 ? 3 : r >= 0.18 ? 2 : 1; };
  const snippet = (b: string, w: number) => { const t = b.trim() || "Line"; const cap = w >= 4 ? 72 : w >= 3 ? 56 : w >= 2 ? 42 : 28; return t.length <= cap ? t : t.slice(0, cap).trimEnd() + "…"; };
  const open = openPill ? pills.find((l) => l.id === openPill) : null;
  const searchingNow = dq.length > 0; const quiet = !loading && !error && !searchingNow && lines.length === 0;
  const feed = isWorld(mode) ? feeds[mode] : undefined;
  const jobs = useMemo(() => (feed?.jobs || []).filter((j) => jobCat === "all" || j.category === jobCat), [feed, jobCat]);
  const jobCounts = useMemo(() => { const c: Partial<Record<"all" | JobCat, number>> = {}; for (const j of feed?.jobs || []) c[j.category] = (c[j.category] || 0) + 1; return c; }, [feed]);
  const regionCounts = useMemo(() => { const c: Partial<Record<"all" | Region, number>> = {}; if (mode === "explore") for (const l of feed?.lines || []) { const r = regionOfLine(l.worlds); c[r] = (c[r] || 0) + 1; } return c; }, [feed, mode]);
  const shownLines = useMemo(() => (mode === "explore" && region !== "all" ? (feed?.lines || []).filter((l) => regionOfLine(l.worlds) === region) : feed?.lines || []), [feed, mode, region]);
  const item = (l: NLine, rank?: number) => <li key={l.id} className="ii1-line-feed__item">{rank ? <p className="ii1-line-worlds__rank" aria-hidden>#{rank}</p> : null}<LineCard line={l} env={env} detailEnabled onChanged={() => void load()} /></li>;
  const pick = (m: WorldsMode) => { setMode(m); setOpenPill(null); };
  return (
    <div className="ii1-line-worlds" aria-label="Worlds" data-mode={mode}>
      <header className="ii1-line-worlds__head">
        <p className="ii1-line-worlds__tag">Scores · Sport trending · Entertainment gossip · Business · Explore · Pills</p>
        <label className="ii1-line-worlds__search"><span className="sr-only">Search Lines</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Lines" autoComplete="off" enterKeyHint="search" />
          {query && <button type="button" className="ii1-line-worlds__search-clear" aria-label="Clear search" onClick={() => setQuery("")}>Clear</button>}
        </label>
        <div className="ii1-line-worlds__modes" role="tablist" aria-label="Worlds">
          {WORLD_MODES.map(([id, label]) => <button key={id} type="button" role="tab" data-pill={id} aria-selected={mode === id} className={"ii1-line-worlds__mode" + (mode === id ? " is-on" : "")} onClick={() => pick(id)}>{label}</button>)}
        </div>
      </header>
      {searchingNow && <>{searching && <p className="ii1-line-feed__hint">Searching…</p>}{!searching && found.length === 0 && <p className="ii1-line-feed__hint">No Lines match “{dq}”.</p>}{found.length > 0 && <ul className="ii1-line-feed__list">{found.map((l) => item(l))}</ul>}</>}
      {!searchingNow && isWorld(mode) && (
        <section className="ii1-worlds" data-world={mode} aria-label={WORLD_MODES.find(([id]) => id === mode)?.[1]}>
          {!feed && !feedErr[mode] && <p className="ii1-line-feed__hint">Loading…</p>}
          {!feed && feedErr[mode] && <p className="ii1-line-feed__error" role="alert">{feedErr[mode]}</p>}
          {feed && <p className="ii1-worlds__source">{feed.live ? <span className="ii1-worlds__live-dot" aria-hidden /> : null}{WORLD_SOURCE[mode]}{freshnessLabel(feed) ? " · " + freshnessLabel(feed) : ""}</p>}
          {feed?.unavailable && <p className="ii1-line-feed__hint">The sources for this world aren’t answering right now. Pull to refresh in a minute.</p>}
          {feed && mode === "sports" && feed.scores.length > 0 && <div className="ii1-worlds__scores" role="list" aria-label="Scores">{feed.scores.map((s) => <ScoreTile key={s.id} s={s} />)}</div>}
          {feed && feed.players.length > 0 && <div className="ii1-worlds__players-wrap"><p className="ii1-worlds__label">{mode === "sports" ? "top performers" : "trending players"}</p><ul className="ii1-worlds__players">{feed.players.map((p) => <PlayerChip key={p.id} p={p} mode={mode === "sports" ? "game" : "trend"} />)}</ul></div>}
          {feed && mode === "business" && (feed.jobs || []).length > 0 && <div className="ii1-worlds__jobs-wrap">
            <p className="ii1-worlds__label">jobs around the world</p>
            <Chips items={JOB_CHIPS} on={jobCat} pick={setJobCat} label="Job fields" counts={jobCounts} />
            <div className="ii1-worlds__scores ii1-worlds__jobs" role="list" aria-label="Jobs">{jobs.map((j) => <JobTile key={j.id} j={j} />)}</div>
          </div>}
          {feed && mode === "business" && (feed.opps || []).length > 0 && <div className="ii1-worlds__jobs-wrap">
            <p className="ii1-worlds__label">startup opportunities</p>
            <div className="ii1-worlds__scores ii1-worlds__opps" role="list" aria-label="Startup opportunities">{(feed.opps || []).map((o) => <OppTile key={o.id} o={o} />)}</div>
          </div>}
          {feed && mode === "explore" && feed.lines.length > 0 && <Chips items={REGION_CHIPS} on={region} pick={setRegion} label="Campus regions" counts={regionCounts} />}
          {feed && shownLines.length > 0 && <>{mode === "sports" ? <p className="ii1-worlds__label is-list">recaps</p> : mode === "business" ? <p className="ii1-worlds__label is-list">news</p> : null}<ul className="ii1-line-feed__list">{shownLines.map((l) => item(l))}</ul></>}
        </section>
      )}
      {!searchingNow && !isWorld(mode) && <>
        {loading && lines.length === 0 && <p className="ii1-line-feed__hint">Loading…</p>}
        {error && <p className="ii1-line-feed__error" role="alert">{error}</p>}
        {quiet && <p className="ii1-line-feed__hint">Worlds is quiet. Drop a Line and Trending and Pills start filling.</p>}
        {mode === "trending" && trending.length > 0 && <ul className="ii1-line-feed__list">{trending.map((l, i) => item(l, i + 1))}</ul>}
        {mode === "pills" && !quiet && (
          <section className={"ii1-line-worlds__pills is-ready" + (open ? " has-focus" : "")} aria-label="Pills">
            <p className="ii1-line-worlds__pills-lede">Pills of text. Heat lifts the loud ones.</p>
            <ul className="ii1-line-worlds__pill-cloud">{pills.map((l, i) => { const w = weight(l); const on = openPill === l.id; return <li key={l.id} className={"ii1-line-worlds__pill-item is-w" + w + (on ? " is-open" : "")} style={{ ["--pill-i" as string]: i }}><button type="button" className={"ii1-line-worlds__pill is-w" + w + (on ? " is-on" : "")} aria-expanded={on} onClick={() => setOpenPill(on ? null : l.id)} title={l.body}><span className="ii1-line-worlds__pill-text">{snippet(l.body, w)}</span></button></li>; })}</ul>
            {open && <div className="ii1-line-worlds__pill-sheet" key={open.id}><div className="ii1-line-worlds__pill-sheet-rail" aria-hidden /><LineCard line={open} env={env} detailEnabled onChanged={() => void load()} /></div>}
          </section>
        )}
      </>}
    </div>
  );
}

/* Chains: copied from nana's Chains (Ii1ProfileMessages, direct chains). Primary = people you talk with, General = Lines you started or sealed,
   Hidden = chain requests you have not accepted yet. New chain starts a private chain with one person (not posted to the public Lines). */
type ChainFolder = "primary" | "general" | "requests";
type DirectChain = { id: string; kind: "direct"; folder: "primary" | "requests"; memberStatus: string; isCreator: boolean; peerUserId?: string; peerHandle: string; peerDisplayName: string; peerAvatarUrl: string | null; lastBody: string; lastAt: string; updatedAt: string; lastSenderId: string | null; unread: boolean };
type ChainRow = { id: string; kind: "direct" | "line"; folder: ChainFolder; name: string; handle: string | null; avatarUrl: string | null; preview: string; at: string; unread: boolean; pending: boolean; started: boolean; line?: NLine; direct?: DirectChain };
type ChainMsg = { id: string; userId: string; body: string; createdAt: string; imageUrl?: string | null; name?: string; username?: string | null };
const CHAIN_FOLDERS: [ChainFolder, string][] = [["primary", "Primary"], ["general", "General"], ["requests", "Hidden"]];
const CHAIN_HINT: Record<ChainFolder, string> = { primary: "People you talk with. Newest Line stays on top.", general: "Lines you started or sealed. Newest seal stays on top.", requests: "Chain requests you have not accepted yet." };
const CHAIN_EMPTY: Record<ChainFolder, string> = { primary: "No chains in this folder yet. Primary is people you talk with.", general: "No Line chains yet. Seal a Line, or get a seal on yours, and the line lands here.", requests: "No hidden requests." };
const chainIcon = <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9.5 14.5l5-5M8 17a3.5 3.5 0 1 1 0-7h2.2M16 7a3.5 3.5 0 1 1 0 7h-2.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
export function ChainsRoom({ env, refreshKey = 0, openId = null }: { env: LineEnv; refreshKey?: number; openId?: string | null }) {
  const [proto, setProto] = useState(true);
  useEffect(() => { setProto(chainProtoOn()); }, []);
  if (proto) return <ChainsProto env={env} openId={openId} />;
  return <ChainsRoomInner env={env} refreshKey={refreshKey} openId={openId} />;
}

function ChainsRoomInner({ env, refreshKey = 0, openId = null }: { env: LineEnv; refreshKey?: number; openId?: string | null }) {
  const [direct, setDirect] = useState<DirectChain[]>([]); const [lineChains, setLineChains] = useState<NLine[]>([]);
  const [loading, setLoading] = useState(true); const [err, setErr] = useState("");
  const [q, setQ] = useState(""); const [folder, setFolder] = useState<ChainFolder>(openId ? "general" : "primary");
  const [active, setActive] = useState<ChainRow | null>(null); const [msgs, setMsgs] = useState<ChainMsg[]>([]); const [draft, setDraft] = useState(""); const [busy, setBusy] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false); const [cq, setCq] = useState(""); const [people, setPeople] = useState<{ username: string; name: string; avatarUrl: string | null }[]>([]); const [cbusy, setCbusy] = useState("");
  const [status, setStatus] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const toast = (m: string) => { setStatus(m); window.setTimeout(() => setStatus(""), 2400); };
  const load = useCallback(async () => {
    if (!env.token) { setLoading(false); return; }
    setLoading(true);
    const [d, l] = await Promise.allSettled([env.api<{ chains: DirectChain[] }>("/api/chains", { token: env.token }), env.api<{ lines: NLine[] }>("/api/line?view=chains&limit=60", { token: env.token })]);
    if (d.status === "fulfilled") setDirect(d.value.chains); if (l.status === "fulfilled") setLineChains(l.value.lines);
    setErr(d.status === "rejected" && l.status === "rejected" ? (d.reason as Error).message : "");
    setLoading(false);
  }, [env]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  const rows: ChainRow[] = useMemo(() => [
    ...direct.map((c): ChainRow => ({ id: c.id, kind: "direct", folder: c.folder, name: c.peerDisplayName ? lineName(c.peerDisplayName) || c.peerHandle : c.peerHandle, handle: c.peerHandle, avatarUrl: c.peerAvatarUrl, preview: c.lastBody || "New chain", at: c.lastAt || c.updatedAt, unread: c.unread, pending: c.memberStatus === "pending" || c.memberStatus === "hidden", started: c.isCreator, direct: c })),
    ...lineChains.map((t): ChainRow => ({ id: t.id, kind: "line", folder: "general", name: t.userId === env.me?.id ? "you" : cuteLineName(t), handle: t.username, avatarUrl: t.avatarUrl, preview: (t.lastBody || t.body).slice(0, 80), at: t.lastAt || t.createdAt, unread: false, pending: false, started: t.userId === env.me?.id, line: t })),
  ].sort((a, b) => (b.at || "").localeCompare(a.at || "")), [direct, lineChains, env.me?.id]);
  const counts = useMemo(() => ({ primary: rows.filter((r) => r.folder === "primary" && r.unread).length, general: 0, requests: rows.filter((r) => r.folder === "requests").length }), [rows]);
  const needle = q.trim().toLowerCase();
  const list = rows.filter((r) => r.folder === folder && (!needle || (r.name + " " + (r.handle || "") + " " + r.preview).toLowerCase().includes(needle)));
  const open = useCallback(async (r: ChainRow) => {
    setActive(r); setMsgs([]); setDraft("");
    try {
      if (r.kind === "direct") { const x = await env.api<{ messages: ChainMsg[] }>("/api/chains/" + r.id, { token: env.token }); setMsgs(x.messages); setDirect((d) => d.map((c) => (c.id === r.id ? { ...c, unread: false } : c))); }
      else { const x = await env.api<{ lines: NLine[] }>("/api/line?view=chain&root=" + r.id, { token: env.token }); setMsgs(x.lines.map((m) => ({ id: m.id, userId: m.userId, body: m.body, createdAt: m.createdAt, imageUrl: m.imageUrl, name: cuteLineName(m), username: m.username }))); }
    } catch (x) { toast((x as Error).message); }
  }, [env]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [msgs.length, active?.id]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!openId || loading || opened.current === openId) return; opened.current = openId;
    const hit = rows.find((r) => r.id === openId); if (hit) { setFolder(hit.folder); void open(hit); return; }
    env.api<{ lines: NLine[] }>("/api/line?view=chain&root=" + openId, { token: env.token }).then((x) => { const h = x.lines[0]; if (h) void open({ id: h.id, kind: "line", folder: "general", name: cuteLineName(h), handle: h.username, avatarUrl: h.avatarUrl, preview: h.body, at: h.createdAt, unread: false, pending: false, started: h.userId === env.me?.id, line: h }); }).catch(() => {});
  }, [openId, loading, rows, open, env]);
  useEffect(() => {
    if (!composeOpen) return; const term = cq.trim().replace(/^@/, "");
    if (term.length < 2) { setPeople([]); return; }
    let on = true; const t = window.setTimeout(() => { env.api<{ people: { username: string; name: string; avatarUrl: string | null }[] }>("/api/users?q=" + encodeURIComponent(term), { token: env.token }).then((x) => { if (on) setPeople(x.people.filter((p) => p.username)); }).catch(() => { if (on) setPeople([]); }); }, 220);
    return () => { on = false; window.clearTimeout(t); };
  }, [composeOpen, cq, env]);
  const startWith = async (handle: string) => {
    setCbusy(handle);
    try { const x = await env.api<{ chain: DirectChain }>("/api/chains", { method: "POST", token: env.token, body: JSON.stringify({ handle }) }); setComposeOpen(false); setCq(""); await load(); setFolder("primary"); const c = x.chain; void open({ id: c.id, kind: "direct", folder: c.folder, name: c.peerDisplayName || c.peerHandle, handle: c.peerHandle, avatarUrl: c.peerAvatarUrl, preview: c.lastBody, at: c.lastAt, unread: false, pending: false, started: c.isCreator, direct: c }); }
    catch (x) { toast((x as Error).message); }
    setCbusy("");
  };
  const respond = async (action: "accept" | "hide") => {
    if (!active) return;
    try { await env.api("/api/chains/" + active.id + "/" + action, { method: "POST", token: env.token }); toast(action === "accept" ? "Moved to Primary" : "Hidden"); if (action === "accept") { setActive({ ...active, pending: false, folder: "primary" }); setFolder("primary"); } else setActive(null); void load(); }
    catch (x) { toast((x as Error).message); }
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); if (!active || !draft.trim() || !env.token) return; setBusy(true);
    try {
      if (active.kind === "direct") { const x = await env.api<{ message: ChainMsg }>("/api/chains/" + active.id + "/messages", { method: "POST", token: env.token, body: JSON.stringify({ body: draft }) }); setMsgs((m) => [...m, x.message]); if (active.pending) setActive({ ...active, pending: false, folder: "primary" }); }
      else { const x = await env.api<{ line: NLine }>("/api/line", { method: "POST", token: env.token, body: JSON.stringify({ body: draft, parentId: active.id }) }); setMsgs((m) => [...m, { id: x.line.id, userId: x.line.userId, body: x.line.body, createdAt: x.line.createdAt, name: cuteLineName(x.line), username: x.line.username }]); }
      setDraft(""); void load();
    } catch (x) { env.flash((x as Error).message); }
    setBusy(false);
  };
  const newBtn = <button type="button" className="ii1-msgs__refresh ii1-msgs__refresh--primary" onClick={() => setComposeOpen(true)}>New chain</button>;
  if (!env.token) return <section className="ii1-msgs ii1-msgs--sheet ii1-msgs--embedded is-embedded" aria-label="Chains"><div className="ii1-msgs__layout"><aside className="ii1-msgs__inbox" aria-label="Chains"><FiveBar className="fs-bar--chains fs-bar--bare" /><div className="ii1-msgs__empty"><span className="ii1-msgs__pane-empty-mark" aria-hidden>{chainIcon}</span><p className="ii1-msgs__hint">Sign in to see your Chains: the people you talk with and the Lines you started or sealed.</p><button type="button" className="ii1-profile__btn ii1-profile__btn--primary" onClick={env.signIn}>Sign in</button></div></aside></div></section>;
  const max = active?.kind === "direct" ? 1000 : MAX;
  return (
    <section className="ii1-msgs ii1-msgs--sheet ii1-msgs--embedded is-embedded" aria-label="Chains">
      <div className={"ii1-msgs__layout" + (active ? " is-chat-open" : "")}>
        <aside className="ii1-msgs__inbox" aria-label="Chains">
          <FiveBar className="fs-bar--chains fs-bar--line" right={newBtn} />
          <label className="ii1-msgs__search"><span className="sr-only">Search chains</span><span className="ii1-msgs__search-icon" aria-hidden>{Ico.search}</span><input type="search" className="ii1-msgs__search-input" placeholder="Search chains" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search chains" /></label>
          <div className="ii1-msgs__folders" role="tablist" aria-label="Chain folders">{CHAIN_FOLDERS.map(([id, l]) => <button key={id} type="button" role="tab" aria-selected={folder === id} className={"ii1-msgs__folder" + (folder === id ? " is-active" : "")} onClick={() => { setFolder(id); setActive(null); }}>{l}{counts[id] > 0 ? " · " + counts[id] : ""}</button>)}</div>
          <div className="ii1-msgs__world"><p className="ii1-msgs__world-hint">{CHAIN_HINT[folder]}</p></div>
          {loading && rows.length === 0 && <p className="ii1-msgs__hint">Loading…</p>}
          {err && <p className="ii1-msgs__hint" role="alert">{err}</p>}
          {!loading && list.length === 0 && !needle && <div className="ii1-msgs__empty"><p className="ii1-msgs__hint">{CHAIN_EMPTY[folder]}</p>{folder === "primary" && <button type="button" className="ii1-profile__btn ii1-profile__btn--primary" onClick={() => setComposeOpen(true)}>New chain</button>}</div>}
          {!loading && list.length === 0 && needle && <p className="ii1-msgs__hint">No matches.</p>}
          <ul className="ii1-msgs__thread-list ii1-msgs__thread-list--chain">
            {list.map((t) => (
              <li key={t.kind + t.id} className="ii1-msgs__thread-item"><button type="button" className={"ii1-msgs__thread" + (active?.id === t.id ? " is-active" : "") + (t.unread ? " is-unread" : "")} onClick={() => void open(t)}>
                <span className="ii1-msgs__thread-rail" aria-hidden><span className="ii1-msgs__thread-rail-line" /><span className="ii1-msgs__thread-rail-node" /></span>
                <Avatar src={t.avatarUrl} name={t.name} liveFallback />
                <span className="ii1-msgs__thread-body">
                  <span className="ii1-msgs__thread-top"><span className="ii1-msgs__thread-name">{t.name}{t.kind === "line" ? <span className="ii1-msgs__kind">{t.started ? "Started" : "Sealed"}</span> : t.pending ? <span className="ii1-msgs__kind">Request</span> : null}</span><time className="ii1-msgs__thread-time" dateTime={t.at}>{feedTime(t.at)}</time></span>
                  <span className="ii1-msgs__thread-bottom"><span className="ii1-msgs__preview">{t.preview}</span>{t.unread && <span className="ii1-msgs__unread" aria-label="Unread" />}</span>
                </span>
              </button></li>
            ))}
          </ul>
        </aside>
        <section className="ii1-msgs__pane" aria-label="Chain">
          {!active ? <div className="ii1-msgs__pane-empty" role="status"><span className="ii1-msgs__pane-empty-mark" aria-hidden>{chainIcon}</span><p className="ii1-msgs__hint ii1-msgs__hint--pane">Open a chain to keep the next moments linked.</p></div> : (
            <>
              <FiveBar className="fs-bar--chat" left={<button type="button" className="ii1-msgs__back" aria-label="Back to Chains" onClick={() => setActive(null)}>{Ico.back}</button>} center={<button type="button" className="ii1-msgs__chat-peer-btn" onClick={() => { if (active.handle) env.onProfile?.(active.handle); }} aria-label={active.handle ? "Open @" + active.handle + " on Line" : "Chain"}><Avatar src={active.avatarUrl} name={active.name} /><span className="ii1-msgs__chat-peer"><strong>{active.name}</strong><span>{active.kind === "line" ? (msgs.length > 1 ? msgs.length - 1 + (msgs.length === 2 ? " seal" : " seals") : "Line chain") : active.handle ? "@" + active.handle : "Chain"}</span></span></button>} right={<button type="button" className="ii1-msgs__chat-close" aria-label="Close chain" onClick={() => setActive(null)}>×</button>} />
              {active.pending && !active.started && <div className="ii1-msgs__request-bar"><p>Accept this chain request to move it into your inbox.</p><button type="button" className="is-primary" onClick={() => void respond("accept")}>Accept</button><button type="button" onClick={() => void respond("hide")}>Hide</button></div>}
              <div className="ii1-msgs__log-wrap"><div className="ii1-msgs__log" role="log" ref={logRef}>
                {msgs.length === 0 && <p className="ii1-msgs__hint">{active.kind === "direct" ? "Private chain with one person. Not posted to the public Lines." : "Loading…"}</p>}
                {msgs.map((m, i) => { const me = m.userId === env.me?.id; return (
                  <div key={m.id} className={"ii1-msgs__bubble-wrap ii1-msgs__bubble-wrap--chain-" + (msgs.length === 1 ? "solo" : i === 0 ? "root" : i === msgs.length - 1 ? "tip" : "mid") + (me ? " is-mine" : "")}>
                    {!me && active.kind === "line" && <span className="ii1-msgs__sender">{m.name}</span>}
                    <div className={"ii1-msgs__bubble" + (me ? " is-mine" : "")}>{m.imageUrl && <img className="ii1-msgs__bubble-image" src={m.imageUrl} alt="" />}{m.body}<time style={{ display: "block", fontSize: "0.66rem", opacity: 0.6, marginTop: 2 }}>{feedTime(m.createdAt)}</time></div>
                  </div>); })}
              </div></div>
              <form className="ii1-msgs__compose" onSubmit={send}><div className="ii1-msgs__compose-row">
                <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, max))} placeholder="Continue the chain…" maxLength={max} aria-label="Continue the chain" />
                <button type="submit" className="ii1-msgs__compose-drop" disabled={busy || !draft.trim()} aria-label="Drop" title="Drop">{Ico.drop}<span className="ii1-msgs__compose-drop-label">{busy ? "…" : "Drop"}</span></button>
              </div></form>
            </>
          )}
        </section>
      </div>
      {composeOpen && (
        <div className="ii1-msgs__compose-modal" role="dialog" aria-modal="true" aria-label="New chain">
          <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Close" onClick={() => { setComposeOpen(false); setCq(""); }} />
          <div className="ii1-msgs__compose-panel">
            <header className="ii1-msgs__compose-head"><h2>New chain</h2><button type="button" className="ii1-msgs__compose-close" onClick={() => { setComposeOpen(false); setCq(""); }}>Close</button></header>
            <p className="ii1-msgs__compose-hint">Private chain with one person. Not posted to the public Lines.</p>
            <div className="ii1-msgs__compose-scroll">
              <label className="ii1-msgs__search ii1-msgs__search--compose"><span className="sr-only">Search people</span><input type="search" className="ii1-msgs__search-input" placeholder="Search by handle or name" value={cq} onChange={(e) => setCq(e.target.value)} autoFocus /></label>
              <ul className="ii1-msgs__compose-list">
                {people.length === 0 ? <li className="ii1-msgs__hint">Search for someone to Line.</li> : people.map((p) => (
                  <li key={p.username}><button type="button" className="ii1-msgs__compose-row" disabled={cbusy === p.username} onClick={() => void startWith(p.username)}>
                    <Avatar src={p.avatarUrl} name={p.name} liveFallback />
                    <span className="ii1-msgs__compose-meta"><strong>{lineName(p.name) || p.username}</strong><small>@{p.username}</small></span>
                  </button></li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      {status && <p className="ii1-msgs__toast" role="status">{status}</p>}
    </section>
  );
}

/* ----------------------------------------------------------- surface */
export type LineRoom = "lines" | "yours" | "worlds" | "inbox";
/* Deep link: ?line=<root id> opens that post's Lines view, even when the post is not in the loaded feed page.
   It fetches the post and its lines by id; if it is missing, expired or not a root post, nothing opens and the feed stays as it is. */
const deepDone = new Set<string>(); // deep links already opened or dismissed this session, so leaving the Line tab and coming back does not reopen them
function LineDeepLink({ id, env, onDone }: { id: string; env: LineEnv; onDone: () => void }) {
  const [head, setHead] = useState<NLine | null>(null);
  useEffect(() => {
    let off = false; setHead(null);
    env.api<{ lines: NLine[] }>("/api/line?view=chain&root=" + encodeURIComponent(id), { token: env.token })
      .then((r) => { if (off) return; const h = (r.lines || []).find((x) => x.id === id && !x.parentId); if (h) setHead(h); else onDone(); })
      .catch(() => { if (!off) onDone(); });
    return () => { off = true; };
  }, [id, env.token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!head) return null;
  return <div hidden><LineCard key={head.id} line={head} env={env} detailEnabled openLinesOnMount onLinesClose={onDone} /></div>;
}
export function LineSurface({ env, room, setRoom, peer, setPeer, focusId, refreshKey, bump, openChainId = null }: { env: LineEnv; room: LineRoom; setRoom: (r: LineRoom) => void; peer: string | null; setPeer: (h: string | null) => void; focusId?: string | null; refreshKey: number; bump: () => void; openChainId?: string | null }) {
  const [drop, setDrop] = useState(false);
  const [deep, setDeep] = useState<string | null>(null);
  useEffect(() => { if (focusId && !deepDone.has(focusId)) setDeep(focusId); }, [focusId]);
  const closeDeep = useCallback(() => { setDeep((d) => { if (d) deepDone.add(d); return null; }); try { const u = new URL(window.location.href); if (u.searchParams.has("line")) { u.searchParams.delete("line"); window.history.replaceState(window.history.state, "", u.pathname + (u.search || "") + u.hash); } } catch {} }, []);
  const title = room === "inbox" ? "Chains" : room === "yours" ? (peer ? "@" + peer : "Yours") : room === "worlds" ? "Worlds" : "Ladder";
  const avatar = env.me?.avatarUrl;
  const items = [
    { id: "lines", label: "Ladder", icon: Ico.ladder },
    { id: "yours", label: "Yours", icon: avatar ? <img src={avatar} alt="" className="ii1-line-dock__avatar" /> : (env.me ? <img src={lineFallbackAv()} alt="" className="ii1-line-dock__avatar is-fallback" /> : Ico.drop) },
    { id: "worlds", label: "Worlds", icon: Ico.worlds },
    { id: "inbox", label: "Chains", icon: Ico.chains },
  ];
  const pick = (id: string) => { setPeer(null); setRoom(id as LineRoom); window.scrollTo(0, 0); };
  return (
    <section className={"ii1-line-surface ii1-line-surface--lane" + (room === "inbox" ? " is-chains-room" : "")} aria-label={"Line: " + title}>
      {room !== "inbox" && (
        <FiveBar className={"fs-bar--line" + (peer && room === "yours" ? "" : " fs-bar--bare")} left={peer && room === "yours" ? <button type="button" className="ii1-line-surface__back" onClick={() => { setPeer(null); setRoom("lines"); }} aria-label="Back">Back</button> : null} />
      )}
      <div className={"ii1-line-surface__body" + (room === "inbox" ? " is-chains-room" : "")} role={room === "inbox" ? undefined : "region"} aria-label={room === "inbox" ? undefined : "Line feed"}>
        {room === "lines" && <div className="ii1-line-surface__panel"><LineFeed env={env} scope="feed" focusId={focusId} refreshKey={refreshKey} composeOpen={drop} onComposeClose={() => setDrop(false)} /></div>}
        {room === "yours" && <div className="ii1-line-surface__panel ii1-line-surface__panel--yours"><LineFeed env={env} scope="mine" handle={peer} refreshKey={refreshKey} /></div>}
        {room === "worlds" && <div className="ii1-line-surface__panel ii1-line-surface__panel--worlds"><WorldsFeed env={env} refreshKey={refreshKey} /></div>}
        {deep && <LineDeepLink key={deep} id={deep} env={env} onDone={closeDeep} />}
        {room === "inbox" && <div className="ii1-line-surface__panel ii1-line-surface__panel--inbox"><ChainsRoom env={env} refreshKey={refreshKey} openId={openChainId} /></div>}
      </div>
      <FloatDock items={items} active={room} onSelect={pick} pill="Drop a Line" pillDoubleTap onPill={() => { if (!env.token) { env.signIn(); return; } setPeer(null); if (room !== "lines") { setRoom("lines"); setDrop(true); } else setDrop((d) => !d); window.scrollTo({ top: 0 }); }} ariaLabel="Line navigation" />
    </section>
  );
}
export { Compose as LineComposer };
