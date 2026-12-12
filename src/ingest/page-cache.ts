import { getDb } from "@/lib/db";

const FOUND_TTL = 14 * 24 * 60 * 60 * 1000;
const EMPTY_TTL = 7 * 24 * 60 * 60 * 1000;
const ERROR_TTL = 12 * 60 * 60 * 1000;

export type PageLookup = {
  imageUrl: string | null;
  videoUrl: string | null;
  status: string;
};

export function freshLookup(pageUrl: string): PageLookup | null {
  const row = getDb()
    .prepare("SELECT image_url, video_url, status, checked_at FROM image_lookups WHERE page_url = ?")
    .get(pageUrl) as { image_url: string | null; video_url: string | null; status: string; checked_at: number } | undefined;
  if (!row) return null;
  const ttl = row.status === "found" ? FOUND_TTL : row.status === "empty" ? EMPTY_TTL : ERROR_TTL;
  if (Date.now() - row.checked_at > ttl) return null;
  return { imageUrl: row.image_url, videoUrl: row.video_url, status: row.status };
}

export function saveLookup(pageUrl: string, imageUrl: string | null, videoUrl: string | null, status: "found" | "empty" | "error"): void {
  getDb()
    .prepare(
      `INSERT INTO image_lookups (page_url, image_url, video_url, status, checked_at)
       VALUES (@pageUrl, @imageUrl, @videoUrl, @status, @checkedAt)
       ON CONFLICT(page_url) DO UPDATE SET
         image_url = excluded.image_url,
         video_url = excluded.video_url,
         status = excluded.status,
         checked_at = excluded.checked_at`,
    )
    .run({ pageUrl, imageUrl, videoUrl, status, checkedAt: Date.now() });
}
