/**
 * The links Share / Copy link hand out. These clean paths are the ones that get rich previews:
 * pages-edge/_worker.js gives crawlers per-item tags and a card, and sends people into the app (/?line=, /?u=).
 *   Line     https://fiveshare.pages.dev/l/<lineId>?from=<handle>
 *   Profile  https://fiveshare.pages.dev/@<handle>
 *   Event    https://fiveshare.pages.dev/tap/<eventId>?from=<handle>   (tapUrl in App.tsx)
 */
const trim = (site: string) => site.replace(/\/+$/, "");
export function shareLineUrl(site: string, lineId: string, from?: string | null): string {
  const f = (from || "").replace(/^@+/, "");
  return trim(site) + "/l/" + encodeURIComponent(lineId) + (f ? "?from=" + encodeURIComponent(f) : "");
}
export function shareProfileUrl(site: string, handle: string | null | undefined): string {
  const h = (handle || "").replace(/^@+/, "").toLowerCase();
  return trim(site) + (h ? "/@" + encodeURIComponent(h) : "/");
}
