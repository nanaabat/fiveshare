/* Wine music: the service layer (MOCKUP, all example data, no audio, no real sign-in).
   Everything the UI needs from Spotify / Apple Music goes through the two small interfaces below, so the real thing can be wired in
   later without touching the components in wine-music.tsx:

   MusicService      one per streaming service. connect() / account() / listPlaylists() / topItems() / play() / pause().
   SessionSync       the "listen together" room. Each listener plays from THEIR OWN account; five only shares which track + position.

   REAL SPOTIFY (next step):
     - Sign in with the Authorization Code flow with PKCE (browser only needs the client id, never a secret) against
       https://accounts.spotify.com/authorize, then POST /api/token. Scopes: user-top-read, playlist-read-private, playlist-read-collaborative,
       user-read-playback-state, user-modify-playback-state, streaming. Refresh tokens are kept by the worker, not the page.
     - Web API: GET /v1/me/playlists + GET /v1/playlists/{id}/tracks (share flow), GET /v1/me/top/tracks and /v1/me/top/artists with
       time_range=short_term|medium_term|long_term (Wrapped-style blend and taste match).
     - Playback: the Web Playback SDK (Premium) or Spotify Connect: PUT /v1/me/player/play { uris, position_ms } on the listener's own device.
   REAL APPLE MUSIC (next step):
     - MusicKit JS v3: the worker signs a developer token (ES256 JWT), the page calls MusicKit.configure({ developerToken }), then
       music.authorize() returns the listener's Music User Token. Library: music.api.music("v1/me/library/playlists") and
       .../library/playlists/{id}/tracks. Playback: music.setQueue({ song: id }), music.seekToTime(seconds), music.play() / pause().
       Heavy-rotation / recently-played stand in for "top items".
   SYNC via the worker (fiveshare-api, D1 or a Durable Object per session): the host or anyone publishes { trackId, positionMs, playing, at }
     (at = server time). Every listener subscribes (WebSocket or short poll), computes the expected position (positionMs + now - at) and nudges its
     OWN player if drift is over ~1.5s. That correction is what the "Synced" pill will mean. Nothing here ever streams, proxies or stores audio.
   LISTENING TOGETHER v1 = Spotify's own features, by plain links, no API and no auth: a collaborative-playlist invite link (Invite collaborators), a Blend invite link, or a
   Jam link (Spotify's live listen-together; the host needs Premium). People paste those links when they share to Wine, and friends open them in their own Spotify with
   "Join playlist" / "Join Jam". five-native sync (SessionSync below, worker as the room) is a LATER option for sessions that are not on Spotify's Jam.
   Only Spotify is visible in the UI for now; Apple Music stays in the interfaces (VISIBLE_SERVICES) so it can be switched back on. No blur anywhere; nothing here touches shared files. */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

import { CATALOG } from "./wine-music-catalog";

export type MusicServiceId = "spotify" | "apple_music";
/** Services shown in the UI. Spotify only for now (Jesse); "apple_music" stays in the types and interface so it can be switched back on. */
export const VISIBLE_SERVICES: MusicServiceId[] = ["spotify"];
export const SERVICE_LABEL: Record<MusicServiceId, string> = { spotify: "Spotify", apple_music: "Apple Music" };

export type MusicTrack = { mv?: { id: string; channel: string; title?: string; frame?: number; maxres?: boolean; pos?: number /* focal x %, 4:5 crop of the 16:9 frame */; from?: number; to?: number; loop?: boolean } /* v12: the artist's official music video (oEmbed-checked) */; grade?: [[number, number, number], [number, number, number]]; dot?: boolean; id: string; title: string; artist: string; secs: number; example: boolean; note?: string; spotifyId?: string /* real 22-char Spotify id, verified (see wine-music-catalog.ts) */; itunes?: number /* iTunes track id for the live preview lookup */; am?: string /* Apple Music / iTunes track page, from the verified lookup */;
  explicit?: boolean; art?: string /* album art, Spotify CDN */; rgb?: [number, number, number] /* average colour of the art, for the player background */; q?: string /* iTunes search term */; yt?: { id: string; channel: string } /* verified OFFICIAL music video */ };
