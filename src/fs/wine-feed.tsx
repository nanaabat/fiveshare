"use client";
/* Wine feed (draft). Layout, spacing, radii, type and icons are taken from nanaabat/nana (new/esi): VerseVaultPost.tsx, VaultEngagementRail.tsx,
   PaidPlanMark.tsx and the .esi-verse-post / .esi-vault-rail / .esi-vaults-dock--phone rules (root font-size 15px), checked against the
   reference screenshot. Wine is for going out and doing things, so every post is one experience: a main video clip plus side clips of people who were there.
   EXAMPLE DATA ONLY: every post, name, count, handle, URL, image and video below is fake placeholder content (art from scripts/wine-example-art.py, 3 second
   loops made from it with ffmpeg in public/wine-example/video). Nothing is scraped, embedded or iframed from Instagram or Pinterest: the main card is five's own
   plain <video> (tap to play or pause, no link-out). Only the Instagram / Pinterest icon in the engagement row leaves five, to the creator's profile in a new tab.
   Real clips replace WINE_EXAMPLE_POSTS later, and only with source "instagram_api" or "pinterest_api" (streamed from the API media URL, never downloaded or re-hosted). No blur anywhere. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "../app/wine-feed.css";
import { PlatformGlyph, type WinePlatform } from "./wine-brand-icons";
import { Ico } from "./nana-ui";
import { WINE_CREDITS, type WineCredit } from "./wine-credits";
import { WinePlayer, WineShareSheet, MusicRowIcon, HeadphonesIcon, ServiceGlyph } from "./wine-music";
import { WineProfile } from "./wine-profile";
import { WineJoinSheet } from "./wine-join-sheet";
import { YtPlayer, ytPoster } from "./wine-yt";
import { WineMusicCard } from "./wine-music-card";
import { buildActions, actionLabel } from "./wine-actions";
import type { ActionCtx } from "./wine-join-sheet";
import { EX_TRACKS, EX_FRIENDS, EX_JAM_URL, SERVICE_LABEL, sharedFrom, spotifyPlaylistUrl, track, type PlayerSource, type SharedPlaylist, type JoinCtx, profileFor } from "./wine-music-services";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export type WineCta = "rsvp" | "tickets" | "join" | "table" | "trip" | "tapin";
export type WineKind = "party" | "trip" | "film" | "game" | "dinner" | "books" | "music";
/** Post categories (data + search). Savor: restaurants and drinks. Watch: films, shows, screenings. Vibe: parties, music, DJ sets. Roam: trips, festivals, games. Unwind: stays, slow days, books to read, book clubs, reading spots. The dock filters on Savor (Eat), Roam (Trips) and Vibe; Watch and Unwind posts show only with no filter. */
export type WineCategory = "savor" | "watch" | "vibe" | "roam" | "unwind";
export const WINE_CATEGORIES: { id: WineCategory; label: string }[] = [{ id: "savor", label: "Savor" }, { id: "watch", label: "Watch" }, { id: "vibe", label: "Vibe" }, { id: "roam", label: "Roam" }, { id: "unwind", label: "Unwind" }];
export type WineClipSource = "example" | "instagram_api" | "pinterest_api";
export type WineClip = {
  id: string;
  poster: string; // still shown in the side thumbnail and as the video poster
  video: string; // five-hosted file played inline in the plain <video> (EXAMPLE: local sample loop)
  label: string; // short caption shown under the title when this clip is the active one ("" for the main clip)
  platform: WinePlatform; // where the clip originally came from
  creatorHandle: string; // creator's handle on that platform (EXAMPLE handle)
  profileUrl: string; // creator profile URL; only the engagement-row icon links here, in a new tab (EXAMPLE URL)
  postUrl: string; // URL of the original post on that platform (EXAMPLE URL; for credit and later takedowns, never embedded)
  /** Where the clip comes from. "example" = fake sample content (the Pexels stock loops below). "instagram_api" / "pinterest_api" = a real post
      streamed straight from that API's media URL in the plain <video>: never downloaded, copied or re-hosted by five. Anything else is not shown. */
  source: WineClipSource;
  example: boolean; // true = fake sample content
  /** An official YouTube upload (trailer), verified through youtube.com/oembed. Played inside the card in YouTube's own player after a tap on OUR play button; the media box is 16:9. */
  yt?: { id: string; channel: string };
  credit?: WineCredit; // media-file credit for the EXAMPLE loops: where the actual file came from (v6: real Pexels stock footage, Pexels License; credits also in public/wine-example/CREDITS.md)
};
export type WinePost = {
  id: string; kind: WineKind; category: WineCategory;
  who: string; verified?: boolean;
  title: string;
  cta: WineCta; // call to action, drawn as an outline icon that differs by type: RSVP / tickets / join / book a table / plan trip
  clips: WineClip[]; // clips[0] is the main video; the rest are side clips
  loves: number; sends: number;
  /** Where to watch (Netflix, Prime Video...): a link-out pill, shown ONLY when the title-page URL has been verified. Empty = hidden (e.g. a film that is only in theatres). */
  watchOn?: { label: string; url: string };
  playlist?: SharedPlaylist; // a playlist someone shared to Wine: cover art is the media, Tap in opens the full-screen player joined to their session (MOCKUP)
};

