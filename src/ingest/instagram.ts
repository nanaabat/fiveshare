import accountsFile from "../../config/instagram.json";
import { getDb } from "@/lib/db";

const ENDPOINT = "https://graph.facebook.com/v21.0/instagram_oembed";

export type InstagramAccount = {
  schoolId: string;
  handle: string;
  role: string;
  profileUrl: string;
  foundOn: string;
};

export type InstagramPost = {
  schoolId: string;
  handle: string;
  url: string;
  category?: string;
};

type Oembed = {
  html?: string;
  width?: number;
  provider_name?: string;
  error?: { message?: string };
};

export function instagramAccounts(): InstagramAccount[] {
  return accountsFile.accounts as InstagramAccount[];
}

type PostFile = { url: string; category?: string };

function canonPost(url: string): string {
  return url.split("?")[0].replace(/\/+$/, "");
}

/** Posts are stored as handle -> [{ url, category }]. Account order supplies the school. */
export function configuredPosts(): InstagramPost[] {
  const raw = accountsFile.posts as InstagramPost[] | Record<string, PostFile[]>;
  if (Array.isArray(raw)) return raw;
  const posts: InstagramPost[] = [];
  const seen = new Set<string>();
  for (const account of accountsFile.accounts) {
    for (const post of raw[account.handle] ?? []) {
      if (!/instagram\.com\/(p|reel)\//i.test(post.url)) continue;
      const key = `${account.schoolId}:${canonPost(post.url)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      posts.push({ schoolId: account.schoolId, handle: account.handle, url: post.url, category: post.category });
    }
  }
  return posts;
}

/**
 * Official Instagram oEmbed. Since 15 June 2026 Meta allows this call with no token
 * (1,000 requests per endpoint per hour). META_APP_TOKEN, when set, is sent as
 * access_token for the higher App Review quota. Thumbnail fields were removed on
 * 3 November 2025, so the usable payload is the embed HTML.
 */
export async function fetchInstagramEmbed(postUrl: string): Promise<{ html: string } | null> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("url", postUrl);
  url.searchParams.set("omitscript", "true");
  url.searchParams.set("hidecaption", "true");
  url.searchParams.set("maxwidth", "658");
  const token = process.env.META_APP_TOKEN;
  if (token) url.searchParams.set("access_token", token);
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    const body = (await response.json()) as Oembed;
    if (!body.html) return null;
    return { html: body.html };
  } catch {
    return null;
  }
}

export async function refreshInstagramEmbeds(): Promise<{ fetched: number; stored: number }> {
  const posts = configuredPosts().filter((post) => /instagram\.com\/(p|reel)\//i.test(post.url));
  if (posts.length === 0) return { fetched: 0, stored: 0 };
  const db = getDb();
  const write = db.prepare(
    `INSERT INTO instagram_embeds (post_url, school_id, handle, html, status, checked_at)
     VALUES (@postUrl, @schoolId, @handle, @html, @status, @checkedAt)
     ON CONFLICT(post_url) DO UPDATE SET html = excluded.html, status = excluded.status, checked_at = excluded.checked_at`,
  );
  let fetched = 0;
  let stored = 0;
  for (const post of posts) {
    const cached = db.prepare("SELECT html, status, checked_at FROM instagram_embeds WHERE post_url = ?").get(post.url) as
      | { html: string | null; status: string; checked_at: number }
      | undefined;
    const age = cached ? Date.now() - cached.checked_at : Infinity;
    if (cached?.status === "ok" && cached.html && age < 7 * 24 * 60 * 60 * 1000) continue;
    if (cached?.status === "empty" && age < 60 * 60 * 1000) continue;
    fetched += 1;
    const embed = await fetchInstagramEmbed(post.url);
    write.run({
      postUrl: post.url,
      schoolId: post.schoolId,
      handle: post.handle,
      html: embed?.html ?? null,
      status: embed ? "ok" : "empty",
      checkedAt: Date.now(),
    });
    if (embed) stored += 1;
  }
  return { fetched, stored };
}

/** Cached official embeds for the hand-checked posts. A post with no HTML is omitted so the row can fall back. */
export function loadInstagramCovers(): {
  schoolId: string;
  imageUrl: string;
  pageUrl: string;
  credit: string;
  source: "instagram";
  category: string | null;
  embedHtml: string;
}[] {
  const posts = configuredPosts();
  let html = new Map<string, string>();
  try {
    const rows = getDb().prepare("SELECT post_url, html FROM instagram_embeds WHERE status = 'ok' AND html IS NOT NULL").all() as {
      post_url: string;
      html: string;
    }[];
    html = new Map(rows.map((row) => [canonPost(row.post_url), row.html]));
  } catch {
    html = new Map();
  }
  const covers = [];
  for (const post of posts) {
    const embedHtml = html.get(canonPost(post.url));
    if (!embedHtml) continue;
    covers.push({
      schoolId: post.schoolId,
      imageUrl: post.url,
      pageUrl: post.url,
      credit: `@${post.handle} on Instagram`,
      source: "instagram" as const,
      category: post.category ?? null,
      embedHtml,
    });
  }
  return covers;
}
