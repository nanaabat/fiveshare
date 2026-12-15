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
import { buildActions, actionLabel, shareLink, postUrl } from "./wine-actions";
import type { ActionCtx } from "./wine-join-sheet";
import { BUNDLED, CITIES, CITY_KEY, GEO_ASK_KEY, TASTE_KEY, DEFAULT_TASTE, buildFeed, cityById, cityByName, fetchGeo, geolocate, loadWinePosts, nearestCity, profileCity, ymd, GROUP_LABEL, type WineCity } from "./wine-data";
import { WineTripSheet, WineSplitSheet, FRIENDS } from "./wine-trip";
import { WineCartPanel, WineCreateListSheet, LISTS_KEY, CART_KEY, CART_THEME_KEY, type CartTheme, itemFromPost, ingredientItems, type CartItem } from "./wine-cart";
import { EX_TRACKS, EX_FRIENDS, EX_JAM_URL, SERVICE_LABEL, sharedFrom, spotifyPlaylistUrl, track, type PlayerSource, type SharedPlaylist, type JoinCtx, profileFor } from "./wine-music-services";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

export type WineCta = "rsvp" | "tickets" | "join" | "table" | "trip" | "tapin" | "cook" | "list";
export type WineKind = "party" | "trip" | "film" | "game" | "dinner" | "books" | "music" | "list" | "recipe";
/** v10 content groups (the catalog's "group"). Prime / K-drama / Games / Theater / Restaurants / Events / Trips / Recipes; "list" = a user list post; "music" = shared playlists. */
export type WineGroup = "prime" | "kdrama" | "game" | "theater" | "restaurant" | "event" | "trip" | "recipe" | "music" | "list";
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
  mood?: boolean; // v10: a licensed mood clip / image of the genre (NOT the restaurant's / venue's own media); the card says so and credits the creator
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
  /* v10 (data-driven, see wine-post.schema.json): */
  date?: string; group?: WineGroup; city?: string | null; address?: string;
  links?: { watchOn?: { label: string; url: string }; reserve?: string; menu?: string; tickets?: string; site?: string; source?: string };
  engagement?: { tapins: number; going: number; chain: number; loves: number; sends: number; example: boolean };
  rating?: { score: number; scale: number; count?: number; source: string; url: string; asOf: string };
  sources?: { label: string; url: string; checked: string }[];
  trip?: { destination: string; iata: string; start: string; end: string; estTotal: number; exampleDates?: boolean; exampleTotal?: boolean; note?: string };
  recipe?: { author: string; url: string; servings?: string; ingredients: string[] };
  tags?: string[];
  local?: boolean; // a list posted from this device (not yet on the server)
  list?: { type: string; items: CartItem[]; audience: "everyone" | "followers"; cover: string };
  worth?: { city: string; why: string }; // set by the feed builder: a "Worth the trip" pick from another city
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
const SEED_ZOE = sharedFrom({ id: "pregame", service: "spotify", title: "Pregame Heat", owner: "Zoe", cover: art("rest", 12), tracks: T("d1", "d2", "b1", "c1", "b2"), example: true }, EX_FRIENDS[1], undefined);
const SEED_KOFI = sharedFrom({ id: "candle", service: "spotify", title: "Candlelight Course", owner: "Kofi", cover: art("dinner", 3), tracks: T("c3", "a2", "c2", "b3"), example: true }, EX_FRIENDS[2], undefined, "collaborative");

/** v10: the feed is the dated catalog (src/fs/wine-catalog.json, loaded through wine-data.ts). Only the three shared-playlist examples stay here (dated so past days drop off). */
export const WINE_EXAMPLE_POSTS: WinePost[] = [
  { ...playlistPost("ex-pl-ama", "ama.plays", SEED_AMA, 4, 1), date: "2026-12-15", group: "music", city: null },
  { ...playlistPost("ex-pl-zoe", "zoe.mixes", SEED_ZOE, 7, 2), date: "2026-12-19", group: "music", city: null },
  { ...playlistPost("ex-pl-kofi", "kofi.listens", SEED_KOFI, 2, 0), date: "2026-12-24", group: "music", city: null },
];

