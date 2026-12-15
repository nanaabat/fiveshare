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

export type MusicServiceId = "spotify" | "apple_music";
/** Services shown in the UI. Spotify only for now (Jesse); "apple_music" stays in the types and interface so it can be switched back on. */
export const VISIBLE_SERVICES: MusicServiceId[] = ["spotify"];
export const SERVICE_LABEL: Record<MusicServiceId, string> = { spotify: "Spotify", apple_music: "Apple Music" };

export type MusicTrack = { id: string; title: string; artist: string; secs: number; example: boolean; note?: string; spotifyId?: string /* real 22-char Spotify id, only when verified; the example songs are invented so they have none */ };
export type MusicPlaylist = { id: string; service: MusicServiceId; title: string; owner: string; cover: string; tracks: MusicTrack[]; example: boolean; spotifyId?: string };
export type MusicAccount = { service: MusicServiceId; displayName: string; handle: string; example: boolean };
export type TopItems = { tracks: string[]; artists: string[] }; // track ids + artist names, best first (top-5 is enough for the mockup)
export type PlaybackState = { sessionId: string; trackId: string; positionMs: number; playing: boolean; at: number };
export type MusicHost = { name: string; handle: string; service: MusicServiceId };
/** What the full-screen player plays: a party post's playlist, or a playlist someone shared to Wine. */
export type PlayerSource = { id: string; title: string; cover: string; tracks: MusicTrack[]; host: MusicHost; shared: boolean; spotifyId?: string; playlistUrl: string; jamUrl?: string };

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

/* ---- example data (everything below is invented) ---- */
const POOL: Record<string, { title: string; artist: string; secs: number }> = {
  a1: { title: "Midnight Countdown", artist: "Example Artist", secs: 192 }, a2: { title: "Rooftop Static", artist: "The Placeholders", secs: 168 },
  a3: { title: "Ten Nine Eight", artist: "Sample Sound", secs: 211 }, a4: { title: "Confetti Hours", artist: "Demo Duo", secs: 185 },
  a5: { title: "Last Song of the Year", artist: "Example Artist", secs: 242 }, b1: { title: "Neon Stairwell", artist: "Mock Beats", secs: 176 },
  b2: { title: "Glitter Static", artist: "Fake Fam", secs: 203 }, b3: { title: "Taxi Home 2AM", artist: "Sample Sound", secs: 197 },
  b4: { title: "Sparkler Season", artist: "Demo Duo", secs: 189 }, c1: { title: "Snow Day Drive", artist: "Pixel Pines", secs: 207 },
  c2: { title: "Slow Page Turner", artist: "Lo-Fi Lamps", secs: 221 }, c3: { title: "Candlelight Course", artist: "Neon Nobody", secs: 183 },
};
export const track = (id: string, note?: string): MusicTrack => ({ id, ...POOL[id], example: true, note });
const tracks = (...ids: string[]) => ids.map((id) => track(id));
export const EX_TRACKS: MusicTrack[] = tracks("a1", "a2", "a3", "a4", "a5");

/** The viewer's own playlists per service (example list shown in the share flow). */
const MY_LISTS: Omit<MusicPlaylist, "service" | "owner" | "example">[] = [
  { id: "rooftop", title: "Rooftop Run-up", cover: BASE + "/wine-example/party-1.jpg", tracks: tracks("a1", "a2", "a3", "a4", "a5", "b1") },
  { id: "neon", title: "Late Night Neon", cover: BASE + "/wine-example/party-3.jpg", tracks: tracks("b1", "b2", "b3", "b4", "a3") },
  { id: "sunday", title: "Sunday Reset", cover: BASE + "/wine-example/books-1.jpg", tracks: tracks("c2", "c3", "a2", "b3") },
  { id: "snow", title: "Snow Day Drive", cover: BASE + "/wine-example/trip-3.jpg", tracks: tracks("c1", "a4", "b4", "a5") },
];
export const EX_FRIENDS: MusicHost[] = [
  { name: "Ama", handle: "example_ama", service: "spotify" }, { name: "Jo", handle: "example_jo", service: "spotify" }, { name: "Kofi", handle: "example_kofi", service: "spotify" },
];
/** Friends' Wrapped-style top lists (what GET /v1/me/top/{tracks,artists} would return), invented. */
export const EX_TOPS: Record<string, TopItems> = {
  you: { tracks: ["a3", "b1", "a4", "a1", "b3"], artists: ["Sample Sound", "Mock Beats", "Demo Duo", "Example Artist", "Fake Fam"] },
  example_ama: { tracks: ["b1", "a3", "a4", "b3", "a2"], artists: ["Sample Sound", "Mock Beats", "Demo Duo", "Pixel Pines", "Example Artist"] },
  example_jo: { tracks: ["a3", "b2", "a1", "b4", "a5"], artists: ["Fake Fam", "Sample Sound", "Lo-Fi Lamps", "Pixel Pines", "The Placeholders"] },
  example_kofi: { tracks: ["a1", "a3", "b1", "a2", "b4"], artists: ["Example Artist", "The Placeholders", "Mock Beats", "Neon Nobody", "Sample Sound"] },
  example_zoe: { tracks: ["b3", "a5", "a3", "b2", "a4"], artists: ["Sample Sound", "The Placeholders", "Pixel Pines", "Neon Nobody", "Fake Fam"] },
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
export type SharedPlaylist = { id: string; service: MusicServiceId; title: string; cover: string; tracks: MusicTrack[]; host: MusicHost; spotifyId?: string; thumbs: string[]; playlistUrl: string; jamUrl?: string; pasted: boolean };
const THUMBS = [BASE + "/wine-example/party-2.jpg", BASE + "/wine-example/party-4.jpg", BASE + "/wine-example/party-3.jpg"];
export function sharedFrom(p: MusicPlaylist, host: MusicHost, jamUrl?: string): SharedPlaylist {
  return { id: p.id, service: p.service, title: p.title, cover: p.cover, tracks: p.tracks, host, spotifyId: p.spotifyId, thumbs: THUMBS, playlistUrl: spotifyPlaylistUrl(p), jamUrl, pasted: false };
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
  return { id: "link-" + Date.now(), service: "spotify", title: o.title || "Spotify playlist", cover: o.cover || BASE + "/wine-example/party-3.jpg", tracks: EX_TRACKS, host: o.host, thumbs: THUMBS, playlistUrl: o.url, jamUrl: o.jamUrl, pasted: true };
}
