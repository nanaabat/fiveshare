"use client";
/* v12 user-made playlists and lists (Cart hub → "Create a playlist or list"). Builds on the v8 Cart list builder (wine-cart.tsx: CartItem, makeListPost, LISTS_KEY).
   Types: Songs (iTunes Search API, 30 s Apple previews), Shows (from the Wine catalog), Books (Open Library search + covers), Places (restaurants and events in the catalog),
   Trips (trip posts in the catalog). Add items from search or from the cart, reorder (up / down), remove, set a title; the cover is the first item (auto).
   Posting makes a local WinePost with the person's own name and avatar as the header (saved under five.wine.me) and stores it in localStorage (LISTS_KEY).
   Songs post as a playlist (plays previews like the maker playlists); the other types post as a list card (cover + rail of items). Server: see v12/patches/wine-lists-worker.patch.js. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { WinePost } from "./wine-feed";
import type { CartItem, CartTheme } from "./wine-cart";
import type { MusicTrack, SharedPlaylist } from "./wine-music-services";
import { API_BASE } from "./wine-data";
import { CATALOG } from "./wine-music-catalog";
import awardsJson from "./wine-playlists.json";

export type UserListType = "songs" | "shows" | "books" | "places" | "trips";
export const USER_LIST_TYPES: { id: UserListType; label: string; ph: string; search: string }[] = [
  { id: "songs", label: "Songs", ph: "Friday night playlist", search: "Search songs or artists" },
  { id: "shows", label: "Shows", ph: "My winter watchlist", search: "Search shows and films in Wine" },
  { id: "books", label: "Books", ph: "Books for the beach", search: "Search books or authors" },
  { id: "places", label: "Places", ph: "Date night spots", search: "Search restaurants and events in Wine" },
  { id: "trips", label: "Trips", ph: "Trips for 2027", search: "Search trips in Wine" },
];
export const ME_KEY = "five.wine.me";
export type WineMe = { name: string; avatar: string };
export function loadMe(): WineMe { try { const v = JSON.parse(localStorage.getItem(ME_KEY) || "null"); if (v && typeof v.name === "string") return v; } catch { /* private mode */ } return { name: "", avatar: "" }; }
export type ListItem = CartItem & { itunes?: number; artist?: string; preview?: string; explicit?: boolean; author?: string; url?: string };

type ItunesHit = { trackId: number; trackName: string; artistName: string; artworkUrl100?: string; previewUrl?: string; trackExplicitness?: string; trackViewUrl?: string; collectionName?: string };
/** Songs known to Wine (maker playlists + the music catalog), each with its iTunes track id: the fallback index when live search is unavailable. */
type KnownSong = { title: string; artist: string; itunesId?: number; itunes?: number; cover?: string; art?: string; url?: string };
let KNOWN: ListItem[] | null = null;
const known = (): ListItem[] => KNOWN ??= (() => {
  const seen = new Set<number>(); const out: ListItem[] = [];
  const push = (t: KnownSong) => { const id = t.itunesId ?? t.itunes; if (!id || seen.has(id)) return; seen.add(id); out.push({ id: "song:" + id, type: "song", title: t.title, sub: t.artist, artist: t.artist, poster: (t.cover || t.art || ""), itunes: id, url: t.url }); };
  for (const pl of awardsJson as unknown as { tracks: KnownSong[] }[]) pl.tracks.forEach(push);
  Object.values(CATALOG).forEach((c) => push(c));
  return out;
})();
const searchKnown = (q: string) => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return known().filter((k) => { const h = (k.title + " " + k.sub).toLowerCase(); return w.every((x) => h.includes(x)); }).slice(0, 12); };
/** iPhones: itunes.apple.com/search answers 301 -> musics:// (the Music app), so fetch fails there (see wine-music-catalog.ts). Order: live iTunes search,
    then Five's proxy (GET /api/wine/songs?q=, in v12/patches, not live yet), then songs Wine already knows (with iTunes ids; previews via /lookup, which does not redirect). */