const art = (name: string, n: number) => BASE + "/wine-example/" + name + "-" + n + ".jpg";
const vid = (name: string, n: number) => BASE + "/wine-example/video/" + name + "-" + n + ".mp4";
const HOST: Record<WinePlatform, { profile: string; post: string }> = { instagram: { profile: "https://www.instagram.com/", post: "https://www.instagram.com/p/" }, pinterest: { profile: "https://www.pinterest.com/", post: "https://www.pinterest.com/pin/" } };
/** rows: [label, platform, creator handle]. All URLs and handles are fake EXAMPLES. */
const clips = (name: string, rows: [string, WinePlatform, string][]): WineClip[] => rows.map(([label, platform, creatorHandle], i) => ({
  id: name + (i + 1), poster: art(name, i + 1), video: vid(name, i + 1), label, platform, creatorHandle,
  profileUrl: HOST[platform].profile + creatorHandle + "/", postUrl: HOST[platform].post + "example-" + name + "-" + (i + 1) + "/", source: "example", example: true, credit: WINE_CREDITS[name + "-" + (i + 1)],
}));

/** Photo-led post (no video): a great still, 4:5, from Pexels. rows: [label, platform, creator handle]. */
const photos = (name: string, rows: [string, WinePlatform, string][]): WineClip[] => clips(name, rows).map((c) => ({ ...c, video: "" }));
const T = (...ids: string[]) => ids.map((i) => track(i));
/** Official trailers: each id was checked with https://www.youtube.com/oembed (title + channel) when added. Poster = YouTube's own thumbnail. rows: [video id, label, channel]. */
const trailers = (name: string, rows: [string, string, string][]): WineClip[] => rows.map(([id, label, channel], i) => ({
  id: name + (i + 1), poster: ytPoster(id), video: "", label, platform: "instagram" as WinePlatform, creatorHandle: channel, profileUrl: "https://www.youtube.com/watch?v=" + id, postUrl: "https://www.youtube.com/watch?v=" + id,
  source: "example" as WineClipSource, example: true, yt: { id, channel },
}));
/** A playlist someone shared to Wine (EXAMPLE). Same post card as the others: the cover art is the media. */
export const playlistPost = (id: string, who: string, p: SharedPlaylist, loves: number, sends: number): WinePost => ({
  id, kind: "music", category: "vibe", who, title: p.pasted ? p.title : p.title + " · " + p.tracks.length + " songs", cta: "tapin", loves, sends, playlist: p,
  clips: [{ id: id + "-c", poster: p.cover, video: "", label: p.pasted ? "Shared on " + SERVICE_LABEL[p.service] : "3 listening now · " + SERVICE_LABEL[p.service], platform: "instagram", creatorHandle: p.host.handle, profileUrl: HOST.instagram.profile + p.host.handle + "/", postUrl: HOST.instagram.post + "example-" + id + "/", source: "example", example: true }],
});
const SEED_AMA = sharedFrom({ id: "countdown", service: "spotify", title: "Countdown Cuts", owner: "Ama", cover: art("party", 2), tracks: T("a1", "a3", "b1", "a4", "a5"), example: true }, EX_FRIENDS[0], EX_JAM_URL);
const SEED_ZOE = sharedFrom({ id: "pregame", service: "spotify", title: "Pregame Heat", owner: "Zoe", cover: art("party", 4), tracks: T("d1", "d2", "b1", "c1", "b2"), example: true }, EX_FRIENDS[1], undefined);
const SEED_KOFI = sharedFrom({ id: "candle", service: "spotify", title: "Candlelight Course", owner: "Kofi", cover: art("dinner", 3), tracks: T("c3", "a2", "c2", "b3"), example: true }, EX_FRIENDS[2], undefined, "collaborative");

