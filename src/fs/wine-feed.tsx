"use client";
/* Wine feed (draft). Layout, spacing, radii, type and icons are taken from nanaabat/nana (new/esi): VerseVaultPost.tsx, VaultEngagementRail.tsx,
   PaidPlanMark.tsx and the .esi-verse-post / .esi-vault-rail / .esi-vaults-dock--phone rules (root font-size 15px), checked against the
   reference screenshot. Wine is for going out and doing things, so every post is one experience: a main video clip plus side clips of people who were there.
   EXAMPLE DATA ONLY: every post, name, count, handle, URL, image and video below is fake placeholder content (art from scripts/wine-example-art.py, 3 second
   loops made from it with ffmpeg in public/wine-example/video). Nothing is scraped, embedded or iframed from Instagram or Pinterest: the main card is five's own
   plain <video> (tap to play or pause, no link-out). Only the Instagram / Pinterest icon in the engagement row leaves five, to the creator's profile in a new tab.
   Real clips replace WINE_EXAMPLE_POSTS later, and only with source "instagram_api" or "pinterest_api" (streamed from the API media URL, never downloaded or re-hosted). No blur anywhere. */
import { realFaces, type Face } from "./social-proof";
import { isBrandAvatar, filledLogoUrl } from "./brand-avatar";
import { lineFallbackAv } from "./avatar";
import { useEffect, useLayoutEffect, useCallback, useMemo, useRef, useState } from "react";
import "../app/wine-feed.css";
import { PlatformGlyph, type WinePlatform } from "./wine-brand-icons";
import { Ico } from "./nana-ui";
import { WINE_CREDITS, type WineCredit } from "./wine-credits";
import { WinePlayer, WineShareSheet, MusicRowIcon, HeadphonesIcon, ServiceGlyph } from "./wine-music";
import { WineProfile } from "./wine-profile";
import { PaidPlanMarkGlyph } from "./wine-seal";
import { WineJoinSheet } from "./wine-join-sheet";
import { WineYt, WineVid, ytPoster } from "./wine-yt";
import { FiveBar, BrandLink } from "./five-bar";
import awardsJson from "./wine-playlists.json";
import bookListsJson from "./wine-booklists.json";
import { WineMusicCard } from "./wine-music-card";
import { WineMusicHero, heroStill } from "./wine-music-hero";
import { WineListBuilder, WineListCard, type ListItem } from "./wine-list-builder";
import type { MusicTrack as HeroTrack } from "./wine-music-services";
import { WineViewer } from "./wine-viewer";
import { usePullRefresh, PullSpinner } from "./pull-refresh";
import { buildActions, actionLabel, shareLink, postUrl } from "./wine-actions";
import type { ActionCtx } from "./wine-join-sheet";
import { BUNDLED, CITIES, CITY_KEY, GEO_ASK_KEY, TASTE_KEY, DEFAULT_TASTE, buildFeed, cityById, cityByName, fetchGeo, geolocate, loadWinePosts, nearestCity, profileCity, ymd, GROUP_LABEL, railFor, shortTitle, featuredName, lcName, type RailItem, type WineCity } from "./wine-data";
import { WineTripSheet, WineSplitSheet, FRIENDS } from "./wine-trip";
import { WineCartPanel, LISTS_KEY, CART_KEY, CART_THEME_KEY, type CartTheme, itemFromPost, ingredientItems, type CartItem } from "./wine-cart";
import type { MusicTrack } from "./wine-music-services";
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
  short?: boolean; // v12: a vertical YouTube Short (traveler clip), played in YouTube's own embed, cropped to fill the 4:5 card
  creator?: WineCreator; // v12: the clip's creator (experience posts): header shows them when this clip is active
  theme?: string; // v12: caption for this clip when it comes from another themed post
  still?: { credit: string; url: string }; // v11: where a clean show still comes from (official press still, or a frame of the official trailer); shown in the action-sheet info
  credit?: WineCredit; // media-file credit for the EXAMPLE loops: where the actual file came from (v6: real Pexels stock footage, Pexels License; credits also in public/wine-example/CREDITS.md)
};
/** v12: creator of an embedded traveler clip. */
export type WineCreator = { handle: string; name?: string; url: string; avatar?: string; platform?: "youtube" | "tiktok" };
export type WinePost = {
  /** v12: who actually published this list (e.g. Barack Obama via the Obama Foundation, the Recording Academy). Header = maker; "via" credit + link in the caption. Never implies they post on five. */
  maker?: { name: string; avatar: string; url: string; via: string };
  theme?: string; // v12: experience posts: the caption ("Girls trip · Cancún"); the header is the clip creator
  creator?: WineCreator;
  railTheme?: string;
  id: string; kind: WineKind; category: WineCategory;
  who: string; verified?: boolean;
  avatar?: string; avatarCredit?: string; // v11: real profile picture (official channel avatar / logo, or a crop of the post's own media) and where it comes from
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
/** v11: award playlists (Grammys, Headies, AFRIMA, TGMA, MOBO ...). Every song was looked up in the iTunes Search API (trackId + 30 s preview exist, cover = its iTunes artwork); the award is cited on each card. */
type AwardPl = { id: string; title: string; blurb: string; color: string; src: { label: string; url: string }; maker?: WinePost["maker"]; tracks: { title: string; artist: string; award: string; itunesId: number; cover: string; url: string; query: string; mv?: MusicTrack["mv"]; grade?: MusicTrack["grade"]; dot?: boolean; explicit?: boolean; /** official video frames carry burnt-in lyric subtitles: keep the song in the data, leave it out of the music cover */ hide?: boolean }[]; /** v12 music cover vibe, see wine-music-hero */ vibe?: string; /** title of the song that leads the post (so two posts never open on the same song) */ lead?: string };
const AWARD_DAYS = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-20", "2026-12-22", "2026-12-24", "2026-12-26", "2026-12-28", "2026-12-30"];
const AWARD_POSTS: WinePost[] = (awardsJson as unknown as AwardPl[]).map((a, i) => {
  const withMv = a.tracks.filter((t) => t.mv && !t.hide); const li = a.lead ? withMv.findIndex((t) => t.title === a.lead) : -1;
  const tracks: MusicTrack[] = (li > 0 ? [withMv[li], ...withMv.slice(0, li), ...withMv.slice(li + 1)] : withMv).map((t, n) => ({ id: "aw-" + a.id + "-" + n, title: t.title, artist: t.artist, secs: 30, example: false, note: t.award, itunes: t.itunesId, art: t.cover, q: t.query, am: t.url, mv: t.mv, grade: t.grade, dot: t.dot, explicit: t.explicit })); // v12: only songs with an official music video (campaign imagery); the rest are dropped
  const pl: SharedPlaylist = { id: "aw-" + a.id, service: "apple_music", title: a.title, cover: tracks[0].art!, tracks, host: { name: "five awards", handle: "five.awards", service: "apple_music" }, thumbs: [], playlistUrl: "", vibe: a.vibe, pasted: false, kind: "playlist" };
  return { ...playlistPost("aw-" + a.id, "five.awards", pl, 12 + i * 3, 2), date: AWARD_DAYS[i % AWARD_DAYS.length], group: "music" as WineGroup, city: null, maker: a.maker ? { ...a.maker, avatar: BASE + "/" + a.maker.avatar } : undefined, avatar: tracks[0].art, avatarCredit: "cover art of the first song (iTunes)", sources: [{ label: a.src.label, url: a.src.url, checked: "2026-12-15" }] };
});
/** v12: the three made-up friend playlists (album covers only, example songs) are no longer in the feed: music posts need campaign-level artist imagery. Kept for the Cart demo. */
export const WINE_SEED_PLAYLISTS = [SEED_AMA, SEED_ZOE, SEED_KOFI];
/** v12: published book lists (maker = who published it; every title from the cited source; covers from the Open Library Covers API, a type tile where Open Library has none). */
type BookList = { id: string; title: string; date: string; maker: NonNullable<WinePost["maker"]>; src: { label: string; url: string }; items: (CartItem & { author: string; url: string })[] };
const BOOK_POSTS: WinePost[] = (bookListsJson as unknown as BookList[]).map((b) => {
  const cover = b.items.find((x) => x.poster)?.poster || "";
  return { id: "bl-" + b.id, kind: "list" as WineKind, category: "unwind" as WineCategory, group: "list" as WineGroup, city: null, date: b.date, who: b.maker.name, verified: false,
    maker: { ...b.maker, avatar: BASE + "/" + b.maker.avatar }, avatar: BASE + "/" + b.maker.avatar, avatarCredit: "Obama Foundation photo", title: b.title + " · " + b.items.length + " books", cta: "tapin" as WineCta, loves: 31, sends: 6,
    clips: [{ id: "bl-" + b.id + "-c", poster: cover, video: "", label: "", platform: "instagram" as WinePlatform, creatorHandle: b.maker.name, profileUrl: b.maker.url, postUrl: b.src.url, source: "example" as WineClipSource, example: true }],
    list: { type: "books", items: b.items, audience: "everyone" as const, cover }, sources: [{ label: b.src.label, url: b.src.url, checked: "2026-12-16" }] } as WinePost;
});
export const WINE_EXAMPLE_POSTS: WinePost[] = [
  ...AWARD_POSTS.filter((p) => (p.playlist?.tracks.length ?? 0) > 0),
  ...BOOK_POSTS,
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
const PlayIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" /></svg>;

/** Jesse's verified badge = nana's PaidPlanMarkGlyph ("beta" tier), copied verbatim into wine-seal.tsx (source: nanaabat/nana new/esi/components/projects/PaidPlanMark.tsx). */
export function WineSeal({ title = "Verified" }: { title?: string }) {
  return <PaidPlanMarkGlyph tier="beta" title={title} className="wf-seal" />;
}

/* ---- v10: engagement row (Line style) ---- */
export type Eng = { tapped?: boolean; reposted?: boolean; vis?: "friends" | "public" };
type PostX = { eng: Eng; setEng: (p: Partial<Eng>) => void; inCart: boolean; toggleCart: () => void; addIngredients: () => void; openTrip: () => void; from: WineCity | null };
const whenLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" });
const fmtCount = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n));
/** Line's own Tap in icon (CIco.tapin in nana-line.tsx): heart-pin with a check. */
const TapInIcon = ({ on = false }: { on?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /><path d="m9.4 10.1 1.8 1.8 3.5-3.6" stroke={on ? "#000" : "currentColor"} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const InviteIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="10" cy="8.6" r="3.4" stroke="currentColor" strokeWidth="1.55" /><path d="M3.8 19.6c1.3-3 3.4-4.4 6.2-4.4s4.2.9 5.2 2.4M18 9v6M15 12h6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const SaveIcon = ({ on = false }: { on?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7 4.5h10a1 1 0 0 1 1 1V20l-6-4-6 4V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" fill={on ? "currentColor" : "none"} /></svg>;
const ThemeGlyph = ({ light }: { light: boolean }) => light
  ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
  : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.7" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;
const CartAddIcon = ({ on = false }: { on?: boolean }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M3.5 5h2.2l1.7 9.6a1 1 0 0 0 1 .8h8.1a1 1 0 0 0 1-.76L19 8.5H6.4" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /><circle cx="9.5" cy="19" r="1.15" fill="currentColor" /><circle cx="16.5" cy="19" r="1.15" fill="currentColor" />{on ? <path d="m10 11.6 1.8 1.8 3.4-3.5" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M12.7 9.3v3.6M10.9 11.1h3.6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />}</svg>;
/** v11 engagement row: Tap in, going stack, invite, save, repost, share, then the post's ONE primary action as an icon (watch / reserve / tickets / trip / cook) and add to cart. No text pills. */
/** Letter chip on side thumbnails, as in nana's verse rail (V vault / M moment / S seal): V = video, S = vertical Short, M = still. */
function sideLetter(it: RailItem): string { return it.clip.short ? "S" : it.clip.video || it.clip.yt ? "V" : "M"; }
function EngRow({ post, x, inPlan, onTogglePlan, onShare, onPrimary, label }: { post: WinePost; x: PostX; inPlan: boolean; onTogglePlan: () => void; onShare: () => void; onPrimary: () => void; label: string }) {
  const e = post.engagement || { tapins: 0, going: 0, chain: 0, loves: 0, sends: 0, example: false };
  const tap = e.tapins + (x.eng.tapped ? 1 : 0); const chain = e.chain + (x.eng.reposted ? 1 : 0); const faces = realFaces((e as { faces?: Face[] }).faces).slice(0, 3); const plus = Math.max(0, e.going - faces.length) + (x.eng.tapped ? 1 : 0);
  return (
    <div className="wf-rail wf-rail--eng">
      <div className="wf-actions">
        <span className="wf-pair"><button type="button" className={"wf-btn" + (x.eng.tapped ? " is-on" : "")} aria-pressed={!!x.eng.tapped} aria-label={x.eng.tapped ? "Tapped in" : "Tap in"} title="Tap in" onClick={() => x.setEng({ tapped: !x.eng.tapped })}><TapInIcon on={!!x.eng.tapped} /></button><span className="wf-count">{fmtCount(tap)}</span></span>
        {faces.length > 0 && <span className="wf-pair wf-going" aria-label={e.going + " going"}>
          <span className="wf-stack" aria-hidden>{faces.map((f) => /* eslint-disable-next-line @next/next/no-img-element */ <img key={String(f.id)} src={f.avatarUrl || lineFallbackAv()} alt="" draggable={false} />)}</span>{plus > 0 && <span className="wf-count">+{fmtCount(plus)}</span>}</span>}
        <span className="wf-pair"><button type="button" className="wf-btn" aria-label="Invite" title="Invite" onClick={onShare}><InviteIcon /></button></span>
        <span className="wf-pair"><button type="button" className={"wf-btn" + (inPlan ? " is-on" : "")} aria-pressed={inPlan} aria-label={inPlan ? "Saved" : "Save"} title="Save" onClick={onTogglePlan}><SaveIcon on={inPlan} /></button></span>
        <span className="wf-pair"><button type="button" className={"wf-btn" + (x.eng.reposted ? " is-on" : "")} aria-pressed={!!x.eng.reposted} aria-label={x.eng.reposted ? "Reposted" : "Repost"} title="Repost" onClick={() => x.setEng({ reposted: !x.eng.reposted })}><ForkIcon /></button>{chain > 0 && <span className="wf-count">{chain}</span>}</span>
        <span className="wf-pair"><button type="button" className="wf-btn" aria-label="Share" title="Share" onClick={onShare}><ShareIcon /></button></span>
        {!post.local && <span className="wf-pair"><button type="button" className="wf-btn wf-btn--act" aria-label={label} title={label} onClick={onPrimary}><CtaIcon cta={ctaFor(post)} /></button></span>}
        {!post.local && <span className="wf-pair"><button type="button" className={"wf-btn wf-btn--cart" + (x.inCart ? " is-on" : "")} aria-pressed={x.inCart} aria-label={x.inCart ? "In your cart" : "Add to cart"} title={x.inCart ? "In your cart" : "Add to cart"} onClick={x.toggleCart}><CartAddIcon on={x.inCart} /></button></span>}
      </div>
    </div>
  );
}

/** v11 notes for the action sheet: everything that used to sit under the caption (rating source, mood credit, example-counts note, date and price disclaimers, still credit). */
function postNotes(post: WinePost, active: WineClip): { text: string; url?: string }[] {
  const n: { text: string; url?: string }[] = [];
  if (post.rating) n.push({ text: post.rating.score.toFixed(1) + (post.rating.scale === 5 ? " / 5" : " / " + post.rating.scale) + (post.rating.count ? " (" + post.rating.count.toLocaleString("en-US") + " ratings)" : "") + " · " + post.rating.source + ", " + new Date(post.rating.asOf + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }), url: post.rating.url });
  if (post.worth) n.push({ text: "Because you like " + post.worth.why + " (example taste profile)" });
  if (post.trip) n.push({ text: "Dates and price are examples · est. $" + post.trip.estTotal.toLocaleString("en-US") + " total" });
  if (active.credit?.mood) n.push({ text: "Mood " + (active.video ? "clip" : "image") + " by " + active.credit.creator + " on " + active.credit.site + ", not " + (post.group === "recipe" ? "the author's photo" : post.group === "trip" ? "this trip's own" : "the venue's own"), url: active.credit.pageUrl });
  else if (active.credit && !active.example) n.push({ text: "Media: " + active.credit.creator + " · " + active.credit.site, url: active.credit.pageUrl });
  if (active.still) n.push({ text: "Still: " + active.still.credit, url: active.still.url });
  if (active.yt && active.short) { const cr = active.creator; n.push({ text: "Video: " + (cr ? cr.handle : active.yt.channel) + " on YouTube, played in YouTube's own player", url: "https://www.youtube.com/shorts/" + active.yt.id }); if (cr) n.push({ text: "Creator profile: " + cr.handle, url: cr.url }); }
  else if (active.yt) n.push({ text: "Trailer: official upload by " + active.yt.channel, url: "https://www.youtube.com/watch?v=" + active.yt.id });
  if (post.avatarCredit) n.push({ text: "Profile picture: " + post.avatarCredit });
  if (post.engagement?.example) n.push({ text: "Example counts: the numbers on this post are placeholders" });
  else if (!post.local) n.push({ text: "Example post" });
  return n;
}

/** Brand logo avatar (Jesse, Dec 16 evening): filleted square like before, white padding painted with the logo's own background colour. */
function BrandAvImg({ src }: { src: string }) {
  const [fixed, setFixed] = useState<string | null>(null);
  useEffect(() => { let on = true; setFixed(null); void filledLogoUrl(src).then((u) => { if (on) setFixed(u); }); return () => { on = false; }; }, [src]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={fixed || src} alt="" draggable={false} data-logo-filled={fixed ? "1" : undefined} />;
}
function AvImg({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return isBrandAvatar(src) ? <BrandAvImg src={src} /> : <img src={src} alt="" draggable={false} />;
}
const avCls = (src: string | null | undefined) => "wf-av" + (isBrandAvatar(src) ? " wf-av--brand" : "");

function WinePostView({ post, first, rail, onPlus, inPlan, onTogglePlan, onOpenPlayer, onProfile, onJoin, onAction, notify, x }: { x: PostX; post: WinePost; first: boolean; rail: RailItem[]; onPlus: () => void; inPlan: boolean; onTogglePlan: () => void; onOpenPlayer: (p: WinePost) => void; onProfile: (handle: string) => void; onJoin: (c: JoinCtx) => void; onAction: (c: ActionCtx) => void; notify: (m: string) => void }) {
  const pl = post.playlist;
  const [mTrack, setMTrack] = useState<HeroTrack | null>(null); // v12 music hero: the song on screen, so the header is its artist
  const hero = !!pl && pl.tracks.some((t) => t.mv);
  const items: RailItem[] = rail.length ? rail : post.clips.map((c) => ({ id: c.id, poster: c.poster, title: post.title, postId: post.id, clip: c }));
  const [activeId, setActiveId] = useState(items[0]?.id ?? post.clips[0].id);
  const [loved, setLoved] = useState(false);
  const [viewer, setViewer] = useState<DOMRect | null | undefined>(undefined);
  const openFrom = (el: HTMLElement) => setViewer((el.parentElement as HTMLElement ?? el).getBoundingClientRect()); // undefined = closed; rect = card position the viewer expands from
  const [forked, setForked] = useState(false);
  const activeItem = items.find((i) => i.id === activeId) || items[0];
  const active: WineClip = activeItem ? activeItem.clip : post.clips[0];
  const shownTitle = activeItem ? activeItem.title : post.title;
  const loves = post.loves + (loved ? 1 : 0);
  const playTrailer = () => { document.getElementById("wine-" + post.id)?.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const openActions = () => { if (post.group === "trip" && post.trip) { x.openTrip(); return; } const ctx = buildActions(post, { inPlan, addPlan: () => { if (!inPlan) onTogglePlan(); }, togglePlan: onTogglePlan, playTrailer, notify, inCart: x.inCart, toggleCart: x.toggleCart, addIngredients: x.addIngredients }); onAction({ ...ctx, notes: postNotes(post, active) }); };
  const sharePost = () => void shareLink(post.title, postUrl(post), notify);
  const label = actionLabel(post);
  const avatar = post.avatar;
  // v12 experience posts: the header is the creator of the clip now showing (their real handle, linked to their channel), and the caption is the theme.
  const creator: WineCreator | undefined = active.creator || (post.theme ? post.creator : undefined);
  const caption = post.theme ? (active.theme || post.theme) : shortTitle(shownTitle);
  // v12: header = the featured entity of the item now showing (updates when the rail / viewer moves to another item).
  const otherPost = !!activeItem && activeItem.postId !== post.id;
  const headName = post.maker ? post.maker.name : hero && mTrack ? mTrack.artist : otherPost && activeItem?.head ? activeItem.head.name : featuredName(post);
  // v12 polish: no "five.awards" prefix; the caption never repeats the header name. Restaurants show the dish/theme (the title's second part, e.g. "Pasta, West Village").
  const capText = post.group === "restaurant" && !post.theme ? (post.title.split(" · ")[1] || caption) : caption;
  const capWhoRaw = creator ? creator.handle : pl ? post.who : headName;
  const normCap = (x: string) => x.replace(/^@/, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const capLead = post.maker || post.local || capWhoRaw === "five.awards" || normCap(capWhoRaw) === normCap(headName) || normCap(capWhoRaw) === normCap(capText) ? "" : capWhoRaw;
  const capText2 = !post.theme && normCap(caption) === normCap(headName) && shownTitle.includes(" · ") ? shownTitle.split(" · ").slice(1).join(" · ") : capText; // events: the title repeats the header, show the rest (date / details)
  const headAvatar = post.maker ? post.maker.avatar : hero && mTrack?.mv ? heroStill(mTrack.mv) : otherPost && activeItem?.head ? activeItem.head.avatar : avatar;
  const headGroup = otherPost && activeItem?.head ? activeItem.head.group : post.group;
  const restaurantish = headGroup === "restaurant";
  // final3 (t82u): ONE short bold title line under the card, like nana/Line. No lead name, subtitle, source, date or "via".
  const seg0 = (t: string) => t.split(" · ")[0].trim();
  const lineTitle = (() => {
    if (pl) {
      if (post.maker || !hero) return (pl.title || post.title).replace(/ · \d+ (songs|tracks)$/, "");
      const t = mTrack || pl.tracks[0];
      if (!t) return post.title;
      const both = t.title + " · " + t.artist;
      return both.length <= 34 && t.artist !== headName ? both : t.title;
    }
    if (post.group === "trip") return post.theme || seg0(post.title);
    if (post.group === "restaurant" || post.group === "recipe") return seg0(post.title);
    if (post.group === "event") return seg0(post.title);
    if (["kdrama", "prime", "theater", "game"].includes(post.group || "")) return seg0(post.title).split(/: | premieres| comes to| finale/)[0].replace(/ premieres$/, "").trim();
    return seg0(shortTitle(shownTitle)) || post.title;
  })();
  // small muted credit when the media comes from someone other than the featured entity
  const mediaCredit = !creator && active.credit?.creator && !(active.credit as { official?: boolean }).official && (post.group === "restaurant" || post.group === "event" || post.group === "recipe") ? (active.video ? "video" : "photo") + " · " + active.credit.creator + " on " + active.credit.site : null;
  const creditBits: string[] = [];
  if (post.maker?.via) creditBits.push(post.maker.via);
  const headThumb = (() => { const o = items.find((x) => x.id !== active.id && x.poster && x.poster !== active.poster); const src = o ? o.poster : pl ? pl.cover : ""; return src ? (src.startsWith("http") || src.startsWith("data:") || src.startsWith(BASE) ? src : BASE + "/" + src) : ""; })();
  return (
    <article id={"wine-" + post.id} className={"wf-post wf-post--" + post.kind + (post.group ? " wf-post--g-" + post.group : "") + (post.theme ? " wf-post--xp" : "")} data-example={post.local ? undefined : "true"}>
      <header className="wf-people">
        {creator ? (
          <a className="wf-author wf-author--link" href={creator.url} target="_blank" rel="noopener noreferrer" aria-label={"Open " + lcName(creator.handle) + " on " + (creator.platform === "tiktok" ? "TikTok" : "YouTube")}>
            <span className="wf-av" aria-hidden>{creator.avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={creator.avatar} alt="" draggable={false} /> : null}</span>
            <span className="wf-name">{lcName(creator.handle)}</span>
          </a>
        ) : pl && !hero ? (
          <button type="button" className="wf-author wf-author--btn" onClick={() => onProfile(pl.host.handle)} aria-label={"Open " + lcName(pl.host.name) + "'s music profile"}>
            <span className={PROFILE_HANDLES.includes(pl.host.handle) ? "wf-av" : avCls(avatar)}>{PROFILE_HANDLES.includes(pl.host.handle) ? <img src={profileFor(pl.host.handle).avatar} alt="" draggable={false} /> : avatar ? <AvImg src={avatar} /> : <img src={lineFallbackAv()} alt="" draggable={false} />}</span>
            <span className="wf-name">{lcName(post.who)}{post.verified && <WineSeal title="Verified" />}</span>
          </button>
        ) : (
          <span className="wf-author">
            <span className={avCls(headAvatar)} aria-hidden>{headAvatar ? <AvImg src={headAvatar} /> : <img src={lineFallbackAv()} alt="" draggable={false} />}</span>
            <span className="wf-namecol"><span className="wf-name">{lcName(headName)}{post.verified && !otherPost && <WineSeal title="Verified" />}</span></span>
          </span>
        )}
        {creditBits.length > 0 && (post.maker?.url ? <a className="wf-hcredit" href={post.maker.url} target="_blank" rel="noopener noreferrer">{lcName(creditBits.join(" · "))}</a> : <span className="wf-hcredit">{lcName(creditBits.join(" · "))}</span>)}
        {headThumb && <button type="button" className="wf-hthumb" aria-label="More options" onClick={openActions}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={headThumb} alt="" draggable={false} /></button>}
        {post.worth && <span className="wf-worth">Worth the trip · {post.worth.city}</span>}
        {post.local && <span className="wf-example wf-example--you">{post.list?.audience === "followers" ? "Followers" : "Everyone"}</span>}
      </header>
      <div className="wf-stage">
        {pl ? (<>
          {hero ? <WineMusicHero pl={pl} title={post.title} popArtist={!!post.maker} onTrack={setMTrack} onOpenPlayer={() => onOpenPlayer(post)} /> : <WineMusicCard pl={pl} title={post.title} who={post.who} onOpenPlayer={() => onOpenPlayer(post)} />}
          {rail.length > 0 && <ul className="wf-sides" aria-label="More like this">
            {rail.map((it, n) => (
              <li key={it.id}>
                <button type="button" className={"wf-side" + (n === 0 ? " is-on" : "")} aria-label={shortTitle(it.title)} onClick={() => { if (n === 0) onOpenPlayer(post); else document.getElementById("wine-" + it.postId)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="wf-side-media" src={it.poster} alt="" draggable={false} loading="lazy" />
                  <span className="wf-side-kind" aria-hidden>{sideLetter(it)}</span>
                </button>
              </li>
            ))}
          </ul>}
        </>) : (
          <>
            {post.list && post.list.items.length > 0 && !post.playlist ? <WineListCard items={post.list.items as ListItem[]} kind={post.list.type} /> : <div className={"wf-face" + (active.yt && !active.short ? " wf-face--wide" : active.video || active.short ? "" : " wf-face--photo")}>
              {active.yt
                ? <WineYt key={active.id} id={active.yt.id} title={post.theme ? caption : shortTitle(shownTitle)} poster={active.poster} regId={post.id + ":" + active.id} vertical={!!active.short} onOpen={openFrom} />
                : active.video
                  ? <WineVid key={active.id} src={active.video} poster={active.poster} title={shortTitle(shownTitle)} regId={post.id + ":" + active.id} onOpen={openFrom} />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img key={active.id} className="wf-media" src={active.poster} alt={shortTitle(shownTitle)} draggable={false} onClick={(e) => setViewer((e.currentTarget.parentElement as HTMLElement).getBoundingClientRect())} />}
            </div>}
            <ul className="wf-sides" aria-label="More like this">
              {items.map((it) => (
                <li key={it.id}>
                  <button type="button" className={"wf-side" + (it.id === active.id ? " is-on" : "")} aria-pressed={it.id === active.id} aria-label={shortTitle(it.title)} onClick={() => setActiveId(it.id)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="wf-side-media" src={it.poster} alt="" draggable={false} loading="lazy" />
                    <span className="wf-side-kind" aria-hidden>{sideLetter(it)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {mediaCredit && <span className="wf-mcredit">{mediaCredit.replace(/^(photo|video) · /, "")}</span>}
          </>
        )}
      </div>
      <p className="wf-caption"><span className="wf-title">{lineTitle}</span></p>
      {viewer !== undefined && items.length > 0 && <WineViewer items={items} startId={active.id} from={viewer} theme={(document.querySelector(".wf-feed") as HTMLElement | null)?.dataset.wineTheme || "light"} onChange={(id) => setActiveId(id)} onClose={() => setViewer(undefined)}
        render={(it, _active, onEnded) => it.clip.yt ? <WineYt key={it.id} id={it.clip.yt.id} title={it.title} poster={it.poster} regId={"viewer:" + it.id} vertical={!!it.clip.short} onEnded={onEnded} /> : it.clip.video ? <WineVid key={it.id} src={it.clip.video} poster={it.poster} title={it.title} regId={"viewer:" + it.id} onEnded={onEnded} /> : /* eslint-disable-next-line @next/next/no-img-element */ <img className="wf-media" src={it.poster} alt="" draggable={false} />} />}
      {<div className="wf-rail wf-rail--nana">
        <div className="wf-actions">
          <span className="wf-pair"><button type="button" className="wf-btn wf-btn--trace" aria-label="Trace" title="Trace"><TraceIcon /></button></span>
          <span className="wf-pair"><button type="button" className={"wf-btn" + (loved ? " is-on" : "")} aria-pressed={loved} aria-label="Love" title="Love" onClick={() => setLoved(!loved)}><HeartIcon filled={loved} /></button>{loves > 0 && <span className="wf-count">{loves}</span>}</span>
          <span className="wf-pair"><button type="button" className={"wf-btn" + (forked ? " is-on" : "")} aria-pressed={forked} aria-label="Fork" title="Fork" onClick={() => setForked(!forked)}><ForkIcon /></button></span>
          <span className="wf-pair"><button type="button" className="wf-btn" aria-label="Send" title="Send"><ShareIcon /></button>{post.sends > 0 && <span className="wf-count">{post.sends}</span>}</span>
        </div>
      </div>}
    </article>
  );
}

/* ---- Wine's own dock: same markup, classes, size and slot as the original FloatDock (nana-ui), Plans / Eat / [Cart] / Trips / Vibe, rebuilt here so one extra element can live inside the <nav>.
   Selection motion (v5): Line's dock has none (instant .is-on swap; no sliding indicator exists anywhere in Jesse's repos), so this is new. A single absolutely positioned dark disc (.wf-dock__ind, same size and colour as the .is-on disc) translates to the selected tab's icon: transform 320ms cubic-bezier(0.32, 0.72, 0, 1); glyph and label colour change on the same curve; unselecting fades the disc out in place (180ms); reduced motion = no transitions. */
function WineDock({ items, active, onSelect, pill, onPill, hideLast }: { items: { id: string; label: string; icon: React.ReactNode }[]; active: string; onSelect: (id: string) => void; pill: string; onPill: () => void; hideLast?: boolean }) {
  const nav = useRef<HTMLElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; w: number; h: number } | null>(null); // last selected tab's icon box, kept while unselected so the disc fades out in place
  const [snap, setSnap] = useState(true); // true = place without sliding (first selection, or coming from no selection, or a resize)
  const wasOn = useRef(false);
  const measure = () => {
    const ic = active ? nav.current?.querySelector<HTMLElement>('[data-tab="' + active + '"]') : null; // v11: the selected-tab pill sits behind the whole tab (icon + label), like the reference
    return ic ? { x: ic.offsetLeft, y: ic.offsetTop, w: ic.offsetWidth, h: ic.offsetHeight } : null;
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
      <span className={"wf-dock__ind" + (active && pos ? " is-visible" : "") + (snap ? " is-snap" : "")} style={pos ? { transform: "translate3d(" + pos.x + "px," + pos.y + "px,0)", width: pos.w, height: pos.h } : undefined} aria-hidden />
      {items.slice(0, 2).map(btn)}
      <button type="button" className="ii1-line-dock__drop" aria-label={pill} title={pill} onClick={onPill}>{pill}</button>
      {items.slice(2, 4).map(btn)}
    </nav>
  );
}
const VibeIcon = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9.5 17.4V6.2l9-1.8v11.2" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" /><circle cx="7.3" cy="17.6" r="2.2" stroke="currentColor" strokeWidth="1.55" /><circle cx="16.3" cy="15.8" r="2.2" stroke="currentColor" strokeWidth="1.55" /></svg>;
const PinIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21Z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" /><circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.55" /></svg>;
const SearchIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.55" /><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>;
const WatchIcon = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3.2" y="5" width="17.6" height="14" rx="3" stroke="currentColor" strokeWidth="1.55" /><path d="M10.2 9.2v5.6l4.6-2.8-4.6-2.8Z" fill="currentColor" /></svg>;
type WineTab = "foryou" | "watch" | "listen" | "trips" | "plans";
const DOCK_ITEMS = [{ id: "foryou", label: "For you", icon: Ico.fork2 }, { id: "watch", label: "Watch", icon: <WatchIcon /> }, { id: "listen", label: "Listen", icon: VibeIcon }, { id: "trips", label: "Trips", icon: Ico.plane }];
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
  const [cartTheme, setCartTheme] = useState<CartTheme>("light"); // v12: the ONE Wine theme (whole view), saved in five.wine.theme; light by default (v12), a saved choice is kept
  const city = cityById(cityId);
  const notify = (m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); };
  const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
  const load = <T,>(key: string, d: T): T => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
  useEffect(() => {
    setToday(ymd(new Date()));
    setPlans(load<string[]>(PLANS_KEY, [])); setCart(load<CartItem[]>(CART_KEY, [])); setLists(load<WinePost[]>(LISTS_KEY, [])); setEngMap(load<Record<string, Eng>>(ENG_KEY, {})); setTaste(load<string[]>(TASTE_KEY, DEFAULT_TASTE)); try { const saved = localStorage.getItem(CART_THEME_KEY); if (saved === "dark" || saved === "light") setCartTheme(saved); else if (localStorage.getItem("five.wine.carttheme") === "dark") setCartTheme("dark"); } catch { /* default light */ }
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
    { city: tab === "plans" ? "*" : cityId, today, taste, worth: !tab || tab === "foryou", keep: (p) => !tab || tab === "foryou" || (tab === "plans" ? plans.includes(p.id) : tab === "watch" ? p.category === "watch" : tab === "listen" ? (p.group === "music" || !!p.playlist) : p.category === "roam") }), [lists, shared, allPosts, tab, plans, cityId, today, taste]);
  const pickTab = (id: string) => {
    stickyDock.current = true; setAtTop(false); // picking a tab scrolls to the top: keep the Wine dock until the person scrolls again
    setTab(tab === id ? null : (id as WineTab));
    // Smooth (not an instant jump) so it never hides the dock's slide; instant only for reduced motion.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const close = () => setOpen(false);
  const refresh = useCallback(async () => { const r = await loadWinePosts(cityId, today || ymd(new Date())).catch(() => null); if (r?.posts?.length) setCatalog(r.posts); await new Promise((res) => setTimeout(res, 500)); setFreshKey((k) => k + 1); }, [cityId, today]);
  const ptr = usePullRefresh(refresh);
  const [freshKey, setFreshKey] = useState(0);
  const firstPost = items.findIndex((i) => i.kind === "post");
  const tripEng = tripFor ? engMap[tripFor.id] || {} : {};
  const rails = useMemo(() => new Map(allPosts.map((p) => [p.id, railFor(p, allPosts)])), [allPosts]);
  const sheetOpen = !!join || !!tripFor || !!splitFor;
  return (
    <section className="wf-feed" aria-label="Wine" data-fresh={freshKey} data-wine-theme={cartTheme} data-top={atTop && !sheetOpen ? "1" : "0"}>
      <PullSpinner {...ptr} />
      {items.map((it, i) => it.kind === "day"
        ? null /* v12 IG layout: no date labels between posts */
        : <WinePostView key={it.post.id + (it.post.worth ? ":w" : "")} post={it.post} rail={rails.get(it.post.id) || []} first={i === firstPost} onPlus={onPlus} inPlan={plans.includes(it.post.id)} onTogglePlan={() => togglePlan(it.post.id)} onOpenPlayer={openPlayer} onProfile={setProfile} onJoin={setJoin} onAction={setJoin} notify={notify}
            x={{ eng: engMap[it.post.id] || {}, setEng: (pt) => setEng(it.post.id, pt), inCart: cartIds.has(it.post.id), toggleCart: () => toggleCart(itemFromPost(it.post)), addIngredients: () => addIngredients(it.post), openTrip: () => setTripFor(it.post), from: city }} />)}
      {items.length === 0 && today && (
        <p className="wf-empty">{tab === "plans" ? "No plans yet. Tap the bookmark on a post to add it here." : "Nothing here yet."}</p>
      )}
      <WineDock items={DOCK_ITEMS} active={tab ?? "foryou"} onSelect={pickTab} pill={cart.length ? "Cart " + cart.length : "Cart"} onPill={() => setOpen(true)} hideLast={sheetOpen && !player} />
      {open && (
        <WineCartPanel theme={cartTheme} onTheme={chooseCartTheme} posts={allPosts} query={query} setQuery={setQuery} cart={cart} inCart={(id) => cartIds.has(id)} toggle={toggleCart} remove={removeCart} city={cityKnown || city ? city : null} locLabel={city ? city.name : locationLabel}
          onPickCity={(c) => { chooseCity(c); setOpen(false); window.scrollTo(0, 0); }} onUseMyLocation={() => void useMyLocation()} onMakeList={() => { setOpen(false); setMakeOpen(true); }} onShareList={() => { close(); setShare(true); }} onClose={close} inputRef={inputRef} />
      )}
      {makeOpen && <WineListBuilder theme={cartTheme} cart={cart} posts={allPosts} today={today} onClose={() => setMakeOpen(false)} onPost={(p) => {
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
