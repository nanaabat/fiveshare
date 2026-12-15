"use client";
/* Wine music (MOCKUP, Wine only). A party (Vibe) post gets a music icon in its action row; it opens an opaque playlist sheet
   (cover, title, curator, example tracks, "Add a song", primary "Listen together"), and "Listen together" opens a session view
   (now playing + progress bar, friends listening, "Synced", Invite).

   HOW THE REAL THING WILL WORK (not built yet): five never streams or hosts music. Each listener plays the track from their OWN
   Apple Music or Spotify account (their own subscription, their own app). five only shares the session state: which track, the play/pause
   state and a position timestamp. The worker (fiveshare-api, D1) will hold that state per session and every phone will poll or subscribe
   to it and nudge its own player to the same position, which is what the "Synced" pill will mean. Nothing in this file plays audio:
   the progress bar is a silent, fake one-second ticker, and every song, artist, curator and friend below is clearly labelled Example.
   No blur anywhere: sheets are opaque, the scrim is a flat tint. */
import { useEffect, useRef, useState } from "react";
import type { WinePost } from "./wine-feed";

type Track = { id: string; title: string; artist: string; secs: number; example: boolean; note?: string };
type Friend = { name: string; service: "Apple Music" | "Spotify"; you?: boolean };

const EX_TRACKS: Track[] = [
  { id: "t1", title: "Midnight Countdown", artist: "Example Artist", secs: 192, example: true },
  { id: "t2", title: "Rooftop Static", artist: "The Placeholders", secs: 168, example: true },
  { id: "t3", title: "Ten Nine Eight", artist: "Sample Sound", secs: 211, example: true },
  { id: "t4", title: "Confetti Hours", artist: "Demo Duo", secs: 185, example: true },
  { id: "t5", title: "Last Song of the Year", artist: "Example Artist", secs: 242, example: true },
];
const EX_FRIENDS: Friend[] = [
  { name: "You", service: "Spotify", you: true }, { name: "Ama (example)", service: "Spotify" },
  { name: "Jo (example)", service: "Spotify" }, { name: "Kofi (example)", service: "Apple Music" },
];

/* ---- "Blend from Wrapped" (MOCKUP, all example data) ----
   Real version: each friend connects their own Spotify once (OAuth, scope user-top-read). The worker calls Spotify's top-items API for them,
   GET /v1/me/top/tracks and GET /v1/me/top/artists with time_range=short_term | medium_term | long_term (the same data behind Wrapped-style
   recaps), and stores just the top track and artist ids per friend. A blend is then computed from those lists: a song that is in more friends'
   top lists ranks higher, ties go to the better personal rank. Apple Music friends will contribute their own equivalent later. Nothing is
   shared unless a friend opts in; no audio is involved, only ids and names. Here the lists below are invented. */