/** EXAMPLE DATA. Fake December experiences; the labels say "Example" on purpose. */
export const WINE_EXAMPLE_POSTS: WinePost[] = [
  { id: "ex-party", kind: "party", category: "vibe", who: "nye.rooftop", verified: true, title: "New Year's Eve rooftop · Dec 31", cta: "rsvp", loves: 0, sends: 1,
    clips: clips("party", [["", "instagram", "example_guest_a"], ["the countdown", "pinterest", "example_guest_b"], ["the dance floor", "instagram", "example_guest_c"], ["the crowd", "instagram", "example_guest_d"]]) },
  playlistPost("ex-pl-ama", "ama.plays", SEED_AMA, 4, 1),
  { id: "ex-trip", kind: "trip", category: "roam", who: "alpine.weekend", title: "Snow weekend in the mountains · Dec 19 to 21", cta: "trip", loves: 3, sends: 0,
    clips: clips("trip", [["", "pinterest", "example_host"], ["on the slopes", "instagram", "example_traveler_a"], ["the drive up", "pinterest", "example_traveler_b"]]) },
  { id: "ex-film", kind: "film", category: "watch", who: "film.fest.example", verified: true, title: "Dune: Part Three · official trailers", cta: "tickets", loves: 12, sends: 2, clips: trailers("dune", [["NdvqHc56lE0", "Official trailer", "Warner Bros."], ["uJqaGLmZpGo", "Final trailer", "Warner Bros."], ["_k6RThkfv_c", "Official trailer · UK & Ireland", "Warner Bros. UK & Ireland"]]) },
  { id: "ex-game", kind: "game", category: "roam", who: "game.night.club", title: "Board game night · Dec 17", cta: "join", loves: 0, sends: 0,
    clips: clips("game", [["", "pinterest", "example_host"], ["a round of cards", "pinterest", "example_player_a"], ["the finale", "pinterest", "example_player_b"]]) },
  // v9: restaurant posts lead with the EXPERIENCE (a pour, a sizzling wok, friends toasting) or one great photo; all Pexels (see public/wine-example/CREDITS.md)
  { id: "ex-dinner", kind: "dinner", category: "savor", who: "candle.table", title: "Candle Table tasting nights · Dec 20", cta: "table", loves: 5, sends: 1,
    clips: clips("rest", [["", "instagram", "example_restaurant"], ["off the stove", "pinterest", "example_diner_a"], ["the toast", "instagram", "example_diner_b"], ["good company", "instagram", "example_diner_c"]]) },
  playlistPost("ex-pl-zoe", "zoe.mixes", SEED_ZOE, 7, 2),
  { id: "ex-dinner2", kind: "dinner", category: "savor", who: "stack.and.stout", title: "Burger night at Stack and Stout · Dec 22", cta: "table", loves: 9, sends: 3,
    clips: photos("plate", [["", "instagram", "example_restaurant"], ["taco tuesday", "pinterest", "example_diner_d"], ["pizza and beers", "instagram", "example_diner_e"]]) },
  playlistPost("ex-pl-kofi", "kofi.listens", SEED_KOFI, 2, 0),
  { id: "ex-books", kind: "books", category: "unwind", who: "book.club.nights", title: "Book club night + reading list · Dec 18", cta: "join", loves: 2, sends: 0,
    clips: clips("books", [["", "instagram", "example_book_club"], ["the library", "pinterest", "example_reader_a"], ["reading together", "instagram", "example_reader_b"]]) },
];

