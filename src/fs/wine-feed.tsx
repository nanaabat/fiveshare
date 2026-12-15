"use client";
/* Wine feed (draft). Layout, spacing, radii, type and icons are taken from nanaabat/nana (new/esi): VerseVaultPost.tsx, VaultEngagementRail.tsx,
   PaidPlanMark.tsx and the .esi-verse-post / .esi-vault-rail / .esi-vaults-dock--phone rules (root font-size 15px), checked against the
   reference screenshot. Wine is for going out and doing things, so every post is one experience: a main video clip plus side clips of people who were there.
   EXAMPLE DATA ONLY: every post, name, count, handle, URL, image and video below is fake placeholder content (art from scripts/wine-example-art.py, 3 second
   loops made from it with ffmpeg in public/wine-example/video). Nothing is scraped, embedded or iframed from Instagram or Pinterest: the main card is five's own
   plain <video> (tap to play or pause, no link-out). Only the Instagram / Pinterest icon in the engagement row leaves five, to the creator's profile in a new tab.
   Real clips replace WINE_EXAMPLE_POSTS later, and only when rightsCleared is true. No blur anywhere. */
import { useEffect, useRef, useState } from "react";
import "../app/wine-feed.css";
import { PlatformGlyph, type WinePlatform } from "./wine-brand-icons";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export type WineCta = "rsvp" | "tickets" | "join" | "table" | "trip";
export type WineKind = "party" | "trip" | "film" | "game" | "dinner" | "books";
/** Wine's dock categories, in dock order. Savor: restaurants and drinks. Watch: films, shows, screenings. Vibe: parties, music, DJ sets. Roam: trips, festivals, games. Unwind: stays, slow days, books to read, book clubs, reading spots. */
export type WineCategory = "savor" | "watch" | "vibe" | "roam" | "unwind";
export const WINE_CATEGORIES: { id: WineCategory; label: string }[] = [{ id: "savor", label: "Savor" }, { id: "watch", label: "Watch" }, { id: "vibe", label: "Vibe" }, { id: "roam", label: "Roam" }, { id: "unwind", label: "Unwind" }];
export type WineClip = {
  id: string;
  poster: string; // still shown in the side thumbnail and as the video poster
  video: string; // five-hosted file played inline in the plain <video> (EXAMPLE: local sample loop)
  label: string; // short caption shown under the title when this clip is the active one ("" for the main clip)
  platform: WinePlatform; // where the clip originally came from
  creatorHandle: string; // creator's handle on that platform (EXAMPLE handle)
  profileUrl: string; // creator profile URL; only the engagement-row icon links here, in a new tab (EXAMPLE URL)
  postUrl: string; // URL of the original post on that platform (EXAMPLE URL; for credit and later takedowns, never embedded)
  rightsCleared: boolean; // true only once the creator has given permission. Example clips are all false; real clips must be true before they ship.
  example: boolean; // true = fake sample content
};
export type WinePost = {
  id: string; kind: WineKind; category: WineCategory;
  who: string; verified?: boolean;
  title: string;
  cta: WineCta; // call to action, drawn as an outline icon that differs by type: RSVP / tickets / join / book a table / plan trip
  clips: WineClip[]; // clips[0] is the main video; the rest are side clips
  loves: number; sends: number;
};

const art = (name: string, n: number) => BASE + "/wine-example/" + name + "-" + n + ".jpg";
const vid = (name: string, n: number) => BASE + "/wine-example/video/" + name + "-" + n + ".mp4";
const HOST: Record<WinePlatform, { profile: string; post: string }> = { instagram: { profile: "https://www.instagram.com/", post: "https://www.instagram.com/p/" }, pinterest: { profile: "https://www.pinterest.com/", post: "https://www.pinterest.com/pin/" } };
/** rows: [label, platform, creator handle]. All URLs and handles are fake EXAMPLES. */
const clips = (name: string, rows: [string, WinePlatform, string][]): WineClip[] => rows.map(([label, platform, creatorHandle], i) => ({
  id: name + (i + 1), poster: art(name, i + 1), video: vid(name, i + 1), label, platform, creatorHandle,
  profileUrl: HOST[platform].profile + creatorHandle + "/", postUrl: HOST[platform].post + "example-" + name + "-" + (i + 1) + "/", rightsCleared: false, example: true,
}));