const POOL: Record<string, { title: string; artist: string; secs: number }> = {
  a1: { title: "Midnight Countdown", artist: "Example Artist", secs: 192 }, a2: { title: "Rooftop Static", artist: "The Placeholders", secs: 168 },
  a3: { title: "Ten Nine Eight", artist: "Sample Sound", secs: 211 }, a4: { title: "Confetti Hours", artist: "Demo Duo", secs: 185 },
  a5: { title: "Last Song of the Year", artist: "Example Artist", secs: 242 }, b1: { title: "Neon Stairwell", artist: "Mock Beats", secs: 176 },
  b2: { title: "Glitter Static", artist: "Fake Fam", secs: 203 }, b3: { title: "Taxi Home 2AM", artist: "Sample Sound", secs: 197 },
  b4: { title: "Sparkler Season", artist: "Demo Duo", secs: 189 },
};
type Tops = { tracks: string[]; artists: string[] };
const BLEND_FRIENDS: { name: string; handle: string; top: Tops }[] = [
  { name: "Ama", handle: "example_ama", top: { tracks: ["b1", "a3", "a4", "b3", "a2"], artists: ["Sample Sound", "Mock Beats", "Demo Duo", "Pixel Pines", "Example Artist"] } },
  { name: "Jo", handle: "example_jo", top: { tracks: ["a3", "b2", "a1", "b4", "a5"], artists: ["Fake Fam", "Sample Sound", "Lo-Fi Lamps", "Pixel Pines", "The Placeholders"] } },
  { name: "Kofi", handle: "example_kofi", top: { tracks: ["a1", "a3", "b1", "a2", "b4"], artists: ["Example Artist", "The Placeholders", "Mock Beats", "Neon Nobody", "Sample Sound"] } },
  { name: "Zoe", handle: "example_zoe", top: { tracks: ["b3", "a5", "a3", "b2", "a4"], artists: ["Sample Sound", "The Placeholders", "Pixel Pines", "Neon Nobody", "Fake Fam"] } },
];
const YOU_TOP: Tops = { tracks: ["a3", "b1", "a4", "a1", "b3"], artists: ["Sample Sound", "Mock Beats", "Demo Duo", "Example Artist", "Fake Fam"] };
const BLENDED: Track[] = (() => {
  const score = new Map<string, { n: number; best: number }>();
  for (const f of BLEND_FRIENDS) f.top.tracks.forEach((id, rank) => { const e = score.get(id) ?? { n: 0, best: 9 }; e.n++; e.best = Math.min(e.best, rank); score.set(id, e); });
  return [...score.entries()].sort((x, y) => y[1].n - x[1].n || x[1].best - y[1].best).slice(0, 7)
    .map(([id, e]) => ({ id: "bl-" + id, ...POOL[id], example: true, note: "in " + e.n + (e.n === 1 ? " friend's" : " friends'") + " top songs" }));
})();
/** Taste match: the friend who shares the most top-5 artists with you, and the first shared artist (by your own ranking). */
const MATCH = (() => {
  const best = BLEND_FRIENDS.map((f) => ({ f, shared: YOU_TOP.artists.filter((a) => f.top.artists.includes(a)) })).sort((x, y) => y.shared.length - x.shared.length)[0];
  return { handle: best.f.handle, name: best.f.name, artist: best.shared[0], count: best.shared.length };
})();
const mmss = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

