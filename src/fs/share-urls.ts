/**
 * The links Share / Copy link hand out. These clean paths are the ones that get rich previews:
 * pages-edge/_worker.js gives crawlers per-item tags and a card, and sends people into the app (/?line=, /?u=).
 *   Line     https://five.omanano.com/l/<lineId>?from=<handle>
 *   Profile  https://five.omanano.com/@<handle>[?from=<handle>]
 *   Event    https://five.omanano.com/tap/<eventId>?from=<handle>   (tapUrl in App.tsx)
 */
const trim = (site: string) => site.replace(/\/+$/, "");
export function shareLineUrl(site: string, lineId: string, from?: string | null): string {
  const f = (from || "").replace(/^@+/, "");
  return trim(site) + "/l/" + encodeURIComponent(lineId) + (f ? "?from=" + encodeURIComponent(f) : "");
}
export function shareProfileUrl(site: string, handle: string | null | undefined, from?: string | null): string {
  const h = (handle || "").replace(/^@+/, "").toLowerCase();
  const f = (from || "").replace(/^@+/, "").toLowerCase();
  return trim(site) + (h ? "/@" + encodeURIComponent(h) + (f && f !== h ? "?from=" + encodeURIComponent(f) : "") : "/");
}
/** A spot from the Wine tab. No page of its own: the link carries the name and place, and the app opens it as an invite. */
export function sharePlaceUrl(site: string, p: { name: string; lat: number; lon: number; type?: string | null; address?: string | null }, from?: string | null): string {
  const q = new URLSearchParams({ place: p.name.slice(0, 80), ll: p.lat.toFixed(5) + "," + p.lon.toFixed(5) });
  if (p.type) q.set("t", p.type.slice(0, 40));
  if (p.address) q.set("a", p.address.slice(0, 120));
  const f = (from || "").replace(/^@+/, "").toLowerCase();
  if (f) q.set("from", f);
  return trim(site) + "/?" + q.toString();
}