/* ---- icons: nana's own (VaultTraceIcon, Ii1HeartIcon, Ii1ForkActionIcon, Ii1ShareIcon, VaultsFloatingDock) ---- */
const TraceIcon = ({ size = 24 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.6" /><path d="M7.5 15.5 10 10.5l3 3 3.5-5M14 8.5h2.5V11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const HeartIcon = ({ filled = false }: { filled?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 7.5a3.8 3.8 0 0 1 7 3.3C19 15.6 12 20 12 20Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={filled ? "currentColor" : "none"} /></svg>;
const ForkIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="6" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="18" cy="6" r="2.25" stroke="currentColor" strokeWidth="1.55" /><circle cx="6" cy="18" r="2.25" stroke="currentColor" strokeWidth="1.55" /><path d="M6 8.25v7.5M18 8.25v1.5A5.25 5.25 0 0 1 12.75 15H6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const ShareIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round" /></svg>;
const ctaFor = (p: WinePost): WineCta | "play" => (p.group === "prime" || p.group === "kdrama" || p.group === "game" ? "play" : p.cta);
const CtaIcon = ({ cta }: { cta: WineCta | "play" }) => {
  const p = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
  const st = { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (cta === "tapin") return <HeadphonesIcon size={26} />;
  if (cta === "play") return <svg {...p}><circle cx="12" cy="12" r="8.4" {...st} /><path d="M10.2 8.9v6.2l5.1-3.1-5.1-3.1Z" {...st} /></svg>;
  if (cta === "cook") return <svg {...p}><path d="M5 11h14v5.5A3.5 3.5 0 0 1 15.5 20h-7A3.5 3.5 0 0 1 5 16.5V11ZM3.5 11h17M9 7.5c0-1 1-1.2 1-2.2M13 7.5c0-1 1-1.2 1-2.2" {...st} /></svg>;
  if (cta === "list") return <svg {...p}><path d="M9 6.5h10M9 12h10M9 17.5h10M5 6.5h.01M5 12h.01M5 17.5h.01" {...st} /></svg>;
  if (cta === "rsvp") return <svg {...p}><rect x="4" y="5.5" width="16" height="14.5" rx="3" {...st} /><path d="M4 10.2h16M8.5 3.5v4M15.5 3.5v4M9.2 15l2.1 2.1 3.8-4" {...st} /></svg>;
  if (cta === "tickets") return <svg {...p}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v2a2 2 0 0 0 0 3v2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 15.5v-2a2 2 0 0 0 0-3v-2Z" {...st} /><path d="M14 7v10" stroke="currentColor" strokeWidth="1.55" strokeDasharray="1.8 2.2" /></svg>;
  if (cta === "join") return <svg {...p}><circle cx="10" cy="8.6" r="3.4" {...st} /><path d="M3.8 19.6c1.3-3 3.4-4.4 6.2-4.4s4.2.9 5.2 2.4M18 9v6M15 12h6" {...st} /></svg>;
  if (cta === "table") return <svg {...p}><path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M16.5 3c-1.7 1.4-2.5 3.6-2.5 6 0 1.8.8 3 2.5 3V21" {...st} /></svg>;
  return <svg {...p}><path d="M3 13.5 21 4l-4.5 16-4.2-5.2L8 17v-4.2L3 13.5Z" {...st} /></svg>;
};
const CTA_LABEL: Record<WineCta, string> = { rsvp: "RSVP", tickets: "Get tickets", join: "Join", table: "Book a table", trip: "Plan trip", tapin: "Tap in", cook: "Cook", list: "List" };
const MenuIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 7.5h14M5 12h14M5 16.5h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;
const PlusIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const PlayIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" /></svg>;

/** Jesse's verified badge (v10): an orange sunburst seal. Filled burnt-orange disc (#C9562B), a thin lighter ring inside the edge, 12 short rounded rays (#E8693C), bold white rounded check. Inline SVG; every verified tick in Wine uses it. */
export function WineSeal({ title = "Verified", size = 18 }: { title?: string; size?: number }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg className="wf-seal" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={title}>
      <title>{title}</title>
      {rays.map((deg) => { const r = (deg * Math.PI) / 180; return <line key={deg} className="wf-seal__ray" x1={12 + Math.sin(r) * 9.9} y1={12 - Math.cos(r) * 9.9} x2={12 + Math.sin(r) * 11.7} y2={12 - Math.cos(r) * 11.7} strokeWidth="1.7" strokeLinecap="round" />; })}
      <circle className="wf-seal__fill" cx="12" cy="12" r="8.9" />
      <circle className="wf-seal__ring" cx="12" cy="12" r="7.6" fill="none" strokeWidth="0.8" />
      <path className="wf-seal__check" d="M7.9 12.3 10.7 15.1 16.2 9" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---- v10: engagement row (Line style) ---- */
export type Eng = { tapped?: boolean; reposted?: boolean; vis?: "friends" | "public" };
type PostX = { eng: Eng; setEng: (p: Partial<Eng>) => void; inCart: boolean; toggleCart: () => void; addIngredients: () => void; openTrip: () => void; from: WineCity | null };
const fmtCount = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n));
/** Line's own Tap in icon (CIco.tapin in nana-line.tsx): heart-pin with a check. */
const TapInIcon = ({ on = false }: { on?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /><path d="m9.4 10.1 1.8 1.8 3.5-3.6" stroke={on ? "#000" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const InviteIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="10" cy="8.6" r="3.4" stroke="currentColor" strokeWidth="1.55" /><path d="M3.8 19.6c1.3-3 3.4-4.4 6.2-4.4s4.2.9 5.2 2.4M18 9v6M15 12h6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const SaveIcon = ({ on = false }: { on?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7 4.5h10a1 1 0 0 1 1 1V20l-6-4-6 4V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /></svg>;
const AVATARS = ["ama", "jo", "kofi", "you", "zoe"];
function EngRow({ post, x, inPlan, onTogglePlan, onShare, platforms, active }: { post: WinePost; x: PostX; inPlan: boolean; onTogglePlan: () => void; onShare: () => void; platforms: WinePlatform[]; active: WineClip }) {
  const e = post.engagement || { tapins: 0, going: 0, chain: 0, loves: 0, sends: 0, example: false };
  const tap = e.tapins + (x.eng.tapped ? 1 : 0); const chain = e.chain + (x.eng.reposted ? 1 : 0); const plus = Math.max(0, e.going - 3) + (x.eng.tapped ? 1 : 0);
  return (
    <div className="wf-rail wf-rail--eng">
      <div className="wf-actions">
        <span className="wf-pair"><button type="button" className={"wf-btn" + (x.eng.tapped ? " is-on" : "")} aria-pressed={!!x.eng.tapped} aria-label={x.eng.tapped ? "Tapped in" : "Tap in"} title="Tap in" onClick={() => x.setEng({ tapped: !x.eng.tapped })}><TapInIcon on={!!x.eng.tapped} /></button><span className="wf-count">{fmtCount(tap)}</span></span>
        {e.going > 0 && <span className="wf-pair wf-going" aria-label={e.going + " going" + (e.example ? " (example)" : "")}>
          <span className="wf-stack" aria-hidden>{AVATARS.slice(0, 3).map((a) => /* eslint-disable-next-line @next/next/no-img-element */ <img key={a} src={BASE + "/wine-example/avatar/" + a + ".jpg"} alt="" draggable={false} />)}</span><span className="wf-count">+{fmtCount(plus)}</span></span>}
        <span className="wf-pair"><button type="button" className="wf-btn" aria-label="Invite" title="Invite" onClick={onShare}><InviteIcon /></button></span>
        <span className="wf-pair"><button type="button" className={"wf-btn" + (inPlan ? " is-on" : "")} aria-pressed={inPlan} aria-label={inPlan ? "Saved" : "Save"} title="Save" onClick={onTogglePlan}><SaveIcon on={inPlan} /></button></span>
        <span className="wf-pair"><button type="button" className={"wf-btn" + (x.eng.reposted ? " is-on" : "")} aria-pressed={!!x.eng.reposted} aria-label={x.eng.reposted ? "Reposted" : "Repost"} title="Repost" onClick={() => x.setEng({ reposted: !x.eng.reposted })}><ForkIcon /></button>{chain > 0 && <span className="wf-count">{chain}</span>}</span>
        <span className="wf-pair"><button type="button" className="wf-btn" aria-label="Share" title="Share" onClick={onShare}><ShareIcon /></button></span>
        {platforms.map((pl) => { const src = active.platform === pl ? active : post.clips.find((c) => c.platform === pl)!; const name = pl === "instagram" ? "Instagram" : "Pinterest";
          return <span className="wf-pair" key={pl}><a className="wf-btn wf-btn--brand" href={src.profileUrl} target="_blank" rel="noopener noreferrer" aria-label={name + " profile of @" + src.creatorHandle} title={name + " profile"}><PlatformGlyph platform={pl} size={20} /></a></span>; })}
      </div>
    </div>
  );
}

function WinePostView({ post, first, onMenu, onPlus, inPlan, onTogglePlan, onOpenPlayer, onProfile, onJoin, onAction, notify, x }: { x: PostX; post: WinePost; first: boolean; onMenu: () => void; onPlus: () => void; inPlan: boolean; onTogglePlan: () => void; onOpenPlayer: (p: WinePost) => void; onProfile: (handle: string) => void; onJoin: (c: JoinCtx) => void; onAction: (c: ActionCtx) => void; notify: (m: string) => void }) {
  const [activeId, setActiveId] = useState(post.clips[0].id);
  const [loved, setLoved] = useState(false);
  const [forked, setForked] = useState(false);
  const pl = post.playlist;
  const isYt = !!post.clips[0].yt;
  const [ytNonce, setYtNonce] = useState(0);
  const articleRef = useRef<HTMLElement>(null);
  const [autoYt, setAutoYt] = useState(false); // true once a side trailer was tapped: that trailer starts straight away (the tap was ours)
  const platforms = pl || isYt ? [] : (["instagram", "pinterest"] as WinePlatform[]).filter((p) => post.clips.some((c) => c.platform === p && !c.mood)); // creator-profile icons only for real creator media; mood clips / trailers have none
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
  const openActions = () => { if (post.group === "trip" && post.trip) { x.openTrip(); return; } onAction(buildActions(post, { inPlan, addPlan: () => { if (!inPlan) onTogglePlan(); }, togglePlan: onTogglePlan, playTrailer, notify, inCart: x.inCart, toggleCart: x.toggleCart, addIngredients: x.addIngredients })); };
  const sharePost = () => void shareLink(post.title, postUrl(post), notify);
  const label = actionLabel(post);
  return (
    <article ref={articleRef} id={"wine-" + post.id} className={"wf-post wf-post--" + post.kind + (post.group ? " wf-post--g-" + post.group : "")} data-example={post.local ? undefined : "true"}>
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
        {post.worth && <span className="wf-worth">Worth the trip · {post.worth.city}</span>}
        <span className={"wf-example" + (post.local ? " wf-example--you" : "")}>{post.local ? (post.list?.audience === "followers" ? "Followers" : "Everyone") : post.engagement ? "Example counts" : "Example"}</span>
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
      {post.list && <ol className="wf-list">{post.list.items.slice(0, 6).map((it) => <li key={it.id}>{it.title}<small>{it.sub}</small></li>)}{post.list.items.length > 6 && <li className="wf-list__more">+{post.list.items.length - 6} more</li>}</ol>}
      {(post.rating || post.worth || active.credit?.mood || post.trip) && <p className="wf-meta">
        {post.rating && <span className="wf-meta__row"><b>{post.rating.score.toFixed(1)}</b>{post.rating.scale === 5 ? " / 5" : " / " + post.rating.scale}{post.rating.count ? " (" + post.rating.count.toLocaleString("en-US") + ")" : ""} · <a href={post.rating.url} target="_blank" rel="noopener noreferrer">{post.rating.source}</a>, {new Date(post.rating.asOf + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}
        {post.worth && <span className="wf-meta__row">Because you like {post.worth.why} (example taste profile)</span>}
        {post.trip && <span className="wf-meta__row">Dates and price are examples · est. {"$"}{post.trip.estTotal.toLocaleString("en-US")} total</span>}
        {active.credit?.mood && <span className="wf-meta__row wf-meta__row--cr">Mood {active.video ? "clip" : "image"} by <a href={active.credit.pageUrl} target="_blank" rel="noopener noreferrer">{active.credit.creator}</a> · {active.credit.site}, not {post.group === "recipe" ? "the author's photo" : post.group === "trip" ? "this trip's own" : "the venue's own"}</span>}
      </p>}
      <div className="wf-joins">
        {pl && <button type="button" className="wf-join wf-join--pl" onClick={() => onJoin({ title: pl.title, playlistUrl: pl.playlistUrl, kind: pl.kind ?? "playlist", jamUrl: pl.jamUrl })} aria-label={"Join the playlist " + pl.title + " in Spotify"}><ServiceGlyph service="spotify" size={16} /> Join playlist</button>}
        {pl?.jamUrl && <button type="button" className="wf-join wf-join--jam" onClick={() => onJoin({ title: pl.title, playlistUrl: pl.playlistUrl, kind: pl.kind ?? "playlist", jamUrl: pl.jamUrl })} aria-label={"Join the Jam for " + pl.title + " in Spotify"}><HeadphonesIcon size={17} /> Join Jam</button>}
        {/* every other post: one contextual button (Watch / Reserve / Tickets / Join) that opens the glass action sheet; Watch on <provider> is a row inside the sheet and only exists with a verified URL (post.watchOn) */}
        {!pl && !post.local && <button type="button" className="wf-join wf-join--act" onClick={openActions} aria-label={label + ": more ways to take part"}><CtaIcon cta={ctaFor(post)} /> {label}</button>}
        {!post.local && <button type="button" className={"wf-join wf-join--add" + (x.inCart ? " is-on" : "")} aria-pressed={x.inCart} aria-label={x.inCart ? "In your cart" : "Add to cart"} onClick={x.toggleCart}>{x.inCart ? "✓ In cart" : "+ Add"}</button>}
      </div>
      {!pl && <EngRow post={post} x={x} inPlan={inPlan} onTogglePlan={onTogglePlan} onShare={sharePost} platforms={platforms} active={active} />}
      {pl && <div className="wf-rail">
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
        </div>
      </div>}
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
const ENG_KEY = "five.wine.eng";
const PROFILE_HANDLES = ["example_ama", "example_jo", "example_kofi", "example_zoe", "example_you"];

/** Wine feed + its dock. No tab selected = every post (no "All" tab); tap a selected tab again to clear. Cart pill = the creation hub: search the whole catalog, location, add to cart, make a list.
    v10: dated posts from the catalog (bundled JSON + /api/wine/feed when it exists), restaurants and events by the chosen city, ~1 in 6 "Worth the trip" picks from other cities. */
export function WineFeed({ onMenu, onPlus, locationLabel, posts = WINE_EXAMPLE_POSTS }: { onMenu: () => void; onPlus: () => void; locationLabel: string; onLocation: () => void; posts?: WinePost[] }) {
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
  const [today, setToday] = useState("");
  const [catalog, setCatalog] = useState<WinePost[]>(BUNDLED);
  const [cityId, setCityId] = useState<string>("nyc");
  const [cityKnown, setCityKnown] = useState(false);
  const [geoCard, setGeoCard] = useState(false);
  const [taste, setTaste] = useState<string[]>(DEFAULT_TASTE);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [lists, setLists] = useState<WinePost[]>([]);
  const [engMap, setEngMap] = useState<Record<string, Eng>>({});
  const [tripFor, setTripFor] = useState<WinePost | null>(null);
  const [splitFor, setSplitFor] = useState<WinePost | null>(null);
  const [makeOpen, setMakeOpen] = useState(false);
  const [cartTheme, setCartTheme] = useState<CartTheme>("dark");
  const city = cityById(cityId);
  const notify = (m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); };
  const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
  const load = <T,>(key: string, d: T): T => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
  useEffect(() => {
    setToday(ymd(new Date()));
    setPlans(load<string[]>(PLANS_KEY, [])); setCart(load<CartItem[]>(CART_KEY, [])); setLists(load<WinePost[]>(LISTS_KEY, [])); setEngMap(load<Record<string, Eng>>(ENG_KEY, {})); setTaste(load<string[]>(TASTE_KEY, DEFAULT_TASTE)); try { if (localStorage.getItem(CART_THEME_KEY) === "light") setCartTheme("light"); } catch { /* default dark */ }
    setShared((load<WinePost[]>(SHARED_KEY, [])).filter((x) => x.playlist?.playlistUrl));
    // city: saved pick > profile city > IP geo (/api/geo, silent if absent) > soft prompt card (browser geolocation) > New York
    let saved: string | null = null; try { saved = localStorage.getItem(CITY_KEY); } catch { /* none */ }
    if (saved && cityById(saved)) { setCityId(saved); setCityKnown(true); return; }
    const pc = profileCity(); const pcc = pc ? cityByName(pc) : null; if (pcc) { setCityId(pcc.id); setCityKnown(true); return; }
    let live = true;
    void fetchGeo().then((g) => { if (!live) return; const c = g ? nearestCity(g.lat, g.lon) || cityByName(g.city) : null; if (c) { setCityId(c.id); setCityKnown(true); } else { try { if (!localStorage.getItem(GEO_ASK_KEY)) setGeoCard(true); } catch { setGeoCard(true); } } });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!today) return; let live = true; void loadWinePosts(cityId, today).then((r) => { if (live) setCatalog(r.posts); }); return () => { live = false; }; }, [cityId, today]);
  const chooseCity = (c: WineCity, announce = true) => { setCityId(c.id); setCityKnown(true); setGeoCard(false); try { localStorage.setItem(CITY_KEY, c.id); localStorage.setItem(GEO_ASK_KEY, "1"); } catch { /* private mode */ } if (announce) notify("Showing " + c.short); };
  const useMyLocation = async (fromCard = false) => {
    const g = await geolocate(); try { localStorage.setItem(GEO_ASK_KEY, "1"); } catch { /* private mode */ }
    const c = g ? nearestCity(g.lat, g.lon) : null;
    if (c) { chooseCity(c); setOpen(false); window.scrollTo(0, 0); } else { setGeoCard(false); notify(g ? "No Wine city near you yet. Pick one from the list" : "Location is off. Pick a city from the list"); if (!fromCard) setOpen(true); }
  };
  const openPlayer = (p: WinePost) => {
    if (p.playlist) setPlayer({ id: p.id, title: p.playlist.title, cover: p.playlist.cover, tracks: p.playlist.tracks, host: p.playlist.host, shared: true, spotifyId: p.playlist.spotifyId, playlistUrl: p.playlist.playlistUrl, jamUrl: p.playlist.jamUrl, kind: p.playlist.kind });
    else setPlayer({ id: p.id, title: p.title.split(" · ")[0].replace("New Year's Eve", "NYE") + " mix", cover: p.clips[0].poster, tracks: EX_TRACKS, host: { name: p.who, handle: p.who, service: "spotify" }, shared: false, playlistUrl: spotifyPlaylistUrl({ title: p.title.split(" · ")[0] + " mix" }), jamUrl: EX_JAM_URL });
  };
  const postShared = (pl: SharedPlaylist) => {
    const post = { ...playlistPost("sh-" + pl.id + "-" + Date.now(), "you.shares", pl, 0, 0), date: today, group: "music" as WineGroup, city: null };
    setShared((cur) => { const next = [post, ...cur]; save(SHARED_KEY, next); return next; });
    setShare(false); setTab(null); notify("Posted to Wine (example)"); window.scrollTo(0, 0);
  };
  useEffect(() => { if (open) inputRef.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    // ONE dock at a time: scrolled down = Wine dock in the tab bar's slot; at the very top = the shared tab bar (so Line / Pine / Mine stay reachable). CSS does the crossfade (no blur).
    const on = () => { const y = window.scrollY; if (stickyDock.current) { if (y >= 40) stickyDock.current = false; setAtTop(false); return; } setAtTop(y < 12); };
    on(); window.addEventListener("scroll", on, { passive: true }); return () => window.removeEventListener("scroll", on);
  }, []);
  const togglePlan = (id: string) => setPlans((cur) => { const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; save(PLANS_KEY, next); return next; });
  const chooseCartTheme = (t: CartTheme) => { setCartTheme(t); try { localStorage.setItem(CART_THEME_KEY, t); } catch { /* private mode */ } };
  const toggleCart = (it: CartItem) => setCart((cur) => { const next = cur.some((c) => c.id === it.id) ? cur.filter((c) => c.id !== it.id) : [...cur, it]; save(CART_KEY, next); return next; });
  const removeCart = (id: string) => setCart((cur) => { const next = cur.filter((c) => c.id !== id); save(CART_KEY, next); return next; });
  const addIngredients = (p: WinePost) => setCart((cur) => { const add = ingredientItems(p).filter((i) => !cur.some((c) => c.id === i.id)); const next = [...cur, ...add]; save(CART_KEY, next); notify(add.length ? "Added " + add.length + " ingredients to your cart" : "Ingredients already in your cart"); return next; });
  const setEng = (id: string, patch: Partial<Eng>) => setEngMap((cur) => { const next = { ...cur, [id]: { ...cur[id], ...patch } }; save(ENG_KEY, next); return next; });
  const cartIds = useMemo(() => new Set(cart.map((c) => c.id)), [cart]);
  const allPosts = useMemo(() => [...catalog, ...posts.filter((p) => !catalog.some((c) => c.id === p.id))], [catalog, posts]);
  const items = useMemo(() => !today ? [] : buildFeed([...lists, ...shared, ...allPosts].map((p) => ({ ...p, clips: p.clips.filter((c) => c.example || c.source === "instagram_api" || c.source === "pinterest_api") })).filter((p) => p.clips.length > 0), // source gate: example clips and API-streamed clips show
    { city: tab === "plans" ? "*" : cityId, today, taste, worth: !tab, keep: (p) => !tab || (tab === "plans" ? plans.includes(p.id) : p.category === TAB_CATEGORY[tab]) }), [lists, shared, allPosts, tab, plans, cityId, today, taste]);
  const pickTab = (id: string) => {
    stickyDock.current = true; setAtTop(false); // picking a tab scrolls to the top: keep the Wine dock until the person scrolls again
    setTab(tab === id ? null : (id as WineTab));
    // Smooth (not an instant jump) so it never hides the dock's slide; instant only for reduced motion.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const close = () => setOpen(false);
  const firstPost = items.findIndex((i) => i.kind === "post");
  const tripEng = tripFor ? engMap[tripFor.id] || {} : {};
  const sheetOpen = !!join || !!tripFor || !!splitFor;
  return (
    <section className="wf-feed" aria-label="Wine" data-top={atTop && !sheetOpen ? "1" : "0"}>
      {geoCard && !tab && (
        <aside className="wf-geo" aria-label="Location">
          <span className="wf-geo__ic">{PinIcon}</span>
          <span className="wf-geo__t"><b>See what's near you</b><small>Restaurants and events follow your city. Showing New York for now.</small></span>
          <button type="button" className="wf-geo__go" onClick={() => void useMyLocation(true)}>Use my location</button>
          <button type="button" className="wf-geo__no" aria-label="Not now" onClick={() => { setGeoCard(false); try { localStorage.setItem(GEO_ASK_KEY, "1"); } catch { /* private mode */ } }}>×</button>
        </aside>
      )}
      {items.map((it, i) => it.kind === "day"
        ? <h2 key={it.key} className="wf-day">{it.label}</h2>
        : <WinePostView key={it.post.id + (it.post.worth ? ":w" : "")} post={it.post} first={i === firstPost} onMenu={onMenu} onPlus={onPlus} inPlan={plans.includes(it.post.id)} onTogglePlan={() => togglePlan(it.post.id)} onOpenPlayer={openPlayer} onProfile={setProfile} onJoin={setJoin} onAction={setJoin} notify={notify}
            x={{ eng: engMap[it.post.id] || {}, setEng: (pt) => setEng(it.post.id, pt), inCart: cartIds.has(it.post.id), toggleCart: () => toggleCart(itemFromPost(it.post)), addIngredients: () => addIngredients(it.post), openTrip: () => setTripFor(it.post), from: city }} />)}
      {items.length === 0 && today && (
        <p className="wf-empty">{tab === "plans" ? "No plans yet. Tap the bookmark on a post to add it here." : "Nothing here yet."}</p>
      )}
      <WineDock items={DOCK_ITEMS} active={tab ?? ""} onSelect={pickTab} pill={cart.length ? "Cart " + cart.length : "Cart"} onPill={() => setOpen(true)} hideLast={sheetOpen && !player} />
      {open && (
        <WineCartPanel theme={cartTheme} onTheme={chooseCartTheme} posts={allPosts} query={query} setQuery={setQuery} cart={cart} inCart={(id) => cartIds.has(id)} toggle={toggleCart} remove={removeCart} city={cityKnown || city ? city : null} locLabel={city ? city.name : locationLabel}
          onPickCity={(c) => { chooseCity(c); setOpen(false); window.scrollTo(0, 0); }} onUseMyLocation={() => void useMyLocation()} onMakeList={() => { setOpen(false); setMakeOpen(true); }} onShareList={() => { close(); setShare(true); }} onClose={close} inputRef={inputRef} />
      )}
      {makeOpen && <WineCreateListSheet theme={cartTheme} cart={cart} today={today} onClose={() => setMakeOpen(false)} onPost={(p) => {
        setLists((cur) => { const next = [p, ...cur]; save(LISTS_KEY, next); return next; });
        const used = new Set(p.list!.items.map((i) => i.id)); setCart((cur) => { const next = cur.filter((c) => !used.has(c.id)); save(CART_KEY, next); return next; });
        setMakeOpen(false); setTab(null); setQuery(""); window.scrollTo(0, 0); notify("Posted to your Wine");
      }} />}
      {tripFor && tripFor.trip && <WineTripSheet post={tripFor} from={city} st={{ tapped: !!tripEng.tapped, vis: tripEng.vis || "friends", reposted: !!tripEng.reposted }} going={tripFor.engagement?.going ?? 0} inCart={cartIds.has(tripFor.id)}
        onTap={() => setEng(tripFor.id, { tapped: !tripEng.tapped })} onVis={(v) => setEng(tripFor.id, { vis: v })} onRepost={() => { setEng(tripFor.id, { reposted: !tripEng.reposted }); notify(tripEng.reposted ? "Repost removed" : "Reposted so others can join"); }}
        onSplit={() => { setSplitFor(tripFor); setTripFor(null); }} onCart={() => toggleCart(itemFromPost(tripFor))} onShare={() => { void shareLink(tripFor.title, postUrl(tripFor), notify); }} onClose={() => setTripFor(null)} />}
      {splitFor && splitFor.trip && <WineSplitSheet post={splitFor} tapped={!!(engMap[splitFor.id] || {}).tapped} going={Math.min(FRIENDS.length, 3)} onClose={() => setSplitFor(null)} notify={notify} />}
      {player && <WinePlayer source={player} onClose={() => setPlayer(null)} onShare={() => setShare(true)} onJoin={setJoin} />}
      {profile && !player && <WineProfile handle={profile} onClose={() => setProfile(null)} />}
      {join && <WineJoinSheet ctx={join} top={!!player} onClose={() => setJoin(null)} onShare={() => setShare(true)} onToast={notify} />}
      {share && <WineShareSheet onClose={() => setShare(false)} onPost={postShared} />}
      {toast && <div className="wf-toast" role="status">{toast}</div>}
    </section>
  );
}