/** EXAMPLE DATA. Fake December experiences; the labels say "Example" on purpose. */
export const WINE_EXAMPLE_POSTS: WinePost[] = [
  { id: "ex-party", kind: "party", category: "vibe", who: "nye.rooftop", verified: true, title: "New Year's Eve rooftop · Dec 31", cta: "rsvp", loves: 0, sends: 1,
    clips: clips("party", [["", "instagram", "example_guest_a"], ["the countdown", "pinterest", "example_guest_b"], ["the dance floor", "instagram", "example_guest_c"], ["the view", "instagram", "example_guest_d"]]) },
  { id: "ex-trip", kind: "trip", category: "roam", who: "alpine.weekend", title: "Snow weekend in the mountains · Dec 19 to 21", cta: "trip", loves: 3, sends: 0,
    clips: clips("trip", [["", "pinterest", "example_host"], ["first snow", "instagram", "example_traveler_a"], ["the drive up", "pinterest", "example_traveler_b"]]) },
  { id: "ex-film", kind: "film", category: "watch", who: "film.fest.example", verified: true, title: "Film festival midnight screening · Dec 12", cta: "tickets", loves: 12, sends: 2,
    clips: clips("film", [["", "instagram", "example_festival"], ["the Q and A", "instagram", "example_attendee_a"], ["the lobby", "instagram", "example_attendee_b"], ["opening night", "instagram", "example_attendee_c"]]) },
  { id: "ex-game", kind: "game", category: "roam", who: "game.night.club", title: "Board game night · Dec 17", cta: "join", loves: 0, sends: 0,
    clips: clips("game", [["", "pinterest", "example_host"], ["a round of cards", "pinterest", "example_player_a"], ["the finale", "pinterest", "example_player_b"]]) },
  { id: "ex-dinner", kind: "dinner", category: "savor", who: "candle.table", title: "Holiday tasting dinner · Dec 20", cta: "table", loves: 5, sends: 1,
    clips: clips("dinner", [["", "instagram", "example_restaurant"], ["the first course", "pinterest", "example_diner_a"], ["the table", "instagram", "example_diner_b"], ["dessert", "instagram", "example_diner_c"]]) },
  { id: "ex-books", kind: "books", category: "unwind", who: "book.club.nights", title: "Book club night + reading list · Dec 18", cta: "join", loves: 2, sends: 0,
    clips: clips("books", [["", "instagram", "example_book_club"], ["the reading list", "pinterest", "example_reader_a"], ["the reading nook", "instagram", "example_reader_b"]]) },
];