async function searchSongs(q: string): Promise<ListItem[]> {
  try { const live = await searchItunes(q); if (live.length) return live; } catch { /* iPhone redirect / offline */ }
  if (API_BASE) { try { const r = await fetch(API_BASE + "/api/wine/songs?q=" + encodeURIComponent(q)); if (r.ok) { const d = (await r.json()) as { results?: ItunesHit[] }; const l = mapHits(d.results); if (l.length) return l; } } catch { /* not deployed */ } }
  return searchKnown(q);
}
async function searchItunes(q: string): Promise<ListItem[]> {
  const res = await fetch("https://itunes.apple.com/search?media=music&entity=song&limit=12&term=" + encodeURIComponent(q));
  const d = (await res.json()) as { results?: ItunesHit[] };
  return mapHits(d.results);
}
function mapHits(r?: ItunesHit[]): ListItem[] {
  return (r || []).filter((h) => h.previewUrl).map((h) => ({ id: "song:" + h.trackId, type: "song", title: h.trackName, sub: h.artistName + (h.collectionName ? " · " + h.collectionName : ""), poster: (h.artworkUrl100 || "").replace("100x100bb", "600x600bb"), itunes: h.trackId, artist: h.artistName, preview: h.previewUrl, explicit: h.trackExplicitness === "explicit", url: h.trackViewUrl }));
}
type OlDoc = { key: string; title: string; author_name?: string[]; cover_i?: number; first_publish_year?: number };
async function searchBooks(q: string): Promise<ListItem[]> {
  const res = await fetch("https://openlibrary.org/search.json?limit=12&fields=key,title,author_name,cover_i,first_publish_year&q=" + encodeURIComponent(q));
  const d = (await res.json()) as { docs?: OlDoc[] };
  return (d.docs || []).map((b) => ({ id: "book:" + b.key, type: "book" as CartItem["type"], title: b.title, sub: (b.author_name?.[0] || "Unknown author") + (b.first_publish_year ? " · " + b.first_publish_year : ""), author: b.author_name?.[0], poster: b.cover_i ? "https://covers.openlibrary.org/b/id/" + b.cover_i + "-L.jpg" : "", url: "https://openlibrary.org" + b.key }));
}
const catalogFor = (posts: WinePost[], t: UserListType) => posts.filter((p) => t === "shows" ? (p.category === "watch") : t === "places" ? (p.group === "restaurant" || p.group === "event") : t === "trips" ? p.group === "trip" : false);
const itemOf = (p: WinePost): ListItem => ({ id: p.id, type: p.group === "trip" ? "trip" : p.group === "restaurant" ? "restaurant" : p.group === "event" ? "event" : "watch", title: p.title.split(" · ")[0], sub: p.title.split(" · ").slice(1).join(" · ") || (p.city ?? ""), poster: p.clips[0]?.poster || "", postId: p.id });
const fromCart = (cart: CartItem[], t: UserListType) => cart.filter((c) => t === "songs" ? c.type === "song" : t === "shows" ? (c.type === "watch" || c.type === "theater") : t === "places" ? (c.type === "restaurant" || c.type === "event") : t === "trips" ? c.type === "trip" : false);

export function makeUserListPost(o: { type: UserListType; title: string; items: ListItem[]; me: WineMe; audience: "everyone" | "followers"; today: string }): WinePost {
  const id = "ulist-" + Date.now().toString(36);
  const who = (o.me.name.trim() || "You").toLocaleLowerCase(); // t83u: profile names are lowercase on five
  const cover = o.items.find((i) => i.poster)?.poster || "";
  const base = { id, date: o.today, city: null, who, verified: false, local: true, avatar: o.me.avatar || undefined, cta: "tapin" as const, loves: 0, sends: 0,
    clips: [{ id: id + "-c", poster: cover, video: "", label: "", platform: "instagram" as const, creatorHandle: who, profileUrl: "", postUrl: "", source: "example" as const, example: true }],
    list: { type: o.type, items: o.items, audience: o.audience, cover }, sources: [] };
  if (o.type === "songs") {
    const tracks: MusicTrack[] = o.items.map((s, n) => ({ id: id + "-" + n, title: s.title, artist: s.artist || s.sub, secs: 30, example: false, itunes: s.itunes, art: s.poster, explicit: s.explicit, am: s.url }));
    const pl: SharedPlaylist = { id, service: "apple_music", title: o.title, cover, tracks, host: { name: who, handle: who, service: "apple_music" }, thumbs: [], playlistUrl: "", pasted: false, kind: "playlist" };
    return { ...base, kind: "music", category: "vibe", group: "music", title: o.title + " · " + tracks.length + " songs", playlist: pl } as unknown as WinePost;
  }
  return { ...base, kind: "list", category: o.type === "shows" ? "watch" : o.type === "trips" ? "roam" : o.type === "places" ? "savor" : "unwind", group: "list", title: o.title + " · " + o.items.length + (o.type === "books" ? " books" : " picks") } as unknown as WinePost;
}