export type MusicPlaylist = { id: string; service: MusicServiceId; title: string; owner: string; cover: string; tracks: MusicTrack[]; example: boolean; spotifyId?: string };
export type MusicAccount = { service: MusicServiceId; displayName: string; handle: string; example: boolean };
export type TopItems = { tracks: string[]; artists: string[] }; // track ids + artist names, best first (top-5 is enough for the mockup)
export type PlaybackState = { sessionId: string; trackId: string; positionMs: number; playing: boolean; at: number };
export type MusicHost = { name: string; handle: string; service: MusicServiceId };
/** What the full-screen player plays: a party post's playlist, or a playlist someone shared to Wine. */
export type PlayerSource = { kind?: SharedKind; id: string; title: string; cover: string; tracks: MusicTrack[]; host: MusicHost; shared: boolean; spotifyId?: string; playlistUrl: string; jamUrl?: string };

export type SharedKind = "playlist" | "collaborative" | "blend" | "jam" | "other";
/** What the Join sheet needs from a post / player: which kind of link the poster pasted, and the Jam link if any. */
export type JoinCtx = { title: string; playlistUrl: string; kind: SharedKind; jamUrl?: string };
export interface MusicService {
  readonly id: MusicServiceId;
  readonly label: string;
  isConnected(): boolean;
  account(): MusicAccount | null;
  connect(): Promise<MusicAccount>;
  disconnect(): void;
  listPlaylists(): Promise<MusicPlaylist[]>;
  topItems(range: "short_term" | "medium_term" | "long_term"): Promise<TopItems>;
  /** Plays on the listener's OWN player (Spotify Connect device / MusicKit instance). The mock does nothing. */
  play(trackId: string, positionMs: number): Promise<void>;
  pause(): Promise<void>;
}
export interface SessionSync {
  join(sessionId: string, who: string): Promise<PlaybackState>;
  publish(state: PlaybackState): Promise<void>;
  subscribe(sessionId: string, onState: (s: PlaybackState) => void): () => void;
}

/* ---- Open in Spotify: a plain link, no API and no auth. open.spotify.com opens the Spotify app signed in as whoever taps it. A verified spotifyId links straight to
   the track/playlist; otherwise (all the invented example songs) it falls back to a Spotify search for "title artist". The only links out from Wine are these, the Instagram
   and Pinterest profile icons in the engagement row, and nothing else. ---- */
export const spotifyTrackUrl = (t: Pick<MusicTrack, "title" | "artist" | "spotifyId">) => t.spotifyId ? "https://open.spotify.com/track/" + t.spotifyId : "https://open.spotify.com/search/" + encodeURIComponent(t.title + " " + t.artist);
export const spotifyPlaylistUrl = (p: { title: string; spotifyId?: string }) => p.spotifyId ? "https://open.spotify.com/playlist/" + p.spotifyId : "https://open.spotify.com/search/" + encodeURIComponent(p.title);

/* ---- example data. The SONGS are real (see wine-music-catalog.ts); the friends, their top lists, playlists and the session are invented examples. ---- */
export const track = (id: string, note?: string): MusicTrack => { const c = CATALOG[id]; return { id, spotifyId: c.spotifyId, itunes: c.itunes, title: c.title, artist: c.artist, secs: c.secs, example: false, note, explicit: c.explicit, art: c.art, rgb: c.rgb, q: c.q, yt: c.yt }; };
const tracks = (...ids: string[]) => ids.map((id) => track(id));
export const EX_TRACKS: MusicTrack[] = tracks("a5", "b3", "a1", "b1", "a2", "a4", "c3");

