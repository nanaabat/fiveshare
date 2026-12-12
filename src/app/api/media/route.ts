import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { databasePath, getDb } from "@/lib/db";
import { mediaWidth } from "@/lib/poster";
import { isPublicHttpUrl } from "@/lib/net";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const USER_AGENT = "Mozilla/5.0 (compatible; Fiveshare/1.0; public campus photo)"
const MAX_BYTES = 40_000_000;

function looksLikeImage(buffer: Buffer): boolean {
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return true;
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return true;
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return true;
  if (buffer.subarray(0, 3).toString("ascii") === "GIF") return true;
  return false;
}

function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

function knownImage(url: string): boolean {
  const db = getDb();
  if (db.prepare("SELECT 1 AS ok FROM events WHERE image_url = ? LIMIT 1").get(url)) return true;
  if (db.prepare("SELECT 1 AS ok FROM school_covers WHERE image_url = ? LIMIT 1").get(url)) return true;
  return false;
}

async function download(url: string): Promise<Buffer | null> {
  if (!(await isPublicHttpUrl(url))) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const headers: Record<string, string> = {
      "User-Agent": USER_AGENT,
      Accept: "image/avif,image/webp,image/jpeg,image/png,*/*;q=0.5",
    };
    if (url.includes("flickr.com") || url.includes("staticflickr.com")) headers.Referer = "https://www.flickr.com/";
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers,
    });
    if (!response.ok || !(await isPublicHttpUrl(response.url || url))) return null;
    const announced = Number(response.headers.get("content-length") || 0);
    if (announced > MAX_BYTES) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 32 || buffer.length > MAX_BYTES) return null;
    const type = response.headers.get("content-type") || "";
    const typed = /^image\/(jpeg|png|webp|gif|avif)/i.test(type);
    if (!typed && !looksLikeImage(buffer)) return null;
    return buffer;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  const limit = rateLimit(`media:${clientKey(request)}`, 240, 60_000);
  if (!limit.ok) {
    return new Response("Too many requests.", { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  }
  const query = new URL(request.url).searchParams;
  const source = query.get("url") || "";
  const width = mediaWidth(Number(query.get("w") || 800));
  let host = "";
  try {
    host = new URL(source).hostname.toLowerCase();
  } catch {
    return new Response("Not found.", { status: 404 });
  }
  if (host === "instagram.com" || host.endsWith(".instagram.com") || host.endsWith(".cdninstagram.com")) {
    return new Response("Not found.", { status: 404 });
  }
  if (!source || !knownImage(source)) return new Response("Not found.", { status: 404 });

  const cacheDir = path.join(path.dirname(databasePath()), "image-cache");
  const name = crypto.createHash("sha256").update(`q86\n${width}\n${source}`).digest("hex");
  const file = path.join(cacheDir, `${name}.webp`);
  try {
    const cached = fs.readFileSync(file);
    return new Response(cached, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=604800, immutable",
      },
    });
  } catch {
    // Miss. Fetch and resize below.
  }

  let buffer = await download(source);
  if (!buffer && /\/original\//.test(source)) buffer = await download(source.replace("/original/", "/huge/"));
  if (!buffer) return new Response("Not found.", { status: 404 });

  try {
    const output = await sharp(buffer, { limitInputPixels: 40_000_000, animated: false })
      .rotate()
      .resize({ width, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86, effort: 4 })
      .toBuffer();
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(file, output);
    return new Response(output, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=604800, immutable",
      },
    });
  } catch {
    return new Response("Not found.", { status: 404 });
  }
}
