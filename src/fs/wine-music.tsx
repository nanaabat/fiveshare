"use client";
/* Wine music (MOCKUP visuals; the links are real). Wine only, no audio, no real sign-in.
   WinePlayer: a full-screen now-playing player (laid out like a phone now-playing screen: solid colour sampled from the cover art, flat vertical
   gradient, NO blur). It opens from the music icon on a party post, or from "Tap in" on a playlist someone shared to Wine. It is the visual layer:
   the real way to listen together is Spotify's own Jam, so its listen-together card offers "Join Jam in Spotify" (a plain link) and "Join playlist".
   WineShareSheet: share a playlist by PASTING A SPOTIFY LINK (a collaborative-playlist invite, a plain playlist link or a Blend invite) plus an
   optional Jam link. The link is validated (open.spotify.com / spotify.link only) and previewed with Spotify's no-auth oEmbed (example art if it fails).

   LATER (not built): five-native sync, where five keeps the shared session (track + position) in the worker for people who are not in a Spotify Jam
   (see SessionSync in wine-music-services.ts), and "Connect Spotify" (Web API + PKCE) to import your own playlists and top songs. Connect Spotify stays
   optional and only flips a flag in localStorage here. Apple Music is not shown for now (Spotify only) but stays in the services interface.
   The progress bar is a silent one-second ticker. */
import { useEffect, useRef, useState } from "react";
import { lookupPreview, PREVIEW_CREDIT, type Preview } from "./wine-preview";
import { WineProfile } from "./wine-profile";
import {
  SERVICE_LABEL, VISIBLE_SERVICES, PROFILES, profileFor, type JoinCtx, EX_JAM_URL, LINK_KIND_LABEL, parseSpotifyLink, fetchSpotifyPreview, sharedFromLink, spotifyTrackUrl, spotifyPlaylistUrl, EX_FRIENDS, EX_TRACKS, BLEND_HANDLES, blendTracks, tasteMatch, handleName, getMusicService, connectedServiceIds,
  type MusicHost, type MusicServiceId, type MusicTrack, type PlayerSource, type SharedPlaylist,
} from "./wine-music-services";