const Up = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="m6 14 6-6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Down = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="m6 10 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function WineListBuilder({ theme = "light", cart, posts, today, onClose, onPost }: { theme?: CartTheme; cart: CartItem[]; posts: WinePost[]; today: string; onClose: () => void; onPost: (p: WinePost) => void }) {
  const [type, setType] = useState<UserListType>("songs");
  const [title, setTitle] = useState(""); const [q, setQ] = useState("");
  const [items, setItems] = useState<ListItem[]>([]);
  const [results, setResults] = useState<ListItem[]>([]); const [busy, setBusy] = useState(false);
  const [aud, setAud] = useState<"everyone" | "followers">("everyone");
  const [me, setMe] = useState<WineMe>({ name: "", avatar: "" });
  const audio = useRef<HTMLAudioElement | null>(null); const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => { setMe(loadMe()); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => { window.removeEventListener("keydown", k); audio.current?.pause(); }; }, [onClose]);
  useEffect(() => { setItems([]); setResults([]); setQ(""); }, [type]);
  const spec = USER_LIST_TYPES.find((x) => x.id === type)!;
  const local = useMemo(() => catalogFor(posts, type), [posts, type]);
  useEffect(() => {
    const s = q.trim();
    if (type === "songs" || type === "books") {
      if (s.length < 2) { setResults([]); return; }
      const t = window.setTimeout(() => { setBusy(true); (type === "songs" ? searchSongs(s) : searchBooks(s)).then(setResults).catch(() => setResults([])).finally(() => setBusy(false)); }, 350);
      return () => window.clearTimeout(t);
    }
    const lq = s.toLowerCase();
    setResults(local.filter((p) => !lq || (p.title + " " + p.who + " " + (p.city ?? "")).toLowerCase().includes(lq)).slice(0, 12).map(itemOf));
  }, [q, type, local]);
  const suggestions = fromCart(cart, type).filter((c) => !items.some((i) => i.id === c.id));
  const has = (id: string) => items.some((i) => i.id === id);
  const add = (it: ListItem) => setItems((cur) => cur.some((i) => i.id === it.id) ? cur.filter((i) => i.id !== it.id) : [...cur, it]);
  const move = (n: number, d: number) => setItems((cur) => { const a = [...cur]; const m = n + d; if (m < 0 || m >= a.length) return cur; [a[n], a[m]] = [a[m], a[n]]; return a; });
  const preview = async (it: ListItem) => { if (!it.preview && it.itunes) { try { const r = await fetch("https://itunes.apple.com/lookup?id=" + it.itunes); const d = (await r.json()) as { results?: ItunesHit[] }; const u = d.results?.[0]?.previewUrl; if (u) { it.preview = u; setItems((c) => c.map((x) => x.id === it.id ? { ...x, preview: u } : x)); } } catch { /* offline */ } } if (!it.preview) return; if (playing === it.id) { audio.current?.pause(); setPlaying(null); return; } audio.current?.pause(); const a = new Audio(it.preview); audio.current = a; a.onended = () => setPlaying(null); void a.play().then(() => setPlaying(it.id)).catch(() => setPlaying(null)); };
  const name = title.trim() || spec.ph;
  const post = () => {
    try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch { /* private mode */ }
    audio.current?.pause();
    onPost(makeUserListPost({ type, title: name, items, me, audience: aud, today }));
  };
  const pickAvatar = (f: File | undefined) => {
    if (!f) return; const r = new FileReader();
    r.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = c.height = 160; const s = Math.min(img.width, img.height); c.getContext("2d")!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160); setMe((m) => ({ ...m, avatar: c.toDataURL("image/jpeg", 0.85) })); }; img.src = String(r.result); };
    r.readAsDataURL(f);
  };
  const Row = ({ it }: { it: ListItem }) => (
    <li className="wlb__row">
      <span className={"wlb__th" + (type === "books" ? " is-book" : "")}>{it.poster ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={it.poster} alt="" draggable={false} /> : <i>{it.title.slice(0, 1)}</i>}</span>
      <span className="wlb__t"><b>{it.title}</b><small>{it.sub}</small></span>
      {(it.preview || it.itunes) && <button type="button" className="wlb__pv" aria-label={(playing === it.id ? "Stop preview of " : "Play preview of ") + it.title} onClick={() => preview(it)}>{playing === it.id ? "■" : "▶"}</button>}
      <button type="button" className={"wlb__add" + (has(it.id) ? " is-on" : "")} aria-pressed={has(it.id)} onClick={() => add(it)}>{has(it.id) ? "Added" : "Add"}</button>
    </li>
  );
  return (
    <div className="wjs wjs--top">
      <button type="button" className="wjs__dim" aria-label="Close" onClick={onClose} />
      <div className={"wjs__sheet wf-glass wcl wlb" + (theme === "light" ? " wf-glass--light wcl--light" : "")} data-cart-theme={theme} role="dialog" aria-label="Create a playlist or list">
        <div className="wcl__head"><b>New playlist or list</b><button type="button" className="wcl__x" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="wcl__chips" role="group" aria-label="Type">{USER_LIST_TYPES.map((t) => <button key={t.id} type="button" aria-pressed={type === t.id} className={type === t.id ? "is-on" : ""} onClick={() => setType(t.id)}>{t.label}</button>)}</div>
        <input className="wcl__title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={spec.ph} maxLength={48} aria-label="Title" />
        <input className="wlb__q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={spec.search} aria-label={spec.search} />
        <div className="wlb__scroll">
          {suggestions.length > 0 && !q && <><p className="wcl__lab">From your cart</p><ul className="wlb__list">{suggestions.slice(0, 6).map((it) => <Row key={it.id} it={it} />)}</ul></>}
          {busy && <p className="wcl__lab">Searching…</p>}
          {results.length > 0 && <><p className="wcl__lab">{q ? "Results" : "In Wine"}</p><ul className="wlb__list">{results.map((it) => <Row key={it.id} it={it} />)}</ul></>}
          {type === "songs" && results.length === 0 && !busy && <p className="wcl__lab wlb__hint">Songs come from Apple Music search, each with its 30 s preview.</p>}
        </div>
        {items.length > 0 && (
          <div className="wlb__picked">
            <div className="wlb__cover">{/* eslint-disable-next-line @next/next/no-img-element */}{items[0].poster ? <img src={items[0].poster} alt="" /> : <i>{name.slice(0, 1)}</i>}<small>Cover · first item</small></div>
            <ol className="wlb__order" aria-label="Your list, in order">{items.map((it, n) => (
              <li key={it.id}><span className="wlb__n">{n + 1}</span><span className="wlb__t"><b>{it.title}</b><small>{it.sub}</small></span>
                <button type="button" aria-label={"Move " + it.title + " up"} disabled={n === 0} onClick={() => move(n, -1)}><Up /></button>
                <button type="button" aria-label={"Move " + it.title + " down"} disabled={n === items.length - 1} onClick={() => move(n, 1)}><Down /></button>
                <button type="button" aria-label={"Remove " + it.title} onClick={() => add(it)}>×</button></li>))}</ol>
          </div>
        )}
        <div className="wlb__me">
          <label className="wlb__av" aria-label="Your photo">{me.avatar ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={me.avatar} alt="" /> : <i>{(me.name || "Y").slice(0, 1).toUpperCase()}</i>}<input type="file" accept="image/*" onChange={(e) => pickAvatar(e.target.files?.[0])} /></label>
          <input className="wlb__name" value={me.name} onChange={(e) => setMe((m) => ({ ...m, name: e.target.value }))} placeholder="Your name (shown on the post)" maxLength={32} aria-label="Your name" />
        </div>
        <div className="wcl__seg" role="group" aria-label="Post to"><button type="button" aria-pressed={aud === "everyone"} className={aud === "everyone" ? "is-on" : ""} onClick={() => setAud("everyone")}>Everyone</button><button type="button" aria-pressed={aud === "followers"} className={aud === "followers" ? "is-on" : ""} onClick={() => setAud("followers")}>Followers</button></div>
        <button type="button" className="wcl__post" disabled={items.length === 0} onClick={post}>Post {name}{items.length ? " · " + items.length : ""}</button>
        <p className="wcl__fine">Saved on this device for now. Posting to everyone goes live when Five connects /api/wine/lists.</p>
      </div>
    </div>
  );
}