/** The viewer's own playlists per service (example list shown in the share flow). */
const MY_LISTS: Omit<MusicPlaylist, "service" | "owner" | "example">[] = [
  { id: "rooftop", title: "Rooftop Run-up", cover: BASE + "/wine-example/party-2.jpg", tracks: tracks("a1", "a2", "a3", "a4", "a5", "b1") },
  { id: "neon", title: "Late Night Neon", cover: BASE + "/wine-example/party-2.jpg", tracks: tracks("b1", "b2", "b3", "b4", "a3") },
  { id: "sunday", title: "Sunday Reset", cover: BASE + "/wine-example/dinner-3.jpg", tracks: tracks("c2", "c3", "a2", "b3") },
  { id: "snow", title: "Snow Day Drive", cover: BASE + "/wine-example/trip-4.jpg", tracks: tracks("c1", "a4", "b4", "a5") },
];
export const EX_FRIENDS: MusicHost[] = [
  { name: "Ama", handle: "example_ama", service: "spotify" }, { name: "Jo", handle: "example_jo", service: "spotify" }, { name: "Kofi", handle: "example_kofi", service: "spotify" },
];
/** Friends' Wrapped-style top lists (what GET /v1/me/top/{tracks,artists} would return), invented. */
export const EX_TOPS: Record<string, TopItems> = {
  you: { tracks: ["a5", "b3", "a1", "a3", "b2"], artists: ["Queen", "Dua Lipa", "The Killers", "Earth, Wind & Fire", "The Weeknd", "ABBA", "Mark Ronson", "Daft Punk"] },
  example_ama: { tracks: ["b3", "a2", "a5", "c2", "b2"], artists: ["Queen", "The Weeknd", "ABBA", "Dua Lipa", "Beyoncé", "Whitney Houston", "Mark Ronson", "The Killers"] },
  example_jo: { tracks: ["d1", "d2", "b3", "b4", "a5"], artists: ["Travis Scott", "Kendrick Lamar", "The Weeknd", "Daft Punk", "Queen", "Beyoncé", "Mark Ronson", "Dua Lipa"] },
  example_kofi: { tracks: ["a2", "a3", "c3", "a5", "c1"], artists: ["ABBA", "Earth, Wind & Fire", "Whitney Houston", "Queen", "Justin Timberlake", "Mark Ronson", "Beyoncé", "WALK THE MOON"] },
  example_zoe: { tracks: ["b2", "c2", "b1", "c1", "a1"], artists: ["Dua Lipa", "Beyoncé", "Mark Ronson", "Justin Timberlake", "The Killers", "The Weeknd", "WALK THE MOON", "Queen"] },
};
export const BLEND_HANDLES = ["example_ama", "example_jo", "example_kofi", "example_zoe"];
export const handleName = (h: string) => { const n = h.replace("example_", ""); return n[0].toUpperCase() + n.slice(1); };

/** Blend: a song that is in more friends' top lists ranks higher, ties go to the better personal rank. */
export function blendTracks(handles: string[] = BLEND_HANDLES, limit = 7): MusicTrack[] {
  const score = new Map<string, { n: number; best: number }>();
  for (const h of handles) EX_TOPS[h].tracks.forEach((id, rank) => { const e = score.get(id) ?? { n: 0, best: 9 }; e.n++; e.best = Math.min(e.best, rank); score.set(id, e); });
  return [...score.entries()].sort((x, y) => y[1].n - x[1].n || x[1].best - y[1].best).slice(0, limit)
    .map(([id, e]) => track(id, "in " + e.n + (e.n === 1 ? " friend's" : " friends'") + " top songs"));
}
/** Taste match: the friend sharing the most top-5 artists with you, and the first shared artist by your own ranking. */
export function tasteMatch(handles: string[] = BLEND_HANDLES) {
  const you = EX_TOPS.you.artists;
  const best = handles.map((h) => ({ h, shared: you.filter((a) => EX_TOPS[h].artists.includes(a)) })).sort((x, y) => y.shared.length - x.shared.length)[0];
  return { handle: best.h, name: handleName(best.h), artist: best.shared[0], count: best.shared.length };
}

/* ---- mock services (localStorage remembers "connected" so a reload keeps it; no network, no tokens) ---- */
const LS = "five.wine.music.";
const ls = { get: (k: string) => { try { return typeof window === "undefined" ? null : window.localStorage.getItem(LS + k); } catch { return null; } }, set: (k: string, v: string | null) => { try { if (typeof window === "undefined") return; if (v === null) window.localStorage.removeItem(LS + k); else window.localStorage.setItem(LS + k, v); } catch { /* private mode */ } } };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function mockService(id: MusicServiceId): MusicService {
  const acct = (): MusicAccount => ({ service: id, displayName: "You (example)", handle: "example_you", example: true });
  return {
    id, label: SERVICE_LABEL[id],
    isConnected: () => ls.get(id) === "1",
    account: () => (ls.get(id) === "1" ? acct() : null),
    async connect() { await wait(650); ls.set(id, "1"); return acct(); }, // real: PKCE redirect (Spotify) / MusicKit.authorize() (Apple)
    disconnect() { ls.set(id, null); },
    async listPlaylists() { await wait(250); return MY_LISTS.map((p) => ({ ...p, service: id, owner: "You (example)", example: true })); },
    async topItems() { return EX_TOPS.you; },
    async play() { /* real: Connect PUT /v1/me/player/play, or music.setQueue + play */ },
    async pause() { /* real: PUT /v1/me/player/pause, or music.pause() */ },
  };
}
const REGISTRY: Record<MusicServiceId, MusicService> = { spotify: mockService("spotify"), apple_music: mockService("apple_music") };
export const getMusicService = (id: MusicServiceId) => REGISTRY[id];
export const connectedServiceIds = (): MusicServiceId[] => (Object.keys(REGISTRY) as MusicServiceId[]).filter((i) => REGISTRY[i].isConnected());