const mmss = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
const st = { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/* ---- icons (row icons: same 24 grid / 1.55 stroke as the feed's other row icons; player icons: filled/2px like the reference) ---- */
export const MusicRowIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9.5 17.4V6.2l9-1.8v11.2" {...st} /><circle cx="7.3" cy="17.6" r="2.2" {...st} /><circle cx="16.3" cy="15.8" r="2.2" {...st} /></svg>;
export const HeadphonesIcon = ({ size = 26 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 15v-2.5a8 8 0 0 1 16 0V15" {...st} /><rect x="3.2" y="14.2" width="4.2" height="6.4" rx="1.8" {...st} /><rect x="16.6" y="14.2" width="4.2" height="6.4" rx="1.8" {...st} /></svg>;
/** Original simple marks (not the brands' official logos): Spotify = disc with three arcs, Apple Music = note in a rounded square. */
/** Spotify = the official simple-icons glyph (filled, currentColor). Apple Music = an original note-in-a-rounded-square mark (not Apple's logo). */
export const SpotifyGlyph = ({ size = 20 }: { size?: number }) => <svg className="wf-sp" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" /></svg>;
export const ServiceGlyph = ({ service, size = 20 }: { service: MusicServiceId; size?: number }) => service === "spotify"
  ? <SpotifyGlyph size={size} />
  : <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden><rect x="3.6" y="3.6" width="16.8" height="16.8" rx="4.4" {...st} /><path d="M10.4 16.2V8.6l4.6-1v7.4" {...st} /><circle cx="9.2" cy="16.4" r="1.4" {...st} /><circle cx="13.8" cy="15.4" r="1.4" {...st} /></svg>;
const W = { fill: "none", stroke: "#fff", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ChevronDown = () => <svg width="16" height="9" viewBox="0 0 16 9" fill="none" aria-hidden><path d="M1.2 1.2 8 7.6l6.8-6.4" {...W} strokeWidth={1.9} /></svg>;
const Dots3 = () => <svg width="16" height="4" viewBox="0 0 16 4" aria-hidden><circle cx="2" cy="2" r="1.7" fill="#fff" /><circle cx="8" cy="2" r="1.7" fill="#fff" /><circle cx="14" cy="2" r="1.7" fill="#fff" /></svg>;
const PlusCircle = () => <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden><circle cx="15" cy="15" r="13.4" {...W} strokeWidth={2.2} /><path d="M15 8.5v13M8.5 15h13" {...W} strokeWidth={2.2} /></svg>;
const CheckCircle = () => <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden><circle cx="15" cy="15" r="13.4" fill="#fff" stroke="#fff" strokeWidth="2.2" /><path d="M9.2 15.4l4 4 7.6-8.4" fill="none" stroke="var(--wp-b)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const ShuffleI = () => <svg width="23" height="21" viewBox="0 0 23 21" fill="none" aria-hidden><path d="M1.5 4.5h3.2c3 0 4.6 2 6 5.6s3 5.6 6 5.6h3.3M1.5 15.7h3.2c1.5 0 2.7-.6 3.7-1.6M12.4 6.4c1-1.2 2.3-1.9 4-1.9h3.5" {...W} /><path d="M17.8 1.6l3.2 2.9-3.2 2.9M17.8 12.8l3.2 2.9-3.2 2.9" {...W} /></svg>;
const PrevI = () => <svg width="19" height="20" viewBox="0 0 19 20" aria-hidden><rect x="0.6" y="0.8" width="3.4" height="18.4" rx="1.3" fill="#fff" /><path d="M17.9 2.4v15.2c0 .9-1 1.4-1.7.9L6 11.3a1.4 1.4 0 0 1 0-2.3L16.2 1.5c.7-.5 1.7 0 1.7.9Z" fill="#fff" stroke="#fff" strokeWidth="1" strokeLinejoin="round" /></svg>;
const NextI = () => <svg width="19" height="20" viewBox="0 0 19 20" aria-hidden><rect x="15" y="0.8" width="3.4" height="18.4" rx="1.3" fill="#fff" /><path d="M1.1 2.4v15.2c0 .9 1 1.4 1.7.9L13 11.3a1.4 1.4 0 0 0 0-2.3L2.8 1.5c-.7-.5-1.7 0-1.7.9Z" fill="#fff" stroke="#fff" strokeWidth="1" strokeLinejoin="round" /></svg>;
const RepeatI = () => <svg width="23" height="21" viewBox="0 0 23 21" fill="none" aria-hidden><path d="M9.5 16.5H6a4.5 4.5 0 0 1-4.5-4.5V6A4.5 4.5 0 0 1 6 1.5h11A4.5 4.5 0 0 1 21.5 6v6a4.5 4.5 0 0 1-4.5 4.5h-1.5" {...W} /><path d="M12.2 13.3 9 16.5l3.2 3.2" {...W} /></svg>;
const PauseI = () => <svg width="22" height="24" viewBox="0 0 22 24" aria-hidden><rect x="1" y="1" width="7.4" height="22" rx="1.4" fill="var(--wp-b)" /><rect x="13.6" y="1" width="7.4" height="22" rx="1.4" fill="var(--wp-b)" /></svg>;
const PlayBigI = () => <svg width="24" height="26" viewBox="0 0 24 26" aria-hidden><path d="M3.6 3.4v19.2c0 1 1.1 1.6 2 1.1L21 14.1c.8-.5.8-1.7 0-2.2L5.6 2.3c-.9-.5-2 .1-2 1.1Z" fill="var(--wp-b)" /></svg>;
const HeadsetGreen = () => <svg width="21" height="19" viewBox="0 0 21 19" fill="none" aria-hidden><path d="M2 12.5V10a8.5 8.5 0 0 1 17 0v2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><rect x="1.2" y="10.8" width="4.6" height="6.8" rx="2.1" stroke="currentColor" strokeWidth="2" /><rect x="15.2" y="10.8" width="4.6" height="6.8" rx="2.1" stroke="currentColor" strokeWidth="2" /></svg>;
const ConnectI = () => <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden><g fill="#fff"><circle cx="10" cy="10" r="2.6" /><circle cx="10" cy="3.6" r="1.4" /><circle cx="10" cy="16.4" r="1.4" /><circle cx="4.4" cy="6.6" r="1.4" /><circle cx="15.6" cy="6.6" r="1.4" /><circle cx="4.4" cy="13.4" r="1.4" /><circle cx="15.6" cy="13.4" r="1.4" /><circle cx="1.2" cy="10" r="1" /><circle cx="18.8" cy="10" r="1" /></g></svg>;
const ShareI = () => <svg width="16" height="19" viewBox="0 0 16 19" fill="none" aria-hidden><path d="M5 6.6H3.6A1.9 1.9 0 0 0 1.7 8.5v7.4a1.9 1.9 0 0 0 1.9 1.9h8.8a1.9 1.9 0 0 0 1.9-1.9V8.5a1.9 1.9 0 0 0-1.9-1.9H11M8 11.4V1.6M4.6 4.8 8 1.4l3.4 3.4" {...W} strokeWidth={1.8} /></svg>;
const QueueI = () => <svg width="15" height="14" viewBox="0 0 15 14" fill="none" aria-hidden><rect x="0.9" y="0.9" width="13.2" height="5.2" rx="2.6" {...W} strokeWidth={1.8} /><path d="M1 9.7h13M1 13h13" {...W} strokeWidth={1.8} /></svg>;
const CheckI = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5.5 12.5 10 17l8.5-9.5" {...W} strokeWidth={2.4} /></svg>;
const CloseI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const PlusI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
const LinkI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export const NoteI = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 17.5V6.3l9.5-2v11" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /><circle cx="6.8" cy="17.7" r="2.3" stroke="#fff" strokeWidth="1.7" /><circle cx="16.3" cy="15.8" r="2.3" stroke="#fff" strokeWidth="1.7" /></svg>;
export const PeopleI = () => <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden><g fill="#fff"><circle cx="12" cy="7.6" r="2.7" /><circle cx="5.6" cy="9.4" r="2.2" /><circle cx="18.4" cy="9.4" r="2.2" /><path d="M7.6 17.8c0-2.5 1.9-4.2 4.4-4.2s4.4 1.7 4.4 4.2v1H7.6v-1Z" /><path d="M1.8 17.4c0-1.8 1.3-3.2 3.1-3.2.9 0 1.6.2 2.2.7-.9.9-1.4 2-1.4 3.3v.6H1.8v-1.4ZM22.2 17.4c0-1.8-1.3-3.2-3.1-3.2-.9 0-1.6.2-2.2.7.9.9 1.4 2 1.4 3.3v.6h3.9v-1.4Z" /></g></svg>;
export const BlendI = () => <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden><circle cx="9.4" cy="13.4" r="6.2" fill="#fff" fillOpacity=".92" /><circle cx="15.2" cy="10.4" r="6.2" fill="#fff" fillOpacity=".8" /></svg>;
export const JamI = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="10.2" cy="9.4" r="1.9" stroke="#fff" strokeWidth="1.5" /><circle cx="14.8" cy="10.6" r="1.7" stroke="#fff" strokeWidth="1.5" /><path d="M7.4 15.4c.3-1.6 1.5-2.5 2.9-2.5s2.6.9 2.9 2.5M12.8 15.2c.2-1.2 1-2 2.1-2s1.9.8 2.1 2" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" /><path d="M20.2 12.8a8.2 8.2 0 0 1-12.5 5.6M3.8 11.2A8.2 8.2 0 0 1 16.3 5.6" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" /><path d="M16.8 3.4l-.4 2.6-2.6-.5M7.2 20.6l.4-2.6 2.6.5" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const UploadI = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M7.5 9.5H6.4A1.9 1.9 0 0 0 4.5 11.4v7.2a1.9 1.9 0 0 0 1.9 1.9h11.2a1.9 1.9 0 0 0 1.9-1.9v-7.2a1.9 1.9 0 0 0-1.9-1.9h-1.1M12 14.5V3.5M8.4 6.8 12 3.2l3.6 3.6" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const PlayBlack = () => <svg width="24" height="26" viewBox="0 0 24 26" aria-hidden><path d="M5 3.6v18.8c0 1 1.1 1.6 2 1.1l15-9.4c.8-.5.8-1.7 0-2.2L7 2.5c-.9-.5-2 .1-2 1.1Z" fill="#000" /></svg>;
export const PauseBlack = () => <svg width="22" height="24" viewBox="0 0 22 24" aria-hidden><rect x="3" y="2" width="5.6" height="20" rx="1.3" fill="#000" /><rect x="13.4" y="2" width="5.6" height="20" rx="1.3" fill="#000" /></svg>;

/* ---- background colour sampled from the cover art: average colour, then the same hue pulled to a mid tone (like the olive in the reference). Bottom = 0.44 x top. ---- */
type RGB = [number, number, number];
const FALLBACK: RGB = [148, 129, 82];
function toMidTone(r: number, g: number, b: number, bold = false): RGB {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0; const d = mx - mn;
  if (d) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  const s = Math.min(bold ? 0.85 : 0.5, d ? d / (1 - Math.abs(mx + mn - 1)) * (bold ? 1.6 : 1) : 0), l = bold ? 0.4 : 0.45; // grey art stays grey (no invented hue)
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => { t = (t + 1) % 1; return Math.round(255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p)); };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
export function useCoverColor(src: string, known?: RGB, bold = false): RGB {
  const [c, setC] = useState<RGB>(FALLBACK);
  useEffect(() => {
    if (known || !src) return;
    let live = true; const img = new Image(); img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const cv = document.createElement("canvas"); cv.width = cv.height = 16; const x = cv.getContext("2d"); if (!x) return;
        x.drawImage(img, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4; if (live) setC(toMidTone(r / n, g / n, b / n, bold));
      } catch { /* tainted canvas: keep the fallback */ }
    };
    img.src = src; return () => { live = false; };
  }, [src, known, bold]);
  return known ? toMidTone(known[0], known[1], known[2], bold) : c;
}

/* ---- connection state (reads the mock services; real: tokens held by the worker) ---- */
export function useMusicConnections() {
  const [, bump] = useState(0);
  const [busy, setBusy] = useState<MusicServiceId | null>(null);
  useEffect(() => { bump((n) => n + 1); }, []); // localStorage is only readable after mount
  const connect = async (id: MusicServiceId) => { setBusy(id); try { await getMusicService(id).connect(); } finally { setBusy(null); bump((n) => n + 1); } };
  const disconnect = (id: MusicServiceId) => { getMusicService(id).disconnect(); bump((n) => n + 1); };
  return { connected: connectedServiceIds(), busy, connect, disconnect };
}

/** Connect buttons for the services in VISIBLE_SERVICES (Spotify only for now). Optional: only for importing your own playlists and top songs later. dark = inside the player. */
function ConnectButtons({ dark, busy, connected, onConnect }: { dark?: boolean; busy: MusicServiceId | null; connected: MusicServiceId[]; onConnect: (id: MusicServiceId) => void }) {
  return (
    <div className={"wf-conn" + (dark ? " wf-conn--dark" : "")}>
      {VISIBLE_SERVICES.map((id) => (
        <button key={id} type="button" className={"wf-conn__b wf-conn__b--" + id} disabled={busy !== null || connected.includes(id)} onClick={() => onConnect(id)}>
          <ServiceGlyph service={id} size={20} />
          <span>{connected.includes(id) ? SERVICE_LABEL[id] + " connected" : busy === id ? "Connecting…" : "Connect " + SERVICE_LABEL[id]}</span>
          {connected.includes(id) && <CheckI />}
        </button>
      ))}
    </div>
  );
}

type Listener = { name: string; handle: string; you?: boolean; img?: string };
const KNOWN = ["example_ama", "example_jo", "example_kofi", "example_zoe", "example_you"];

/* =====================================================================================================================================
   Full-screen player. Real songs: each has a verified Spotify link, album art, and (when one exists) a real 30s preview looked up with the iTunes
   Search API and played in an <audio> element. Nothing plays until the person taps play. The Listen together panel is glass (the one other
   place besides the Join sheet that may blur): translucent grey + backdrop blur, listeners pop in one by one.
   ===================================================================================================================================== */
export function WinePlayer({ source, onClose, onShare, onJoin }: { source: PlayerSource; onClose: () => void; onShare: () => void; onJoin: (c: JoinCtx) => void }) {
  const [view, setView] = useState<"player" | "queue">("player");
  const [blended, setBlended] = useState(false);
  const [added, setAdded] = useState<MusicTrack[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [idx, setIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0); // only used when a song has no preview (demo progress)
  const [playing, setPlaying] = useState(false); // silent until the person taps play
  const [pv, setPv] = useState<Preview | null | undefined>(undefined); // undefined = looking it up, null = none found
  const [pt, setPt] = useState(0); // preview position in seconds (real, from the <audio> element)
  const [pdur, setPdur] = useState(30);
  const [shuffle, setShuffle] = useState(false);
  const [liked, setLiked] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [invited, setInvited] = useState(false);
  const [profile, setProfile] = useState<string | null>(null);
  const [nJoined, setNJoined] = useState(1);
  const conn = useMusicConnections();
  const mine = conn.connected[0] ?? null;
  const audio = useRef<HTMLAudioElement>(null);
  const tracks = [...(blended ? blendTracks() : source.tracks.length ? source.tracks : EX_TRACKS), ...added];
  const cur = tracks[idx] ?? tracks[0];
  const [r, g, b] = useCoverColor(cur.art ? "" : source.cover, cur.rgb);
  const [qr, qg, qb] = useCoverColor(source.cover);
  const match = tasteMatch();
  const draftRef = useRef<HTMLInputElement>(null);
  const jam = source.jamUrl;
  const plUrl = source.playlistUrl;
  const ctx: JoinCtx = { title: source.title, playlistUrl: plUrl, kind: source.kind ?? "playlist", jamUrl: jam };

  const listeners: Listener[] = [
    { name: "You", handle: "example_you", you: true, img: PROFILES.example_you.avatar },
    ...(source.shared ? [{ name: source.host.name, handle: source.host.handle, img: KNOWN.includes(source.host.handle) ? profileFor(source.host.handle).avatar : undefined }] : []),
    ...EX_FRIENDS.filter((f) => !source.shared || f.handle !== source.host.handle).map((f) => ({ name: f.name, handle: f.handle, img: profileFor(f.handle).avatar })),
  ].slice(0, 4);
  const others = listeners.filter((l) => !l.you).map((l) => l.name);
  const statusLine = nJoined > 1 ? "With " + others.slice(0, nJoined - 1).slice(0, 3).join(", ") + " · on Spotify" : "Listening on Spotify";

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") { if (connectOpen) setConnectOpen(false); else if (!profile) onClose(); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose, connectOpen, profile]);
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = o; }; }, []);
  // listeners "join" one by one (example); each new row pops in
  useEffect(() => { if (nJoined >= listeners.length) return; const t = window.setTimeout(() => setNJoined((n) => n + 1), nJoined === 1 ? 900 : 1100); return () => window.clearTimeout(t); }, [nJoined, listeners.length]);
  // find the real 30s preview for this song (silent: this only gets the URL)
  useEffect(() => {
    let live = true; setPv(undefined); setPt(0); setElapsed(0);
    const a = audio.current; if (a) { a.pause(); a.removeAttribute("src"); a.load(); }
    void lookupPreview(cur).then((p) => { if (live) setPv(p); });
    return () => { live = false; };
  }, [cur.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const startPreview = (p: Preview) => { const a = audio.current; if (!a) return; if (a.getAttribute("src") !== p.url) a.src = p.url; void a.play().catch(() => setPlaying(false)); };
  useEffect(() => { const a = audio.current; if (!a) return; if (!playing) { a.pause(); return; } if (pv) startPreview(pv); }, [playing, pv]); // eslint-disable-line react-hooks/exhaustive-deps
  // songs with no preview: a silent one-second ticker keeps the bar moving (demo progress)
  useEffect(() => { if (!playing || pv !== null) return; const t = window.setInterval(() => setElapsed((e) => e + 1), 1000); return () => window.clearInterval(t); }, [playing, pv]);
  useEffect(() => { if (pv === null && elapsed >= cur.secs) go(1); }, [elapsed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (adding) draftRef.current?.focus({ preventScroll: true }); }, [adding]);

  const go = (d: number) => { setIdx((i) => shuffle && d > 0 ? Math.floor(Math.random() * tracks.length) : (i + d + tracks.length) % tracks.length); setLiked(false); };
  const toggle = () => { const next = !playing; setPlaying(next); if (next && pv) startPreview(pv); else if (!next) audio.current?.pause(); }; // play() runs inside the tap
  const playIdx = (i: number) => { setIdx(i); setPlaying(true); setView("player"); };
  const hasPv = !!pv;
  const dur = hasPv ? (pdur || 30) : cur.secs;
  const pos = hasPv ? Math.min(pt, dur) : Math.min(elapsed, cur.secs);
  const seek = (e: React.MouseEvent<HTMLDivElement>) => { const rc = e.currentTarget.getBoundingClientRect(); const f = Math.max(0, Math.min(1, (e.clientX - rc.left) / rc.width)); if (hasPv && audio.current) { audio.current.currentTime = f * dur; setPt(f * dur); } else setElapsed(Math.round(f * cur.secs)); };
  const invite = () => { setInvited(true); window.setTimeout(() => setInvited(false), 2200); };
  const addSong = () => { const name = draft.trim(); if (!name) return; setAdded((t) => [...t, { id: "u" + t.length + name, title: name, artist: "You", secs: 180, example: true }]); setDraft(""); setAdding(false); };
  const style = { "--wp-a": "rgb(" + r + "," + g + "," + b + ")", "--wp-b": "rgb(" + Math.round(r * 0.44) + "," + Math.round(g * 0.44) + "," + Math.round(b * 0.44) + ")", "--wq-a": "rgb(" + qr + "," + qg + "," + qb + ")" } as React.CSSProperties;
  const creditLine = pv ? PREVIEW_CREDIT + " · 30s" : pv === undefined ? "Finding a preview…" : "No preview found · demo progress";
  const totalSecs = tracks.reduce((a, t) => a + t.secs, 0);
  const coverSrc = cur.art ?? source.cover;
  const hostProfile = source.shared ? source.host.handle : null;

  return (
    <div className={"wp" + (view === "queue" ? " is-queue" : "")} style={style} role="dialog" aria-label={"Now playing: " + cur.title}>
      {/* the preview player: a plain <audio>, no autoplay, started only by the play button */}
      <audio ref={audio} preload="none" onTimeUpdate={(e) => setPt(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setPdur(e.currentTarget.duration || 30)} onEnded={() => go(1)} onError={() => setPv(null)} />
      <div className="wp__scroll">
        {view === "player" ? (
          <>
            <header className="wp__bar">
              <button type="button" className="wp__bar-b" aria-label="Close player" onClick={onClose}><ChevronDown /></button>
              <span className="wp__cap">Playing from “{source.title}”</span>
              <button type="button" className="wp__bar-b" aria-label="More" aria-expanded={menu} onClick={() => setMenu(!menu)}><Dots3 /></button>
              {menu && (
                <div className="wp__menu" role="menu">
                  <a role="menuitem" className="wp__menu-a" href={spotifyTrackUrl(cur)} target="_blank" rel="noopener noreferrer" onClick={() => setMenu(false)}><SpotifyGlyph size={16} /> Open in Spotify</a>
                  <button type="button" role="menuitem" onClick={() => { setMenu(false); invite(); }}>{invited ? "Invite sent (example)" : "Invite friends"}</button>
                  <button type="button" role="menuitem" onClick={() => { setMenu(false); onShare(); }}>Share a playlist to Wine</button>
                  <button type="button" role="menuitem" onClick={onClose}>Leave session</button>
                </div>
              )}
            </header>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="wp__cover" src={coverSrc} alt="" draggable={false} />
            <div className="wp__meta">
              <div className="wp__titles">
                <h2 className="wp__title">{cur.title}</h2>
                <p className="wp__artist">{cur.explicit && <span className="wp__ex" aria-label="Explicit" title="Explicit">E</span>}<span>{cur.artist}</span></p>
              </div>
              <a className="wp__sp" href={spotifyTrackUrl(cur)} target="_blank" rel="noopener noreferrer" aria-label={"Open " + cur.title + " in Spotify"} title="Open in Spotify"><SpotifyGlyph size={26} /></a>
              <button type="button" className="wp__plus" aria-label={liked ? "Added to the group playlist" : "Add to the group playlist"} aria-pressed={liked} onClick={() => setLiked(!liked)}>{liked ? <CheckCircle /> : <PlusCircle />}</button>
            </div>
            <div className="wp__prog">
              <div className="wp__bar-track" role="slider" aria-label="Progress" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(pos)} onClick={seek}>
                <div className="wp__bar-fill" style={{ width: (pos / dur) * 100 + "%" }} /><i className="wp__knob" style={{ left: (pos / dur) * 100 + "%" }} />
              </div>
              <div className="wp__times"><span>{mmss(pos)}</span><span className="wp__credit">{creditLine}</span><span>-{mmss(Math.max(0, dur - pos))}</span></div>
            </div>
            <div className="wp__ctl">
              <button type="button" className={"wp__c wp__c--shuffle" + (shuffle ? " is-on" : "")} aria-label="Shuffle" aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)}><ShuffleI /></button>
              <button type="button" className="wp__c wp__c--prev" aria-label="Previous" onClick={() => go(-1)}><PrevI /></button>
              <button type="button" className="wp__c wp__c--play" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>{playing ? <PauseI /> : <PlayBigI />}</button>
              <button type="button" className="wp__c wp__c--next" aria-label="Next" onClick={() => go(1)}><NextI /></button>
              <button type="button" className="wp__c wp__c--repeat" aria-label="Repeat" onClick={() => { if (audio.current) audio.current.currentTime = 0; setPt(0); setElapsed(0); }}><RepeatI /></button>
            </div>
            <div className="wp__dev">
              {jam
                ? <a className="wp__green" href={jam} target="_blank" rel="noopener noreferrer" aria-label={statusLine + ". Join the Jam in Spotify"}><HeadsetGreen /><span>{statusLine}</span></a>
                : <span className="wp__green" aria-label={statusLine}><HeadsetGreen /><span>{statusLine}</span></span>}
              <span className="wp__dev-ic">
                <button type="button" aria-label="Connect Spotify (optional)" onClick={() => setConnectOpen(true)}><ConnectI /></button>
                <button type="button" aria-label="Invite friends" onClick={invite}><ShareI /></button>
                <button type="button" aria-label="Queue and playlist" onClick={() => setView("queue")}><QueueI /></button>
              </span>
            </div>

            <section className="wp__card wp-glass" aria-label="Listen together">
              <div className="wp__card-h"><h3>Listen together</h3><span className="wp__pill"><i aria-hidden /> Spotify Jam</span></div>
              <p className="wp__card-s">{hostProfile ? <><button type="button" className="wp__lnk" onClick={() => setProfile(hostProfile)}>{source.host.name}</button>'s playlist on Spotify</> : "Party playlist"} · <span className="wp__exl">Example friends</span></p>
              <ul className="wp__who" aria-live="polite">
                {listeners.slice(0, nJoined).map((l) => (
                  <li key={l.handle} className="wp__who-r is-pop">
                    <button type="button" className="wp__who-b" onClick={() => setProfile(l.handle)} aria-label={"Open " + l.name + "'s music profile"}>
                      <span className="wp__av">{l.img ? <img src={l.img} alt="" draggable={false} /> : l.name[0]}</span>
                      <span className="wp__who-n"><b>{l.name}</b><small>{l.you ? "Listening on Spotify" : <><SpotifyGlyph size={12} /> Spotify</>}</small></span>
                    </button>
                    <span className="wp__live"><span className="wp__eq" aria-hidden><i /><i /><i /></span> listening</span>
                  </li>
                ))}
              </ul>
              <div className="wp__acts">
                {jam ? (
                  <a className="wp__act" href={jam} target="_blank" rel="noopener noreferrer"><span className="wp__well"><JamI /></span><span className="wp__act-t"><b>Join Jam in Spotify</b><small>Opens the host's Jam in your Spotify</small></span><i aria-hidden>›</i></a>
                ) : (
                  <div className="wp__act wp__act--off"><span className="wp__well"><JamI /></span><span className="wp__act-t"><b>No Jam on this post yet</b><small>The host can start one in Spotify (Premium)</small></span></div>
                )}
                <a className="wp__act" href={plUrl} target="_blank" rel="noopener noreferrer"><span className="wp__well"><NoteI /></span><span className="wp__act-t"><b>Join playlist in Spotify</b><small>Add it to your library</small></span><i aria-hidden>›</i></a>
                <button type="button" className="wp__act" onClick={() => onJoin(ctx)}><span className="wp__well"><PeopleI /></span><span className="wp__act-t"><b>More ways to join</b><small>Collaborative playlist, Blend and Jam</small></span><i aria-hidden>›</i></button>
                <button type="button" className="wp__act" onClick={invite}><span className="wp__well"><LinkI /></span><span className="wp__act-t"><b>{invited ? "Invite sent (example)" : "Invite friends to Wine"}</b><small>Send them this session</small></span><i aria-hidden>›</i></button>
                <div className="wp__act wp__act--static"><span className="wp__well wp__well--pair" aria-hidden><span className="wp__pair-i">Y</span><span className="wp__pair-i wp__pair-i--b">{match.name[0]}</span></span><span className="wp__act-t"><b>@{match.handle}</b><small>You both have {match.artist} in your top 5 · {match.count} artists in common</small></span></div>
                <div className={"wp__act wp__act--static" + (blended ? " is-on" : "")}><span className="wp__well"><BlendI /></span><span className="wp__act-t"><b>Blend from Wrapped</b><small>Friends' top songs, mixed · example</small></span><button type="button" className="wp__chip" aria-pressed={blended} onClick={() => { setBlended(!blended); setIdx(0); setElapsed(0); }}>{blended ? <><CheckI /> Blended</> : "Blend"}</button></div>
                <button type="button" className="wp__act" onClick={onShare}><span className="wp__well"><SpotifyGlyph size={20} /></span><span className="wp__act-t"><b>Share a playlist to Wine</b><small>Paste a Spotify playlist, Blend or Jam link</small></span><i aria-hidden>›</i></button>
                <button type="button" className="wp__act" onClick={() => setConnectOpen(true)}><span className="wp__well"><ConnectI /></span><span className="wp__act-t"><b>{mine ? "Spotify connected (example)" : "Connect Spotify (optional)"}</b><small>Only to import your playlists and top songs later</small></span><i aria-hidden>›</i></button>
              </div>
              <p className="wp__how">Jam is Spotify's own live listen-together: everyone plays from their own Spotify at the same moment. The host needs Premium.</p>
              <p className="wp__fine">Mockup player: the 30s preview plays here, friends are examples. The links are real: they open Spotify.</p>
            </section>
          </>
        ) : (
          <>
            <header className="wp__bar">
              <button type="button" className="wp__bar-b" aria-label="Back to the player" onClick={() => setView("player")}><ChevronDown /></button>
              <span className="wp__cap" />
              <a className="wp__bar-b" href={plUrl} target="_blank" rel="noopener noreferrer" aria-label="Open playlist in Spotify" title="Open in Spotify"><Dots3 /></a>
            </header>
            <div className="wq">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="wq__cover" src={source.cover} alt="" draggable={false} />
              <h2 className="wq__title">{source.title}</h2>
              <button type="button" className="wq__by" onClick={() => setProfile(source.host.handle)} aria-label={"Open " + source.host.name + "'s music profile"}>
                <span className="wq__by-av">{KNOWN.includes(source.host.handle) ? <img src={profileFor(source.host.handle).avatar} alt="" /> : source.host.name[0]}</span><b>{source.host.name}</b>
              </button>
              <p className="wq__meta">Playlist · {tracks.length} songs, {Math.floor(totalSecs / 60)} min</p>
              <div className="wq__ctl">
                <span className="wq__ctl-l">
                  <button type="button" className="wq__ib" aria-label={liked ? "Added to your library" : "Add to your library"} aria-pressed={liked} onClick={() => setLiked(!liked)}>{liked ? <CheckCircle /> : <PlusCircle />}</button>
                  <button type="button" className="wq__ib" aria-label="Invite friends" onClick={invite}><ShareI /></button>
                  <a className="wq__ib" href={plUrl} target="_blank" rel="noopener noreferrer" aria-label="Open playlist in Spotify" title="Open in Spotify"><SpotifyGlyph size={24} /></a>
                </span>
                <span className="wq__ctl-r">
                  <button type="button" className={"wq__ib" + (shuffle ? " is-on" : "")} aria-label="Shuffle" aria-pressed={shuffle} onClick={() => setShuffle(!shuffle)}><ShuffleI /></button>
                  <button type="button" className="wq__play" aria-label={playing ? "Pause" : "Play"} onClick={() => { if (!playing) { setPlaying(true); if (pv) startPreview(pv); } else toggle(); }}>{playing ? <PauseBlack /> : <PlayBlack />}</button>
                </span>
              </div>
              <ol className="wq__list">
                {tracks.map((t, i) => (
                  <li key={t.id + i} className={"wq__item" + (i === idx ? " is-cur" : "")}>
                    <button type="button" className="wq__row" onClick={() => playIdx(i)}>
                      {t.art ? <img className="wq__th" src={t.art} alt="" loading="lazy" draggable={false} /> : <span className="wq__th wq__th--ph"><NoteI /></span>}
                      <span className="wq__t"><b>{t.title}</b><small>{t.explicit && <span className="wp__ex">E</span>}<span>{t.artist}{t.note ? " · " + t.note : ""}</span></small></span>
                    </button>
                    <a className="wq__sp" href={spotifyTrackUrl(t)} target="_blank" rel="noopener noreferrer" aria-label={"Open " + t.title + " in Spotify"} title="Open in Spotify"><SpotifyGlyph size={22} /></a>
                  </li>
                ))}
                <li>
                  {adding ? (
                    <form className="wq__add" onSubmit={(e) => { e.preventDefault(); addSong(); }}>
                      <input ref={draftRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Song title" aria-label="Song title" autoComplete="off" spellCheck={false} />
                      <button type="submit" disabled={!draft.trim()}>Add</button>
                      <button type="button" className="wq__x" aria-label="Cancel" onClick={() => { setAdding(false); setDraft(""); }}><CloseI /></button>
                    </form>
                  ) : (
                    <button type="button" className="wq__row wq__row--add" onClick={() => setAdding(true)}><span className="wq__th wq__th--ph"><PlusI /></span><span className="wq__t"><b>Add a song</b><small><span>Anyone in the session can add</span></small></span></button>
                  )}
                </li>
              </ol>
              <a className="wq__open" href={plUrl} target="_blank" rel="noopener noreferrer"><SpotifyGlyph size={18} /> Open playlist in Spotify</a>
              <p className="wp__fine">Songs are real; each Spotify icon opens the full song in your own Spotify. Previews are 30 seconds. Friends are examples.</p>
            </div>
          </>
        )}
      </div>

      {profile && <WineProfile handle={profile} onClose={() => setProfile(null)} />}
      {connectOpen && (
        <>
          <button type="button" className="wp-scrim" aria-label="Close" onClick={() => setConnectOpen(false)} />
          <div className="wp-sheet" role="dialog" aria-label="Connect Spotify">
            <span className="wp-sheet__grab" aria-hidden />
            <h3>Connect Spotify (optional)</h3>
            <p>You don't need this to listen or to join a Jam: those open in your own Spotify. Connecting is only so five can import your own playlists and top songs later. Example: no real sign-in happens here.</p>
            <ConnectButtons dark busy={conn.busy} connected={conn.connected} onConnect={(id) => void conn.connect(id)} />
            <button type="button" className="wp-sheet__x" onClick={() => setConnectOpen(false)}>Not now</button>
          </div>
        </>
      )}
    </div>
  );
}

/* =====================================================================================================================================
   Share a playlist to Wine: paste a Spotify link (+ optional Jam link) -> preview -> post. No API, no auth. Light, opaque sheet in five's look.
   ===================================================================================================================================== */
type Prev = { state: "idle" | "loading" | "ok" | "fail"; title?: string; cover?: string };
export function WineShareSheet({ onClose, onPost }: { onClose: () => void; onPost: (p: SharedPlaylist) => void }) {
  const conn = useMusicConnections();
  const [link, setLink] = useState("");
  const [jamText, setJamText] = useState("");
  const [prev, setPrev] = useState<Prev>({ state: "idle" });
  const parsed = parseSpotifyLink(link);
  const jamParsed = parseSpotifyLink(jamText);
  const url = parsed.ok ? parsed.url : "";
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => {
    if (!url) { setPrev({ state: "idle" }); return; }
    let live = true; setPrev({ state: "loading" });
    const t = window.setTimeout(() => { void fetchSpotifyPreview(url).then((p) => { if (live) setPrev(p ? { state: "ok", ...p } : { state: "fail" }); }); }, 300);
    return () => { live = false; window.clearTimeout(t); };
  }, [url]);
  const pasteFromClipboard = async () => { try { const t = await navigator.clipboard.readText(); if (t) setLink(t.trim()); } catch { /* clipboard blocked: the person can paste by hand */ } };
  const jamBad = jamText.trim() !== "" && !jamParsed.ok;
  const canPost = parsed.ok && !jamBad && prev.state !== "loading";
  const post = () => {
    if (!parsed.ok || jamBad) return;
    const acct = getMusicService("spotify").account();
    onPost(sharedFromLink({ url: parsed.url, kind: parsed.kind, jamUrl: jamParsed.ok ? jamParsed.url : undefined, title: prev.title, cover: prev.cover, host: { name: "You", handle: acct?.handle ?? "example_you", service: "spotify" } }));
  };

  return (
    <>
      <button type="button" className="wf-sheet-scrim wf-sheet-scrim--top" aria-label="Close" onClick={onClose} />
      <div className="wf-sheet wf-sheet--top wf-glass" role="dialog" aria-label="Share a playlist to Wine">
        <div className="wf-sheet__bar"><span className="wf-sheet__grab" aria-hidden /><b className="wf-sheet__bar-t">Share a playlist</b><button type="button" className="wf-sheet__icon" aria-label="Close" onClick={onClose}><CloseI /></button></div>
        <div className="wf-sheet__body">
          <div className="wf-share-h"><b>Paste a Spotify link</b><small>A collaborative playlist invite (in Spotify: Invite collaborators), a playlist link, or a Blend invite.</small></div>
          <div className={"wf-paste" + (link.trim() && !parsed.ok ? " is-bad" : "")}>
            <input type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="open.spotify.com/playlist/… or spotify.link/…" aria-label="Spotify link" aria-invalid={!!link.trim() && !parsed.ok} autoComplete="off" autoCapitalize="off" spellCheck={false} />
            <button type="button" className="wf-paste__b" onClick={() => void pasteFromClipboard()}>Paste</button>
          </div>
          {link.trim() && !parsed.ok && <p className="wf-paste__err" role="alert">{parsed.reason}</p>}
          {parsed.ok && (
            <div className="wf-prev" aria-live="polite">
              {prev.state === "ok" ? <img src={prev.cover} alt="" /> : <span className="wf-prev__ph" aria-hidden><SpotifyGlyph size={26} /></span>}
              <span className="wf-prev__t">
                <b>{prev.state === "ok" ? prev.title : prev.state === "loading" ? "Loading preview…" : "Spotify playlist"}</b>
                <small>{LINK_KIND_LABEL[parsed.kind]} · {prev.state === "fail" ? "no preview, example art will show" : "from Spotify"}</small>
              </span>
              <span className="wf-pl__ck" aria-hidden>{prev.state === "ok" ? <CheckI /> : null}</span>
            </div>
          )}
          <div className="wf-share-h wf-share-h--2"><b>Jam link <span className="wf-opt">optional</span></b><small>Start a Jam in Spotify (host needs Premium) and paste its link so friends can listen live.</small></div>
          <div className={"wf-paste" + (jamBad ? " is-bad" : "")}>
            <input type="url" inputMode="url" value={jamText} onChange={(e) => setJamText(e.target.value)} placeholder="spotify.link/… (your Jam)" aria-label="Spotify Jam link" aria-invalid={jamBad} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          </div>
          {jamBad && !jamParsed.ok && <p className="wf-paste__err" role="alert">{jamParsed.reason}</p>}
          <button type="button" className="wf-primary" disabled={!canPost} onClick={post}>{parsed.ok ? (prev.state === "ok" ? "Post “" + prev.title + "” to Wine" : "Post to Wine") : "Paste a link to post"}</button>
          <p className="wf-fine">Friends tap Join playlist{jamParsed.ok ? " or Join Jam" : ""} and it opens in their own Spotify. Mockup: the post is saved on this device only.</p>
          <div className="wf-optc"><b>Connect Spotify <span className="wf-opt">optional</span></b><small>Only to pick from your own playlists and top songs later. Not needed to share.</small><ConnectButtons busy={conn.busy} connected={conn.connected} onConnect={(id) => void conn.connect(id)} /></div>
        </div>
      </div>
    </>
  );
}

export type { PlayerSource, MusicHost };