/** Feed card for list posts (user lists and maker book lists): the current item large, a rail of all items, title and author or subline. Books show as covers. */
export function WineListCard({ items, kind, onItem }: { items: ListItem[]; kind: string; onItem?: (it: ListItem) => void }) {
  const [i, setI] = useState(0); const it = items[i] ?? items[0];
  const book = kind === "books";
  useEffect(() => { if (it) onItem?.(it); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!it) return null;
  return (
    <div className={"wf-face wlc" + (book ? " wlc--books" : "")}>
      <div className="wlc__stage">
        {it.poster ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="wlc__big" src={it.poster} alt="" draggable={false} /> : <span className="wlc__type"><b>{it.title}</b><small>{it.author || it.sub}</small></span>}
        <div className="wlc__cap"><b>{it.title}</b><small>{book ? (it.author || it.sub) : it.sub}</small></div>
        <span className="wlc__count">{i + 1} / {items.length}</span>
        {i > 0 && <button type="button" className="wlc__nav wlc__nav--l" aria-label="Previous" onClick={() => setI(i - 1)}>‹</button>}
        {i < items.length - 1 && <button type="button" className="wlc__nav wlc__nav--r" aria-label="Next" onClick={() => setI(i + 1)}>›</button>}
      </div>
      <ul className="wlc__rail">{items.map((x, n) => (
        <li key={x.id}><button type="button" className={n === i ? "is-on" : ""} aria-pressed={n === i} aria-label={x.title} onClick={() => setI(n)}>{x.poster ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={x.poster} alt="" loading="lazy" draggable={false} /> : <i>{x.title.slice(0, 2)}</i>}</button></li>
      ))}</ul>
    </div>
  );
}