const st = { stroke: "currentColor", strokeWidth: 1.55, strokeLinecap: "round", strokeLinejoin: "round" } as const;
/** Music note, same 24 grid / 1.55 stroke / round caps as the other row icons (and the dock's Vibe note). */
export const MusicRowIcon = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9.5 17.4V6.2l9-1.8v11.2" {...st} /><circle cx="7.3" cy="17.6" r="2.2" {...st} /><circle cx="16.3" cy="15.8" r="2.2" {...st} /></svg>;
const PlayI = ({ size = 18 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5.5v13l11-6.5-11-6.5Z" /></svg>;
const PauseI = ({ size = 18 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6.5" y="5" width="4" height="14" rx="1.2" /><rect x="13.5" y="5" width="4" height="14" rx="1.2" /></svg>;
const PrevI = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6.5 5.5v13M18 6v12l-8.5-6L18 6Z" {...st} /></svg>;
const NextI = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M17.5 5.5v13M6 6v12l8.5-6L6 6Z" {...st} /></svg>;
const CloseI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6 6 18" {...st} /></svg>;
const BackI = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M14.5 5.5 8 12l6.5 6.5" {...st} /></svg>;
const PlusI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" {...st} /></svg>;
const CheckI = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5.5 12.5 10 17l8.5-9.5" {...st} strokeWidth={2} /></svg>;
const LinkI = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" {...st} /></svg>;

export function WineMusicSheet({ post, onClose }: { post: WinePost; onClose: () => void }) {
  const [view, setView] = useState<"playlist" | "together">("playlist");
  const [blended, setBlended] = useState(false);
  const [added, setAdded] = useState<Track[]>([]); // songs the viewer added, kept in both modes
  const tracks = [...(blended ? BLENDED : EX_TRACKS), ...added];
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [idx, setIdx] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [invited, setInvited] = useState(false);
  const draftRef = useRef<HTMLInputElement>(null);
  const cover = post.clips[0].poster;
  const title = post.title.split(" · ")[0] + " playlist";
  const cur = tracks[idx] ?? tracks[0];

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => { if (adding) draftRef.current?.focus({ preventScroll: true }); }, [adding]);
  // Silent fake progress: one tick a second while "playing", moves on to the next track at the end. No audio element exists.
  useEffect(() => {
    if (view !== "together" || !playing) return;
    const t = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => window.clearInterval(t);
  }, [view, playing]);
  useEffect(() => { if (cur && elapsed >= cur.secs) { setIdx((i) => (i + 1) % tracks.length); setElapsed(0); } }, [elapsed, cur, tracks.length]);

  const addSong = () => {
    const name = draft.trim(); if (!name) return;
    setAdded((t) => [...t, { id: "u" + t.length + name, title: name, artist: "You", secs: 180, example: true }]);
    setDraft(""); setAdding(false);
  };
  const listen = (i: number) => { setIdx(i); setElapsed(0); setPlaying(true); setView("together"); };
  const step = (d: number) => { setIdx((i) => (i + d + tracks.length) % tracks.length); setElapsed(0); };
  const invite = () => { setInvited(true); window.setTimeout(() => setInvited(false), 2200); };

  return (
    <>
      <button type="button" className="wf-sheet-scrim" aria-label="Close" onClick={onClose} />
      <div className="wf-sheet" role="dialog" aria-label={view === "playlist" ? title : "Listen together"}>
        <div className="wf-sheet__bar">
          {view === "together"
            ? <button type="button" className="wf-sheet__icon" aria-label="Back to playlist" onClick={() => setView("playlist")}><BackI /></button>
            : <span className="wf-sheet__grab" aria-hidden />}
          <b className="wf-sheet__bar-t">{view === "together" ? "Listen together" : "Playlist"}</b>
          <button type="button" className="wf-sheet__icon" aria-label="Close" onClick={onClose}><CloseI /></button>
        </div>

        {view === "playlist" ? (
          <div className="wf-sheet__body">
            <div className="wf-pl-head">
              <img className="wf-pl-cover" src={cover} alt="" />
              <div className="wf-pl-meta">
                <h3 className="wf-pl-title">{title}</h3>
                <p className="wf-pl-cur">Curated by {post.who} <span className="wf-example">Example</span></p>
                <p className="wf-pl-count">{blended ? "Blended · " : ""}{tracks.length} songs · {mmss(tracks.reduce((a, t) => a + t.secs, 0))}</p>
              </div>
            </div>
            <button type="button" className="wf-primary" onClick={() => listen(0)}><PlayI /> Listen together</button>
            <div className={"wf-blend" + (blended ? " is-on" : "")}>
              <span className="wf-stack" aria-hidden>{BLEND_FRIENDS.map((f) => <span className="wf-av" key={f.handle}>{f.name[0]}</span>)}</span>
              <span className="wf-blend__t"><b>Blend from Wrapped</b><small>Blended from {BLEND_FRIENDS.length} friends' top songs · <span className="wf-example">Example</span></small></span>
              <button type="button" className="wf-chip" aria-pressed={blended} onClick={() => { setBlended(!blended); setIdx(0); setElapsed(0); }}>{blended ? <><CheckI /> Blended</> : "Blend"}</button>
            </div>
            <ol className="wf-tracks">
              {tracks.map((t, i) => (
                <li key={t.id}>
                  <button type="button" className="wf-track" onClick={() => listen(i)} aria-label={"Play " + t.title + " together"}>
                    <span className="wf-track__n">{i + 1}</span>
                    <span className="wf-track__t"><b>{t.title}</b><small>{t.artist} · {t.note ? t.note + " · " : ""}<span className="wf-example">Example</span></small></span>
                    <span className="wf-track__d">{mmss(t.secs)}</span>
                  </button>
                </li>
              ))}
              <li>
                {adding ? (
                  <form className="wf-add" onSubmit={(e) => { e.preventDefault(); addSong(); }}>
                    <input ref={draftRef} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Song title" aria-label="Song title" autoComplete="off" spellCheck={false} />
                    <button type="submit" className="wf-add__go" disabled={!draft.trim()}>Add</button>
                    <button type="button" className="wf-add__x" aria-label="Cancel" onClick={() => { setAdding(false); setDraft(""); }}><CloseI /></button>
                  </form>
                ) : (
                  <button type="button" className="wf-track wf-track--add" onClick={() => setAdding(true)}>
                    <span className="wf-track__plus"><PlusI /></span>
                    <span className="wf-track__t"><b>Add a song</b><small>Anyone in the playlist can add</small></span>
                  </button>
                )}
              </li>
            </ol>
            <p className="wf-fine">Mockup. Songs are examples and nothing plays here. Listeners will play from their own Apple Music or Spotify.</p>
          </div>
        ) : (
          <div className="wf-sheet__body">
            <div className="wf-sync"><span className="wf-sync__pill"><i className="wf-sync__dot" aria-hidden /> Synced</span><span className="wf-sync__sub">{post.who}'s playlist · {EX_FRIENDS.length} listening</span></div>
            <p className="wf-match"><span className="wf-stack wf-stack--2" aria-hidden><span className="wf-av">Y</span><span className="wf-av">{MATCH.name[0]}</span></span><span>You and <b>@{MATCH.handle}</b> both have <b>{MATCH.artist}</b> in your top 5 <span className="wf-example">Example</span><small>{MATCH.count} top artists in common · from Spotify top items</small></span></p>
            <img className="wf-np-cover" src={cover} alt="" />
            <div className="wf-np-meta"><h3 className="wf-np-title">{cur.title}</h3><p className="wf-np-artist">{cur.artist} · <span className="wf-example">Example</span></p></div>
            <div className="wf-prog" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={cur.secs} aria-valuenow={elapsed}>
              <div className="wf-prog__track"><div className="wf-prog__fill" style={{ width: Math.min(100, (elapsed / cur.secs) * 100) + "%" }} /></div>
              <div className="wf-prog__t"><span>{mmss(elapsed)}</span><span>-{mmss(Math.max(0, cur.secs - elapsed))}</span></div>
            </div>
            <div className="wf-ctl">
              <button type="button" className="wf-ctl__b" aria-label="Previous" onClick={() => step(-1)}><PrevI /></button>
              <button type="button" className="wf-ctl__play" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>{playing ? <PauseI size={22} /> : <PlayI size={22} />}</button>
              <button type="button" className="wf-ctl__b" aria-label="Next" onClick={() => step(1)}><NextI /></button>
            </div>
            <h4 className="wf-sec-h">Listening now <span className="wf-example">Example</span></h4>
            <ul className="wf-who">
              {EX_FRIENDS.map((f) => (
                <li key={f.name} className="wf-who__row">
                  <span className="wf-av" aria-hidden>{f.name[0]}</span>
                  <span className="wf-who__n"><b>{f.name}</b><small>on {f.service}</small></span>
                  <span className="wf-who__ok"><CheckI /> in sync</span>
                </li>
              ))}
            </ul>
            <button type="button" className="wf-secondary" onClick={invite}><LinkI /> {invited ? "Invite sent (example)" : "Invite friends"}</button>
            <p className="wf-fine">Everyone plays from their own Apple Music or Spotify; five only keeps you on the same song and second. Mockup: no audio plays here.</p>
          </div>
        )}
      </div>
    </>
  );
}
