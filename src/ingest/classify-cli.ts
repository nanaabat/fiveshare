import { getDb } from "@/lib/db";
import { classifyImage } from "@/lib/photo-kind";

const LISTINGS: { schoolId: string; name: string; url: string }[] = [
  { schoolId: "smith", name: "Smith College", url: "https://www.smith.edu/news-events" },
  { schoolId: "hampshire", name: "Hampshire College", url: "https://www.hampshire.edu/news" },
];

function upgradeDrupal(url: string): string {
  return url.replace(/\/styles\/[^/]+\/public\//, "/").replace(/\.jpg\.webp/i, ".jpg").replace(/\?.*$/, "");
}

async function text(url: string): Promise<string> {
  const response = await fetch(url, { headers: { "User-Agent": "Fiveshare/1.0 (public campus page)", Accept: "text/html" } });
  if (!response.ok) return "";
  return (await response.text()).slice(0, 400000);
}

function articleLinks(html: string, base: string): string[] {
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((match) => new URL(match[1], base).toString());
  return [...new Set(hrefs.filter((href) => /\/news/.test(href) && !href.endsWith("/news") && !href.includes("?")))].slice(0, 6);
}

function ogImage(html: string, base: string): string | null {
  const tag = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>/i)?.[0] ?? "";
  const content = /content=["']([^"']+)["']/i.exec(tag)?.[1];
  if (!content) return null;
  return upgradeDrupal(new URL(content, base).toString());
}

async function seedCovers(): Promise<void> {
  const db = getDb();
  const insert = db.prepare(
    `INSERT OR IGNORE INTO school_covers (school_id, image_url, page_url, credit, source, category)
     VALUES (?, ?, ?, ?, 'page', NULL)`,
  );
  for (const listing of LISTINGS) {
    const html = await text(listing.url);
    for (const article of articleLinks(html, listing.url)) {
      try {
        const page = await text(article);
        const image = ogImage(page, article);
        if (!image) continue;
        insert.run(listing.schoolId, image, article, listing.name);
        console.log("cover", listing.schoolId, image.slice(0, 90));
      } catch {
        // A news page that refuses the client is skipped.
      }
    }
  }
}

async function classifyAll(): Promise<void> {
  const db = getDb();
  const urls = (db.prepare("SELECT DISTINCT image_url AS url FROM events WHERE image_url IS NOT NULL").all() as { url: string }[])
    .map((row) => row.url)
    .filter((url) => !db.prepare("SELECT 1 FROM image_kinds WHERE image_url = ?").get(url));
  const write = db.prepare(
    `INSERT OR REPLACE INTO image_kinds (image_url, kind, words, score, checked_at) VALUES (?, ?, ?, ?, ?)`,
  );
  let index = 0;
  async function worker() {
    for (;;) {
      const current = index;
      index += 1;
      if (current >= urls.length) return;
      const url = urls[current];
      try {
        const response = await fetch(url, { headers: { "User-Agent": "Fiveshare/1.0" }, signal: AbortSignal.timeout(12000) });
        if (!response.ok) continue;
        const buffer = Buffer.from(await response.arrayBuffer());
        const result = await classifyImage(buffer);
        write.run(url, result.kind, result.words, result.score, Date.now());
        if (current % 25 === 0) console.log("classified", current, result.kind, result.words, result.faces);
      } catch {
        write.run(url, "excluded", 0, 1, Date.now());
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, () => worker()));
  const counts = db.prepare("SELECT kind, COUNT(*) AS n FROM image_kinds GROUP BY kind").all();
  console.log("kinds", counts);
}

seedCovers()
  .then(() => classifyAll())
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