/** In-memory stand-in for the worker's session room (real: fiveshare-api route + WebSocket/poll). Never used to move audio. */
export const mockSessionSync: SessionSync = {
  async join(sessionId) { return { sessionId, trackId: "a1", positionMs: 0, playing: true, at: Date.now() }; },
  async publish() { /* real: POST /wine/music/sessions/:id */ },
  subscribe() { return () => {}; },
};

/** Example Jam link: the real thing comes from the host (Spotify > Start a Jam), so the examples point at Spotify's Jam help page. */
export const EX_JAM_URL = "https://support.spotify.com/article/jam/";

/** What a shared playlist post carries. playlistUrl = what "Join playlist" opens (a plain playlist link, a collaborative invite or a Blend invite); jamUrl = the host's Jam link, if added. */
export type SharedPlaylist = { id: string; service: MusicServiceId; title: string; cover: string; tracks: MusicTrack[]; host: MusicHost; spotifyId?: string; thumbs: string[]; playlistUrl: string; jamUrl?: string; pasted: boolean; kind?: SharedKind; /** v12 music cover vibe (wine-music-hero): props | tracklist | focus | nrth | workflow | glow, optional "-b" palette */ vibe?: string };
const THUMBS = [BASE + "/wine-example/party-2.jpg", BASE + "/wine-example/party-2.jpg", BASE + "/wine-example/party-2.jpg"];
export function sharedFrom(p: MusicPlaylist, host: MusicHost, jamUrl?: string, kind: SharedKind = "playlist"): SharedPlaylist {
  return { kind, id: p.id, service: p.service, title: p.title, cover: p.cover, tracks: p.tracks, host, spotifyId: p.spotifyId, thumbs: THUMBS, playlistUrl: spotifyPlaylistUrl(p), jamUrl, pasted: false };
}

/* ---- Paste-a-link sharing (no API, no auth) ---- */
export type SpotifyLinkKind = "playlist" | "collaborative" | "blend" | "jam" | "other";
export const LINK_KIND_LABEL: Record<SpotifyLinkKind, string> = { playlist: "Playlist link", collaborative: "Collaborative playlist invite", blend: "Blend invite", jam: "Jam link", other: "Spotify link" };
export type ParsedLink = { ok: true; url: string; kind: SpotifyLinkKind } | { ok: false; reason: string };
/** Accepts only https links on open.spotify.com or spotify.link (the short links Spotify makes for invites). Everything else is rejected. */
export function parseSpotifyLink(raw: string): ParsedLink {
  const t = raw.trim(); if (!t) return { ok: false, reason: "" };
  let u: URL; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : "https://" + t); } catch { return { ok: false, reason: "That doesn't look like a link." }; }
  const host = u.hostname.toLowerCase();
  if ((u.protocol !== "https:" && u.protocol !== "http:") || !(host === "open.spotify.com" || host === "spotify.link" || host.endsWith(".spotify.link"))) return { ok: false, reason: "Use a link from open.spotify.com or spotify.link." };
  u.protocol = "https:";
  const path = u.pathname.toLowerCase();
  const kind: SpotifyLinkKind = path.includes("/blend") ? "blend" : path.includes("/socialsession") || path.includes("/jam") ? "jam" : path.startsWith("/playlist/") ? (u.searchParams.has("pt") ? "collaborative" : "playlist") : "other";
  return { ok: true, url: u.toString(), kind };
}
/** Title + cover from Spotify's public oEmbed endpoint (no auth, CORS open). Null when it fails (short links, offline, blocked): the caller falls back to example art. */
export async function fetchSpotifyPreview(url: string): Promise<{ title: string; cover: string } | null> {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null; const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : 0;
  try {
    const res = await fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent(url), ctl ? { signal: ctl.signal } : undefined);
    if (!res.ok) return null;
    const j = (await res.json()) as { title?: string; thumbnail_url?: string };
    return j.title && j.thumbnail_url ? { title: j.title, cover: j.thumbnail_url } : null;
  } catch { return null; } finally { if (timer) clearTimeout(timer as ReturnType<typeof setTimeout>); }
}
/** Builds the post for a pasted link. Tracks are the example list: the real track list needs the Web API (connect Spotify, later). */
export function sharedFromLink(o: { url: string; kind: SpotifyLinkKind; jamUrl?: string; title?: string; cover?: string; host: MusicHost }): SharedPlaylist {
  return { id: "link-" + Date.now(), service: "spotify", title: o.title || "Spotify playlist", cover: o.cover || BASE + "/wine-example/party-2.jpg", tracks: EX_TRACKS, host: o.host, thumbs: THUMBS, playlistUrl: o.url, jamUrl: o.jamUrl, pasted: true, kind: o.kind };
}