/* ---- icons: nana's own (VaultTraceIcon, Ii1HeartIcon, Ii1ForkActionIcon, Ii1ShareIcon, VaultsFloatingDock) ---- */
const TraceIcon = ({ size = 24 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.6" /><path d="M7.5 15.5 10 10.5l3 3 3.5-5M14 8.5h2.5V11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const HeartIcon = ({ filled = false }: { filled?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 7.5a3.8 3.8 0 0 1 7 3.3C19 15.6 12 20 12 20Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={filled ? "currentColor" : "none"} /></svg>;
const ForkIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="6" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="18" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="6" cy="18" r="2.25" stroke="currentColor" strokeWidth="1.55" /><path d="M6 8.25v7.5M18 8.25v1.5A5.25 5.25 0 0 1 12.75 15H6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const ShareIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round" /></svg>;
const CtaIcon = ({ cta }: { cta: WineCta }) => {
  const p = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
  const st = { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (cta === "rsvp") return <svg {...p}><rect x="4" y="5.5" width="16" height="14.5" rx="3" {...st} /><path d="M4 10.2h16M8.5 3.5v4M15.5 3.5v4M9.2 15l2.1 2.1 3.8-4" {...st} /></svg>;
  if (cta === "tickets") return <svg {...p}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v2a2 2 0 0 0 0 3v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-2a2 2 0 0 0 0-3v-2Z" {...st} /><path d="M14 7v10" stroke="currentColor" strokeWidth="1.55" strokeDasharray="1.8 2.2" /></svg>;
  if (cta === "join") return <svg {...p}><circle cx="10" cy="8.6" r="3.4" {...st} /><path d="M3.8 19.6c1.3-3 3.4-4.4 6.2-4.4s4.2.9 5.2 2.4M18 9v6M15 12h6" {...st} /></svg>;
  if (cta === "table") return <svg {...p}><path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M16.5 3c-1.7 1.4-2.5 3.6-2.5 6 0 1.8.8 3 2.5 3V21" {...st} /></svg>;
  return <svg {...p}><path d="M3 13.5 21 4l-4.5 16-4.2-5.2L8 17v-4.2L3 13.5Z" {...st} /></svg>;
};
const CTA_LABEL: Record<WineCta, string> = { rsvp: "RSVP", tickets: "Get tickets", join: "Join", table: "Book a table", trip: "Plan trip" };
const MenuIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 7.5h14M5 12h14M5 16.5h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;
const PlusIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const PlayIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" /></svg>;

/** nana PaidPlanMarkGlyph, "beta" tier (12 ticks, fill = signature 78% + text). The orange verified badge. */
export function WineSeal({ title = "Verified" }: { title?: string }) {
  const ticks = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
  return (
    <svg className="wf-seal" width="18" height="18" viewBox="0 0 24 24" role="img" aria-label={title}>
      <title>{title}</title>
      <circle className="wf-seal__fill" cx="12" cy="12" r="8.2" />
      <circle className="wf-seal__ring" cx="12" cy="12" r="9.15" fill="none" strokeWidth="1.35" />
      {ticks.map((deg) => { const rad = ((deg - 90) * Math.PI) / 180; return <line key={deg} className="wf-seal__tick" x1={12 + Math.cos(rad) * 10.15} y1={12 + Math.sin(rad) * 10.15} x2={12 + Math.cos(rad) * 11.55} y2={12 + Math.sin(rad) * 11.55} strokeWidth={deg % 90 === 0 ? 1.45 : 1} strokeLinecap="round" />; })}
      <path className="wf-seal__check" d="M8.1 12.15 10.7 14.7 15.9 9.2" fill="none" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function WinePostView({ post, first, onMenu, onPlus }: { post: WinePost; first: boolean; onMenu: () => void; onPlus: () => void }) {
  const [activeId, setActiveId] = useState(post.clips[0].id);
  const [loved, setLoved] = useState(false);
  const [forked, setForked] = useState(false);
  const platforms = (["instagram", "pinterest"] as WinePlatform[]).filter((pl) => post.clips.some((c) => c.platform === pl));
  const active = post.clips.find((c) => c.id === activeId) || post.clips[0];
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const autoplay = useRef(false);
  useEffect(() => { if (autoplay.current) { autoplay.current = false; void videoRef.current?.play().catch(() => {}); } }, [activeId]);
  const toggle = () => { const v = videoRef.current; if (!v) return; if (v.paused) void v.play().catch(() => {}); else v.pause(); };
  const pick = (id: string) => { if (id !== activeId) { autoplay.current = true; setPlaying(false); setActiveId(id); } else toggle(); };
  const loves = post.loves + (loved ? 1 : 0);
  return (
    <article className={"wf-post wf-post--" + post.kind} data-example="true">
      <header className="wf-people">
        <span className="wf-author">
          <span className="wf-av" aria-hidden>{post.who[0].toUpperCase()}</span>
          <span className="wf-name">{post.who}{post.verified && <WineSeal title="Verified" />}</span>
        </span>
        <span className="wf-example">Example</span>
      </header>
      <div className="wf-stage">
        <div className="wf-face" role="button" tabIndex={0} aria-label={(active.label ? post.title + ", " + active.label : post.title) + (playing ? ", pause" : ", play")} onClick={toggle} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}>
          {/* five's own player: a plain <video>, no iframe or embed, no link-out on tap */}
          <video key={active.id} ref={videoRef} className="wf-media" src={active.video} poster={active.poster} muted loop playsInline preload="metadata" disablePictureInPicture onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
          {!playing && <span className="wf-play" aria-hidden><PlayIcon /></span>}
        </div>
        <ul className="wf-sides" aria-label="Clips">
          {post.clips.map((c, i) => (
            <li key={c.id}>
              <button type="button" className={"wf-side" + (c.id === active.id ? " is-on" : "")} aria-pressed={c.id === active.id} aria-label={(i === 0 ? post.title : c.label) + " (" + c.platform + ", example clip)"} onClick={() => pick(c.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="wf-side-media" src={c.poster} alt="" draggable={false} />
              </button>
            </li>
          ))}
        </ul>
        {first && <button type="button" className="wf-float wf-float--l" aria-label="Menu" onClick={onMenu}><MenuIcon /></button>}
        {first && <button type="button" className="wf-float wf-float--r" aria-label="Add" onClick={onPlus}><PlusIcon /></button>}
      </div>
      <p className="wf-caption"><span className="wf-title">{post.title}</span><span className="wf-label">{active.label}</span></p>
      <div className="wf-rail">
        <div className="wf-actions">
          <span className="wf-pair"><button type="button" className="wf-btn wf-btn--trace" aria-label="Trace" title="Trace"><TraceIcon /></button></span>
          <span className="wf-pair"><button type="button" className={"wf-btn" + (loved ? " is-on" : "")} aria-pressed={loved} aria-label="Love" title="Love" onClick={() => setLoved(!loved)}><HeartIcon filled={loved} /></button>{loves > 0 && <span className="wf-count">{loves}</span>}</span>
          <span className="wf-pair"><button type="button" className={"wf-btn" + (forked ? " is-on" : "")} aria-pressed={forked} aria-label="Fork" title="Fork" onClick={() => setForked(!forked)}><ForkIcon /></button></span>
          <span className="wf-pair"><button type="button" className="wf-btn" aria-label="Send" title="Send"><ShareIcon /></button>{post.sends > 0 && <span className="wf-count">{post.sends}</span>}</span>
          {platforms.map((pl) => {
            const src = active.platform === pl ? active : post.clips.find((c) => c.platform === pl)!;
            const name = pl === "instagram" ? "Instagram" : "Pinterest";
            return <span className="wf-pair" key={pl}><a className="wf-btn wf-btn--brand" href={src.profileUrl} target="_blank" rel="noopener noreferrer" aria-label={name + " profile of @" + src.creatorHandle + " (example data)"} title={name + " profile (example)"}><PlatformGlyph platform={pl} size={20} /></a></span>;
          })}
          <span className="wf-pair"><button type="button" className="wf-btn" aria-label={CTA_LABEL[post.cta]} title={CTA_LABEL[post.cta]}><CtaIcon cta={post.cta} /></button></span>
        </div>
      </div>
    </article>
  );
}

/* ---- Wine's own dock (the original FloatDock look and slot: .ii1-line-dock, 5.2rem above the bottom, above five's tab bar), now five category tabs. Outline icons, 24 grid, stroke 1.55. ---- */
const CatIcon = ({ id }: { id: WineCategory }) => {
  const p = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
  const st = { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (id === "savor") return <svg {...p}><path d="M8 3.5h8l-.4 5a3.6 3.6 0 0 1-7.2 0L8 3.5ZM12 12.2V20M8.5 20h7" {...st} /></svg>;
  if (id === "watch") return <svg {...p}><rect x="3.5" y="5" width="17" height="12" rx="2.5" {...st} /><path d="M10.2 8.6v4.8l4-2.4-4-2.4ZM9 20.2h6" {...st} /></svg>;
  if (id === "vibe") return <svg {...p}><path d="M9.5 17.4V6.2l9-1.8v11.2" {...st} /><circle cx="7.3" cy="17.6" r="2.2" {...st} /><circle cx="16.3" cy="15.8" r="2.2" {...st} /></svg>;
  if (id === "roam") return <svg {...p}><circle cx="12" cy="12" r="8.2" {...st} /><path d="m15.6 8.4-1.9 5.3-5.3 1.9 1.9-5.3 5.3-1.9Z" {...st} /></svg>;
  return <svg {...p}><path d="M12 7.2C10.4 5.8 8.2 5 5.5 5v12c2.7 0 4.9.8 6.5 2.2 1.6-1.4 3.8-2.2 6.5-2.2V5c-2.7 0-4.9.8-6.5 2.2ZM12 7.2v12" {...st} /></svg>;
};
function WineDock({ active, onPick }: { active: WineCategory | null; onPick: (id: WineCategory) => void }) {
  return (
    <nav className="ii1-line-dock is-edge-bottom is-horizontal ii1-line-dock--locked wf-cats" aria-label="Wine categories">
      {WINE_CATEGORIES.map((c) => (
        <button key={c.id} type="button" className={"ii1-line-dock__icon-btn" + (active === c.id ? " is-on" : "")} aria-pressed={active === c.id} aria-label={c.label} title={c.label} onClick={() => onPick(c.id)}>
          <span className="ii1-line-dock__icon" aria-hidden><CatIcon id={c.id} /></span>
          <span className="ii1-line-dock__label">{c.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** No category selected = every post (no separate "All" tab). Tap a category to filter, tap it again to clear. */
export function WineFeed({ onMenu, onPlus, posts = WINE_EXAMPLE_POSTS }: { onMenu: () => void; onPlus: () => void; posts?: WinePost[] }) {
  const [cat, setCat] = useState<WineCategory | null>(null);
  const shown = posts.filter((p) => !cat || p.category === cat).map((p) => ({ ...p, clips: p.clips.filter((c) => c.example || c.rightsCleared) })).filter((p) => p.clips.length > 0); // permission gate: a real (non-example) clip shows only once rightsCleared is true
  return (
    <section className="wf-feed" aria-label="Wine">
      {shown.map((p, i) => <WinePostView key={p.id} post={p} first={i === 0} onMenu={onMenu} onPlus={onPlus} />)}
      <WineDock active={cat} onPick={(id) => setCat(cat === id ? null : id)} />
    </section>
  );
}
