import { bestImageUrl, imagesFromHtml, videoFromText } from "@/lib/images";
import { isPublicHttpUrl } from "@/lib/net";
import { getDb } from "@/lib/db";
import { freshLookup, saveLookup } from "./page-cache";
import { sleep } from "./http";

const USER_AGENT = "Fiveshare/1.0 (event photo lookup; one request per page; +https://github.com/nanaabat/fiveshare)";
const MAX_HTML = 1_500_000;

async function fetchPage(url: string): Promise<{ status: number; html: string | null; finalUrl: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5" },
    });
    if (!response.ok) return { status: response.status, html: null, finalUrl: response.url || url };
    const type = response.headers.get("content-type") || "";
    if (!/html|xml/i.test(type)) return { status: response.status, html: null, finalUrl: response.url || url };
    const html = (await response.text()).slice(0, MAX_HTML);
    return { status: response.status, html, finalUrl: response.url || url };
  } catch {
    return { status: 0, html: null, finalUrl: url };
  } finally {
    clearTimeout(timer);
  }
}

export type EnrichStats = { fetched: number; found: number; skipped: number };

/**
 * For events whose feed had no usable photo, read the event page once for og:image / twitter:image / the largest srcset.
 * Failures are cached. A host that refuses the client is left alone for the rest of the run.
 */
export async function enrichMissingImages(limit = 160): Promise<EnrichStats> {
  const rows = getDb()
    .prepare(
      `SELECT url, COUNT(*) AS n
       FROM events
       WHERE (image_url IS NULL OR image_url = '')
         AND url LIKE 'http%'
       GROUP BY url
       ORDER BY n ASC, url ASC`,
    )
    .all() as { url: string; n: number }[];

  const stats: EnrichStats = { fetched: 0, found: 0, skipped: 0 };
  const blockedHosts = new Set<string>();
  const hostCounts = new Map<string, number>();
  const update = getDb().prepare(
    `UPDATE events
     SET image_url = COALESCE(NULLIF(image_url, ''), @imageUrl),
         video_url = COALESCE(NULLIF(video_url, ''), @videoUrl)
     WHERE url = @url AND (image_url IS NULL OR image_url = '')`,
  );

  for (const row of rows) {
    if (stats.fetched >= limit) break;
    if (row.n > 2) {
      stats.skipped += 1;
      continue;
    }
    if (/\.ics(\?|$)/i.test(row.url)) {
      stats.skipped += 1;
      continue;
    }
    let host = "";
    try {
      host = new URL(row.url).host;
    } catch {
      stats.skipped += 1;
      continue;
    }
    if (blockedHosts.has(host)) {
      stats.skipped += 1;
      continue;
    }
    if ((hostCounts.get(host) ?? 0) >= 80) {
      stats.skipped += 1;
      continue;
    }
    const cached = freshLookup(row.url);
    if (cached) {
      const image = bestImageUrl(cached.imageUrl);
      if (image || cached.videoUrl) {
        update.run({ url: row.url, imageUrl: image, videoUrl: cached.videoUrl });
        if (image) stats.found += 1;
      }
      continue;
    }
    if (!(await isPublicHttpUrl(row.url))) {
      saveLookup(row.url, null, null, "error");
      stats.skipped += 1;
      continue;
    }
    hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
    if (stats.fetched > 0) await sleep(320);
    stats.fetched += 1;
    const page = await fetchPage(row.url);
    if (page.status === 401 || page.status === 403 || page.status === 429 || page.status === 0) {
      if (page.status === 401 || page.status === 403 || page.status === 429) blockedHosts.add(host);
      saveLookup(row.url, null, null, "error");
      continue;
    }
    if (!page.html || !(await isPublicHttpUrl(page.finalUrl))) {
      saveLookup(row.url, null, null, "empty");
      continue;
    }
    const image = imagesFromHtml(page.html, page.finalUrl);
    const video = videoFromText(page.html);
    if (!image && !video) {
      saveLookup(row.url, null, null, "empty");
      continue;
    }
    saveLookup(row.url, image, video, image ? "found" : "empty");
    update.run({ url: row.url, imageUrl: image, videoUrl: video });
    if (image) stats.found += 1;
  }

  // A photo discovered on many different event pages is the site chrome, not the event.
  const repeated = getDb()
    .prepare(
      `SELECT image_url AS imageUrl, COUNT(DISTINCT page_url) AS n
       FROM image_lookups
       WHERE status = 'found' AND image_url IS NOT NULL AND image_url != ''
       GROUP BY image_url
       HAVING n >= 4`,
    )
    .all() as { imageUrl: string; n: number }[];
  const clearShared = getDb().prepare("UPDATE events SET image_url = NULL WHERE image_url = ?");
  for (const row of repeated) clearShared.run(row.imageUrl);

  return stats;
}