/* ---- music profiles (EXAMPLE people; the songs, artists and covers are real) ---- */
export type ProfilePlaylist = { id: string; title: string; sub: string; cover: string; tracks: string[] };
export type MusicProfile = { handle: string; name: string; avatar: string; followers: number; following: number; topArtists: string[]; topTracks: string[]; playlists: ProfilePlaylist[] };
const AV = (n: string) => BASE + "/wine-example/avatar/" + n + ".jpg";
const PL = (id: string, title: string, cover: string, ids: string[]): ProfilePlaylist => ({ id, title, sub: "Playlist · " + ids.length + " songs", cover: BASE + "/wine-example/" + cover + ".jpg", tracks: ids });
export const PROFILES: Record<string, MusicProfile> = {
  example_ama: { handle: "example_ama", name: "Ama", avatar: AV("ama"), followers: 128, following: 64, topArtists: EX_TOPS.example_ama.artists, topTracks: EX_TOPS.example_ama.tracks,
    playlists: [PL("p1", "Countdown Cuts", "party-2", ["a5", "b3", "a1", "b1", "a2"]), PL("p2", "Rooftop Run-up", "party-2", ["b2", "a4", "c1", "a3"]), PL("p3", "Late Night Neon", "party-2", ["b3", "b4", "d1"]), PL("p4", "Taxi Home 2AM", "trip-4", ["c3", "a2", "c2"])] },
  example_jo: { handle: "example_jo", name: "Jo", avatar: AV("jo"), followers: 342, following: 120, topArtists: EX_TOPS.example_jo.artists, topTracks: EX_TOPS.example_jo.tracks,
    playlists: [PL("p1", "Gym Night", "party-2", ["d1", "d2", "b3"]), PL("p2", "Pregame", "party-2", ["b1", "b4", "c2", "d1"]), PL("p3", "Sunday Reset", "dinner-3", ["a3", "c3"]), PL("p4", "Road Trip", "trip-6", ["a5", "a4", "b2"])] },
  example_kofi: { handle: "example_kofi", name: "Kofi", avatar: AV("kofi"), followers: 89, following: 201, topArtists: EX_TOPS.example_kofi.artists, topTracks: EX_TOPS.example_kofi.tracks,
    playlists: [PL("p1", "Candlelight Course", "dinner-3", ["c3", "a3", "a2", "c1"]), PL("p2", "Book Club Hum", "dinner-2", ["a3", "c3"]), PL("p3", "Dinner Party", "dinner-4", ["a2", "c1", "a5"]), PL("p4", "Slow Sunday", "dinner-4", ["c3", "a3"])] },
  example_zoe: { handle: "example_zoe", name: "Zoe", avatar: AV("zoe"), followers: 215, following: 98, topArtists: EX_TOPS.example_zoe.artists, topTracks: EX_TOPS.example_zoe.tracks,
    playlists: [PL("p1", "Dance It Out", "party-2", ["b2", "c2", "b1"]), PL("p2", "Film Night", "party-2", ["a1", "c1"]), PL("p3", "Sparkler Season", "party-2", ["a5", "b3", "a2"]), PL("p4", "Snow Day Drive", "trip-5", ["a4", "c1", "b2"])] },
  example_you: { handle: "example_you", name: "You", avatar: AV("you"), followers: 12, following: 31, topArtists: EX_TOPS.you.artists, topTracks: EX_TOPS.you.tracks,
    playlists: [PL("p1", "Rooftop Run-up", "party-2", ["a5", "b3", "a1", "b1"]), PL("p2", "Late Night Neon", "party-2", ["b3", "b4", "d1"]), PL("p3", "Sunday Reset", "dinner-3", ["a3", "c3"]), PL("p4", "Snow Day Drive", "trip-4", ["a4", "c1"])] },
};
export const profileFor = (handle: string): MusicProfile => PROFILES[handle] ?? { ...PROFILES.example_ama, handle, name: handleName(handle.replace(/^example_/, "")) };