/* ---- icons: nana's own (VaultTraceIcon, Ii1HeartIcon, Ii1ForkActionIcon, Ii1ShareIcon, VaultsFloatingDock) ---- */
const TraceIcon = ({ size = 24 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.6" /><path d="M7.5 15.5 10 10.5l3 3 3.5-5M14 8.5h2.5V11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const HeartIcon = ({ filled = false }: { filled?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 7.5a3.8 3.8 0 0 1 7 3.3C19 15.6 12 20 12 20Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={filled ? "currentColor" : "none"} /></svg>;
const ForkIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="6" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="18" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="6" cy="18" r="2.25" stroke="currentColor" strokeWidth="1.55" /><path d="M6 8.25v7.5M18 8.25v1.5A5.25 5.25 0 0 1 12.75 15H6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const ShareIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round" /></svg>;
const CtaIcon = ({ cta }: { cta: WineCta }) => {
  const p = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
  const st = { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (cta === "tapin") return <HeadphonesIcon size={26} />;
  if (cta === "rsvp") return <svg {...p}><rect x="4" y="5.5" width="16" height="14.5" rx="3" {...st} /><path d="M4 10.2h16M8.5 3.5v4M15.5 3.5v4M9.2 15l2.1 2.1 3.8-4" {...st} /></svg>;
  if (cta === "tickets") return <svg {...p}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v2a2 2 0 0 0 0 3v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-2a2 2 0 0 0 0-3v-2Z" {...st} /><path d="M14 7v10" stroke="currentColor" strokeWidth="1.55" strokeDasharray="1.8 2.2" /></svg>;
  if (cta === "join") return <svg {...p}><circle cx="10" cy="8.6" r="3.4" {...st} /><path d="M3.8 19.6c1.3-3 3.4-4.4 6.2-4.4s4.2.9 5.2 2.4M18 9v6M15 12h6" {...st} /></svg>;
  if (cta === "table") return <svg {...p}><path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M16.5 3c-1.7 1.4-2.5 3.6-2.5 6 0 1.8.8 3 2.5 3V21" {...st} /></svg>;
  return <svg {...p}><path d="M3 13.5 21 4l-4.5 16-4.2-5.2L8 17v-4.2L3 13.5Z" {...st} /></svg>;
};
const CTA_LABEL: Record<WineCta, string> = { rsvp: "RSVP", tickets: "Get tickets", join: "Join", table: "Book a table", trip: "Plan trip", tapin: "Tap in" };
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

function WinePostView({ post, first, onMenu, onPlus, inPlan, onTogglePlan, onOpenPlayer, onProfile, onJoin, onAction, notify }: { post: WinePost; first: boolean; onMenu: () => void; onPlus: () => void; inPlan: boolean; onTogglePlan: () => void; onOpenPlayer: (p: WinePost) => void; onProfile: (handle: string) => void; onJoin: (c: JoinCtx) => void; onAction: (c: ActionCtx) => void; notify: (m: string) => void }) {
  const [activeId, setActiveId] = useState(post.clips[0].id);
  const [loved, setLoved] = useState(false);
  const [forked, setForked] = useState(false);
  const pl = post.playlist;
  const isYt = !!post.clips[0].yt;
  const [ytNonce, setYtNonce] = useState(0);
  const articleRef = useRef<HTMLElement>(null);
  const [autoYt, setAutoYt] = useState(false); // true once a side trailer was tapped: that trailer starts straight away (the tap was ours)
  const platforms = pl || isYt ? [] : (["instagram", "pinterest"] as WinePlatform[]).filter((x) => post.clips.some((c) => c.platform === x));
  const active = post.clips.find((c) => c.id === activeId) || post.clips[0];
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const autoplay = useRef(false);
  useEffect(() => { if (autoplay.current) { autoplay.current = false; void videoRef.current?.play().catch(() => {}); } }, [activeId]);
  // Clips autoplay (muted, looped, inline) while at least 60% of the post's media is on screen and pause when it scrolls away; a tap still pauses / plays by hand and wins until the clip leaves the screen. Reduced motion = tap only.
  const userPaused = useRef(false);
  useEffect(() => {
    const v = videoRef.current; const box = v?.parentElement; if (!v || !box || typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => { if (e.intersectionRatio >= 0.6) { if (!userPaused.current) void v.play().catch(() => {}); } else { userPaused.current = false; v.pause(); } }, { threshold: [0, 0.6, 1] });
    io.observe(box); return () => io.disconnect();
  }, [activeId]);
  const toggle = () => { const v = videoRef.current; if (!v) return; if (v.paused) { userPaused.current = false; void v.play().catch(() => {}); } else { userPaused.current = true; v.pause(); } };
  const pick = (id: string) => { if (id !== activeId) { autoplay.current = true; setPlaying(false); setActiveId(id); } else toggle(); };
  const loves = post.loves + (loved ? 1 : 0);
  const playTrailer = () => { setAutoYt(true); setYtNonce((n) => n + 1); articleRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const openActions = () => onAction(buildActions(post, { inPlan, addPlan: () => { if (!inPlan) onTogglePlan(); }, togglePlan: onTogglePlan, playTrailer, notify }));
  const label = actionLabel(post);
  return (
    <article ref={articleRef} id={"wine-" + post.id} className={"wf-post wf-post--" + post.kind} data-example="true">
      <header className="wf-people">
        {pl ? (
          <button type="button" className="wf-author wf-author--btn" onClick={() => onProfile(pl.host.handle)} aria-label={"Open " + pl.host.name + "'s music profile"}>
            <span className="wf-av">{PROFILE_HANDLES.includes(pl.host.handle) ? <img src={profileFor(pl.host.handle).avatar} alt="" draggable={false} /> : post.who[0].toUpperCase()}</span>
            <span className="wf-name">{post.who}{post.verified && <WineSeal title="Verified" />}</span>
          </button>
        ) : (
          <span className="wf-author">
            <span className="wf-av" aria-hidden>{post.who[0].toUpperCase()}</span>
            <span className="wf-name">{post.who}{post.verified && <WineSeal title="Verified" />}</span>
          </span>
        )}
        <span className="wf-example">Example</span>
      </header>
      <div className="wf-stage">
        {pl ? (
          <WineMusicCard pl={pl} title={post.title} who={post.who} onOpenPlayer={() => onOpenPlayer(post)} />
        ) : isYt && active.yt ? (
          <>
            <div className="wf-face wf-face--wide">
              <YtPlayer key={active.id + ":" + ytNonce} id={active.yt.id} title={post.title.split(" · ")[0] + ", " + active.label} poster={active.poster} autoStart={autoYt} className="wf-yt" />
            </div>
            <ul className="wf-sides" aria-label="Trailers">
              {post.clips.map((c) => (
                <li key={c.id}>
                  <button type="button" className={"wf-side" + (c.id === active.id ? " is-on" : "")} aria-pressed={c.id === active.id} aria-label={c.label + " (" + c.creatorHandle + ")"} onClick={() => { if (c.id !== active.id) { setAutoYt(true); setActiveId(c.id); } }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="wf-side-media" src={c.poster} alt="" draggable={false} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
        <div className={"wf-face" + (active.video ? "" : " wf-face--photo")} role={active.video ? "button" : "img"} tabIndex={active.video ? 0 : undefined} aria-label={(active.label ? post.title + ", " + active.label : post.title) + (active.video ? (playing ? ", pause" : ", play") : ", photo")} onClick={toggle} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}>
          {/* five's own player: a plain <video>, no iframe or embed, no link-out on tap */}
          {active.video
            ? <video key={active.id} ref={videoRef} className="wf-media" src={active.video} poster={active.poster} muted loop playsInline preload="metadata" disablePictureInPicture onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img key={active.id} className="wf-media" src={active.poster} alt="" draggable={false} />}
          {active.video && !playing && <span className="wf-play" aria-hidden><PlayIcon /></span>}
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
          </>
        )}
        {first && <button type="button" className="wf-float wf-float--l" aria-label="Menu" onClick={onMenu}><MenuIcon /></button>}
        {first && <button type="button" className="wf-float wf-float--r" aria-label="Add" onClick={onPlus}><PlusIcon /></button>}
      </div>
      <p className="wf-caption"><span className="wf-title">{post.title}</span><span className="wf-label">{active.label}</span></p>
      <div className="wf-joins">
        {pl && <button type="button" className="wf-join wf-join--pl" onClick={() => onJoin({ title: pl.title, playlistUrl: pl.playlistUrl, kind: pl.kind ?? "playlist", jamUrl: pl.jamUrl })} aria-label={"Join the playlist " + pl.title + " in Spotify"}><ServiceGlyph service="spotify" size={16} /> Join playlist</button>}
        {pl?.jamUrl && <button type="button" className="wf-join wf-join--jam" onClick={() => onJoin({ title: pl.title, playlistUrl: pl.playlistUrl, kind: pl.kind ?? "playlist", jamUrl: pl.jamUrl })} aria-label={"Join the Jam for " + pl.title + " in Spotify"}><HeadphonesIcon size={17} /> Join Jam</button>}
        {/* every other post: one contextual button (Watch / Reserve / Tickets / Join) that opens the glass action sheet; Watch on <provider> is a row inside the sheet and only exists with a verified URL (post.watchOn) */}
        {!pl && <button type="button" className="wf-join wf-join--act" onClick={openActions} aria-label={label + ": more ways to take part"}><CtaIcon cta={post.cta} /> {label}</button>}
      </div>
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
          {pl && <span className="wf-pair"><span className="wf-btn wf-btn--svc" role="img" aria-label={SERVICE_LABEL[pl.service] + " playlist"} title={SERVICE_LABEL[pl.service]}><ServiceGlyph service={pl.service} size={22} /></span></span>}
          {pl
            ? <span className="wf-pair"><button type="button" className="wf-btn wf-btn--cta" aria-label="Tap in" title="Tap in" onClick={() => onOpenPlayer(post)}><CtaIcon cta="tapin" /></button></span>
            : <span className="wf-pair"><button type="button" className={"wf-btn wf-btn--cta" + (inPlan ? " is-on" : "")} aria-pressed={inPlan} aria-label={label + (inPlan ? " (in your plans)" : "")} title={label} onClick={openActions}><CtaIcon cta={post.cta} /></button></span>}
          {post.category === "vibe" && !pl && <span className="wf-pair"><button type="button" className="wf-btn wf-btn--music" aria-label="Playlist" title="Playlist" onClick={() => onOpenPlayer(post)}><MusicRowIcon /></button></span>}
        </div>
      </div>
    </article>
  );
}

/* ---- Wine's own dock: same markup, classes, size and slot as the original FloatDock (nana-ui), Plans / Eat / [Cart] / Trips / Vibe, rebuilt here so one extra element can live inside the <nav>.
   Selection motion (v5): Line's dock has none (instant .is-on swap; no sliding indicator exists anywhere in Jesse's repos), so this is new. A single absolutely positioned dark disc (.wf-dock__ind, same size and colour as the .is-on disc) translates to the selected tab's icon: transform 320ms cubic-bezier(0.32, 0.72, 0, 1); glyph and label colour change on the same curve; unselecting fades the disc out in place (180ms); reduced motion = no transitions. */
function WineDock({ items, active, onSelect, pill, onPill, hideLast }: { items: { id: string; label: string; icon: React.ReactNode }[]; active: string; onSelect: (id: string) => void; pill: string; onPill: () => void; hideLast?: boolean }) {
  const nav = useRef<HTMLElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null); // last selected tab's icon box, kept while unselected so the disc fades out in place
  const [snap, setSnap] = useState(true); // true = place without sliding (first selection, or coming from no selection, or a resize)
  const wasOn = useRef(false);
  const measure = () => {
    const ic = active ? nav.current?.querySelector<HTMLElement>('[data-tab="' + active + '"] .ii1-line-dock__icon') : null;
    return ic ? { x: ic.offsetLeft, y: ic.offsetTop } : null;
  };
  useLayoutEffect(() => {
    const m = measure();
    if (m) { setSnap(!wasOn.current); setPos(m); }
    wasOn.current = !!m;
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!active) return;
    const onResize = () => { const m = measure(); if (m) { setSnap(true); setPos(m); } };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const btn = (it: { id: string; label: string; icon: React.ReactNode }) => (
    <button key={it.id} type="button" data-tab={it.id} className={"ii1-line-dock__icon-btn" + (active === it.id ? " is-on" : "") + (hideLast && it.id === "vibe" ? " is-covered" : "")} aria-current={active === it.id ? "page" : undefined} aria-label={it.label} title={it.label} onClick={() => onSelect(it.id)}>
      <span className="ii1-line-dock__icon" aria-hidden>{it.icon}</span>
      <span className="ii1-line-dock__label">{it.label}</span>
    </button>
  );
  return (
    <nav ref={nav} className="ii1-line-dock is-edge-bottom is-horizontal ii1-line-dock--locked wf-dock" aria-label="Wine navigation">
      <span className={"wf-dock__ind" + (active && pos ? " is-visible" : "") + (snap ? " is-snap" : "")} style={pos ? { transform: "translate3d(" + pos.x + "px," + pos.y + "px,0)" } : undefined} aria-hidden />
      {items.slice(0, 2).map(btn)}
      <button type="button" className="ii1-line-dock__drop" aria-label={pill} title={pill} onClick={onPill}>{pill}</button>
      {items.slice(2, 4).map(btn)}
    </nav>
  );
}
const VibeIcon = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9.5 17.4V6.2l9-1.8v11.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /><circle cx="7.3" cy="17.6" r="2.2" stroke="currentColor" strokeWidth="1.55" /><circle cx="16.3" cy="15.8" r="2.2" stroke="currentColor" strokeWidth="1.55" /></svg>;
const PinIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /><circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.55" /></svg>;
const SearchIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.55" /><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>;
type WineTab = "plans" | "eat" | "trips" | "vibe";
const TAB_CATEGORY: Record<Exclude<WineTab, "plans">, WineCategory> = { eat: "savor", trips: "roam", vibe: "vibe" };
const DOCK_ITEMS = [{ id: "plans", label: "Plans", icon: Ico.ticket }, { id: "eat", label: "Eat", icon: Ico.fork2 }, { id: "trips", label: "Trips", icon: Ico.plane }, { id: "vibe", label: "Vibe", icon: VibeIcon }];
const SYNONYMS: Record<WineCategory, string> = { savor: "savor eat restaurant dinner food drinks", watch: "watch film movie show screening festival cinema", vibe: "vibe party music dj set dance", roam: "roam trips trip travel festival game games night", unwind: "unwind book books reading read club stay slow" };
const haystack = (p: WinePost) => [p.title, p.who, p.category, p.kind, SYNONYMS[p.category], ...p.clips.map((c) => c.creatorHandle), p.playlist ? "playlist music tap in " + p.playlist.title + " " + SERVICE_LABEL[p.playlist.service] : ""].join(" ").toLowerCase();
const PLANS_KEY = "five.wine.plans";
const SHARED_KEY = "five.wine.shared";
const PROFILE_HANDLES = ["example_ama", "example_jo", "example_kofi", "example_zoe", "example_you"];

/** Wine feed + its dock. No tab selected = every post (no "All" tab); tap a selected tab again to clear. Cart pill = search (and location). */
export function WineFeed({ onMenu, onPlus, locationLabel, onLocation, posts = WINE_EXAMPLE_POSTS }: { onMenu: () => void; onPlus: () => void; locationLabel: string; onLocation: () => void; posts?: WinePost[] }) {
  const [tab, setTab] = useState<WineTab | null>(null);
  const [plans, setPlans] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [player, setPlayer] = useState<PlayerSource | null>(null);
  const [share, setShare] = useState(false);
  const [shared, setShared] = useState<WinePost[]>([]);
  const [toast, setToast] = useState("");
  const [join, setJoin] = useState<JoinCtx | ActionCtx | null>(null);
  const [atTop, setAtTop] = useState(true); // true = scrolled to the very top: the shared tab bar shows instead of the Wine dock
  const stickyDock = useRef(false);
  const [profile, setProfile] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { try { setPlans(JSON.parse(localStorage.getItem(PLANS_KEY) || "[]")); } catch { /* none saved */ } }, []);
  useEffect(() => { try { setShared((JSON.parse(localStorage.getItem(SHARED_KEY) || "[]") as WinePost[]).filter((x) => x.playlist?.playlistUrl)); } catch { /* none saved */ } }, []);
  const openPlayer = (p: WinePost) => {
    if (p.playlist) setPlayer({ id: p.id, title: p.playlist.title, cover: p.playlist.cover, tracks: p.playlist.tracks, host: p.playlist.host, shared: true, spotifyId: p.playlist.spotifyId, playlistUrl: p.playlist.playlistUrl, jamUrl: p.playlist.jamUrl, kind: p.playlist.kind });
    else setPlayer({ id: p.id, title: p.title.split(" · ")[0].replace("New Year's Eve", "NYE") + " mix", cover: p.clips[0].poster, tracks: EX_TRACKS, host: { name: p.who, handle: p.who, service: "spotify" }, shared: false, playlistUrl: spotifyPlaylistUrl({ title: p.title.split(" · ")[0] + " mix" }), jamUrl: EX_JAM_URL });
  };
  const postShared = (pl: SharedPlaylist) => {
    const post = playlistPost("sh-" + pl.id + "-" + Date.now(), "you.shares", pl, 0, 0);
    setShared((cur) => { const next = [post, ...cur]; try { localStorage.setItem(SHARED_KEY, JSON.stringify(next)); } catch { /* private mode */ } return next; });
    setShare(false); setTab(null); setToast("Posted to Wine (example)"); window.setTimeout(() => setToast(""), 2400); window.scrollTo(0, 0);
  };
  useEffect(() => { if (open) inputRef.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    // ONE dock at a time: scrolled down = Wine dock in the tab bar's slot; at the very top = the shared tab bar (so Line / Pine / Mine stay reachable). CSS does the crossfade (no blur).
    const on = () => { const y = window.scrollY; if (stickyDock.current) { if (y >= 40) stickyDock.current = false; setAtTop(false); return; } setAtTop(y < 12); };
    on(); window.addEventListener("scroll", on, { passive: true }); return () => window.removeEventListener("scroll", on);
  }, []);
  const notify = (m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); };
  const togglePlan = (id: string) => setPlans((cur) => { const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; try { localStorage.setItem(PLANS_KEY, JSON.stringify(next)); } catch { /* private mode */ } return next; });
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = useMemo(() => [...shared, ...posts]
    .filter((p) => !tab || (tab === "plans" ? plans.includes(p.id) : p.category === TAB_CATEGORY[tab]))
    .filter((p) => terms.every((t) => haystack(p).includes(t)))
    .map((p) => ({ ...p, clips: p.clips.filter((c) => c.example || c.source === "instagram_api" || c.source === "pinterest_api") })) // source gate: example clips and API-streamed clips show; every clip keeps creatorHandle + profileUrl (the only link out is the row icon)
    .filter((p) => p.clips.length > 0), [posts, shared, tab, plans, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickTab = (id: string) => {
    stickyDock.current = true; setAtTop(false); // picking a tab scrolls to the top: keep the Wine dock until the person scrolls again
    setTab(tab === id ? null : (id as WineTab));
    // Smooth (not an instant jump) so it never hides the dock's slide; instant only for reduced motion.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const close = () => setOpen(false);
  return (
    <section className="wf-feed" aria-label="Wine" data-top={atTop && !join ? "1" : "0"}>
      {shown.map((p, i) => <WinePostView key={p.id} post={p} first={i === 0} onMenu={onMenu} onPlus={onPlus} inPlan={plans.includes(p.id)} onTogglePlan={() => togglePlan(p.id)} onOpenPlayer={openPlayer} onProfile={setProfile} onJoin={setJoin} onAction={setJoin} notify={notify} />)}
      {shown.length === 0 && (
        <p className="wf-empty">{terms.length ? "No posts match “" + query.trim() + "”." : tab === "plans" ? "No plans yet. Tap the RSVP, tickets, join, book or plan icon on a post to add it here." : "Nothing here yet."}</p>
      )}
      <WineDock items={DOCK_ITEMS} active={tab ?? ""} onSelect={pickTab} pill="Cart" onPill={() => setOpen(true)} hideLast={!!join && !player} />
      {open && (
        <>
          <button type="button" className="wf-search-scrim" aria-label="Close search" onClick={close} />
          <div className="wf-search" role="dialog" aria-label="Search Wine">
            <div className="wf-search__row">
              <label className="wf-search__field">
                <span className="wf-search__ic">{SearchIcon}</span>
                <input ref={inputRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" || e.key === "Enter") close(); }} placeholder="Search title, category or creator" aria-label="Search Wine" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
                {query && <button type="button" className="wf-search__clear" aria-label="Clear" onClick={() => { setQuery(""); inputRef.current?.focus(); }}>×</button>}
              </label>
              <button type="button" className="wf-search__done" onClick={close}>Done</button>
            </div>
            <button type="button" className="wf-search__loc" onClick={() => { close(); onLocation(); }}>
              <span className="wf-search__ic">{PinIcon}</span>
              <span className="wf-search__loc-t"><b>{locationLabel}</b><small>Change location</small></span>
              <i aria-hidden>›</i>
            </button>
            <button type="button" className="wf-search__loc" onClick={() => { close(); setShare(true); }}>
              <span className="wf-search__ic"><MusicRowIcon /></span>
              <span className="wf-search__loc-t"><b>Share a playlist</b><small>Paste a Spotify playlist, Blend or Jam link</small></span>
              <i aria-hidden>›</i>
            </button>
            <p className="wf-search__count" aria-live="polite">{terms.length ? shown.length + (shown.length === 1 ? " post" : " posts") : "Try dinner, film, party, trip, book or a creator name"}</p>
          </div>
        </>
      )}
      {player && <WinePlayer source={player} onClose={() => setPlayer(null)} onShare={() => setShare(true)} onJoin={setJoin} />}
      {profile && !player && <WineProfile handle={profile} onClose={() => setProfile(null)} />}
      {join && <WineJoinSheet ctx={join} top={!!player} onClose={() => setJoin(null)} onShare={() => setShare(true)} onToast={notify} />}
      {share && <WineShareSheet onClose={() => setShare(false)} onPost={postShared} />}
      {toast && <div className="wf-toast" role="status">{toast}</div>}
    </section>
  );
}
