/* Wine song previews: a real 30-second clip of each song, looked up live with the iTunes Search API (no auth, no key):
   https://itunes.apple.com/search?term={title artist}&media=music&entity=song&limit=...  ->  results[].previewUrl (an Apple-hosted .m4a).
   The result is cached per song (memory + sessionStorage) so a song is looked up once. fetch() first (the API answers with Access-Control-Allow-Origin: *);
   if the browser blocks it, the same URL is retried as JSONP (&callback=). Nothing is played until the person taps play: this file only finds the URL.
   Credit line to show wherever a preview plays: PREVIEW_CREDIT. */
export const PREVIEW_CREDIT = "Preview from Apple Music";
export type Preview = { url: string; secs: number };
type Hit = { trackId?: number; trackName?: string; artistName?: string; previewUrl?: string };
type SongLike = { id: string; title: string; artist: string; q?: string; itunes?: number };

const mem = new Map<string, Promise<Preview | null>>();
const SS = "five.wine.preview.";
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "");
const API = "https://itunes.apple.com/search?media=music&entity=song&limit=5&term=";

function jsonp(url: string): Promise<{ results?: Hit[] }> {
  return new Promise((resolve, reject) => {
    const cb = "wineItunes" + Math.random().toString(36).slice(2);
    const w = window as unknown as Record<string, unknown>;
    const el = document.createElement("script");
    const done = () => { delete w[cb]; el.remove(); window.clearTimeout(t); };
    const t = window.setTimeout(() => { done(); reject(new Error("jsonp timeout")); }, 7000);
    w[cb] = (d: { results?: Hit[] }) => { done(); resolve(d); };
    el.onerror = () => { done(); reject(new Error("jsonp error")); };
    el.src = url + "&callback=" + cb;
    document.head.appendChild(el);
  });
}
const LOOKUP = "https://itunes.apple.com/lookup?id=";
/** Both endpoints send Access-Control-Allow-Origin: *. NOTE: on iPhones /search answers 301 -> musics:// (opens the Music app), which breaks fetch and JSONP, so songs
    carry their iTunes track id and use /lookup (no redirect). /search stays as the fallback for songs without an id. */
async function search(term: string): Promise<Hit[]> { return get(API + encodeURIComponent(term)); }
async function get(url: string): Promise<Hit[]> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("itunes " + res.status);
    return ((await res.json()) as { results?: Hit[] }).results ?? [];
  } catch (e) {
    if (e instanceof TypeError) return (await jsonp(url)).results ?? []; // blocked by CORS / network: JSONP
    throw e;
  }
}
/** The best hit whose song name and artist both match what we asked for (so a cover or a karaoke version is not picked). */
function pick(hits: Hit[], s: SongLike): Hit | null {
  const t = norm(s.title); const a = norm(s.artist.split(",")[0]);
  return hits.find((h) => h.previewUrl && h.trackName && norm(h.trackName).startsWith(t.slice(0, 8)) && norm(h.artistName ?? "").includes(a.slice(0, 5))) ?? null;
}
export function lookupPreview(s: SongLike): Promise<Preview | null> {
  const hit = mem.get(s.id); if (hit) return hit;
  try { const c = typeof window !== "undefined" ? window.sessionStorage.getItem(SS + s.id) : null; if (c) { const p = Promise.resolve(JSON.parse(c) as Preview); mem.set(s.id, p); return p; } } catch { /* storage blocked */ }
  const find = s.itunes ? get(LOOKUP + s.itunes).then((hits) => hits.find((h) => h.trackId === s.itunes && h.previewUrl) ?? null) : search(s.q ?? s.title + " " + s.artist.split(",")[0]).then((hits) => pick(hits, s));
  const p = find.then((h) => {
    if (!h?.previewUrl) return null;
    const out: Preview = { url: h.previewUrl, secs: 30 };
    try { window.sessionStorage.setItem(SS + s.id, JSON.stringify(out)); } catch { /* storage blocked */ }
    return out;
  }).catch(() => { mem.delete(s.id); return null; }); // a failed lookup is retried next time (the API rate-limits)
  mem.set(s.id, p);
  return p;
}
