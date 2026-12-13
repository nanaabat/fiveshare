#!/usr/bin/env node
// Real campus news for Line -> Worlds / Ladder. Pulls official newsroom + student newspaper RSS/Atom feeds,
// keeps only items with a real link + publish date, writes public/data/v1/campus-news.json. Nothing is generated.
// Usage: node scripts/fetch-campus-news.mjs   (run from repo root)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const OUT = path.join(process.cwd(), "public/data/v1/campus-news.json");
const UA = "Mozilla/5.0 (compatible; FiveshareBot/1.0; +https://fiveshare.pages.dev)";
const PER_FEED = 8, MAX_AGE_DAYS = 30;
// [schoolId, source name, feed url] — first working feeds per school are used (several per school allowed).
const FEEDS = [
  ["harvard", "Harvard Gazette", "https://news.harvard.edu/gazette/feed/"],
  ["harvard", "The Harvard Crimson", "https://www.thecrimson.com/sitemap/feed/"],
  ["mit", "MIT News", "https://news.mit.edu/rss/feed"],
  ["mit", "The Tech", "https://thetech.com/feed"],
  ["yale", "Yale Daily News", "https://yaledailynews.com/feed/"],
  ["yale", "YaleNews", "https://news.yale.edu/rss.xml"],
  ["brown", "The Brown Daily Herald", "https://www.browndailyherald.com/plugin/feeds/all.xml"],
  ["columbia", "Columbia Spectator", "https://www.columbiaspectator.com/plugin/feeds/all.xml"],
  ["columbia", "Columbia News", "https://news.columbia.edu/feed"],
  ["nyu", "Washington Square News", "https://nyunews.com/feed/"],
  ["cornell", "The Cornell Daily Sun", "https://cornellsun.com/feed/"],
  ["cornell", "Cornell Chronicle", "https://news.cornell.edu/feeds/all"],
  ["bu", "BU Today", "https://www.bu.edu/articles/feed/"],
  ["bu", "The Daily Free Press", "https://dailyfreepress.com/feed/"],
  ["northeastern", "Northeastern Global News", "https://news.northeastern.edu/feed/"],
  ["northeastern", "The Huntington News", "https://huntnewsnu.com/feed/"],
  ["bc", "The Heights", "https://www.bcheights.com/feed/"],
  ["tufts", "The Tufts Daily", "https://www.tuftsdaily.com/plugin/feeds/all.xml"],
  ["tufts", "Tufts Now", "https://now.tufts.edu/rss.xml"],
  ["brandeis", "The Justice", "https://www.thejustice.org/plugin/feeds/all.xml"],
  ["amherst", "The Amherst Student", "https://amherststudent.com/feed/"],
  ["umass", "Massachusetts Daily Collegian", "https://dailycollegian.com/feed/"],
  ["umass", "UMass News", "https://www.umass.edu/news/rss.xml"],
  ["smith", "The Sophian", "https://www.thesophian.com/feed/"],
  ["mtholyoke", "Mount Holyoke News", "https://themountholyokenews.com/feed/"],
  ["duke", "The Chronicle", "https://www.dukechronicle.com/plugin/feeds/all.xml"],
  ["duke", "Duke Today", "https://today.duke.edu/feed"],
  ["georgetown", "The Hoya", "https://thehoya.com/feed/"],
  ["gwu", "The GW Hatchet", "https://www.gwhatchet.com/feed/"],
  ["pitt", "The Pitt News", "https://pittnews.com/feed/"],
  ["cmu", "The Tartan", "https://www.thetartan.org/feed"],
  ["syracuse", "The Daily Orange", "https://dailyorange.com/feed/"],
  ["syracuse", "SU News", "https://news.syr.edu/feed/"],
  ["uconn", "The Daily Campus", "https://dailycampus.com/feed/"],
  ["uconn", "UConn Today", "https://today.uconn.edu/feed/"],
  ["uvm", "Vermont Cynic", "https://vtcynic.com/feed/"],
  ["emory", "The Emory Wheel", "https://emorywheel.com/feed/"],
  ["uga", "UGA Today", "https://news.uga.edu/feed/"],
  ["fsu", "Florida State University News", "https://news.fsu.edu/feed/"],
  ["ncsu", "NC State News", "https://news.ncsu.edu/feed/"],
  ["wfu", "Wake Forest News", "https://news.wfu.edu/feed/"],
  ["wfu", "Old Gold & Black", "https://wfuogb.com/feed/"],
  ["villanova", "The Villanovan", "https://villanovan.com/feed/"],
  ["fordham", "The Fordham Ram", "https://fordhamram.com/feed/"],
  ["wesleyan", "The Wesleyan Argus", "https://wesleyanargus.com/feed/"],
  ["uri", "The Good 5 Cent Cigar", "https://rhodycigar.com/feed/"],
  ["uri", "URI News", "https://www.uri.edu/news/feed/"],
];
const ent = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&rsquo;/g, "’").replace(/&lsquo;/g, "‘").replace(/&ldquo;|&rdquo;/g, '"').replace(/&hellip;/g, "…").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const strip = (h) => ent(ent(h)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (x, t) => { const m = new RegExp("<" + t + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + t + ">", "i").exec(x); return m ? m[1] : ""; };
const attr = (x, t, a) => { const m = new RegExp("<" + t + "[^>]*\\s" + a + '="([^"]+)"', "i").exec(x); return m ? ent(m[1]) : ""; };
function parse(xml) {
  const items = [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map((m) => m[0]);
  const entries = items.length ? [] : [...xml.matchAll(/<entry[\s>][\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  return [...items, ...entries].map((x) => {
    const link = ent(tag(x, "link")).trim() || attr(x, "link", "href");
    const date = tag(x, "pubDate") || tag(x, "published") || tag(x, "updated") || tag(x, "dc:date");
    const content = tag(x, "content:encoded") || tag(x, "content") || "";
    const desc = tag(x, "description") || tag(x, "summary") || "";
    const image = attr(x, "media:content", "url") || attr(x, "media:thumbnail", "url") || (/image\//.test(attr(x, "enclosure", "type")) ? attr(x, "enclosure", "url") : "") ||
      (/<img[^>]+src=["']([^"']+)["']/i.exec(ent(content + desc)) || [])[1] || "";
    return { title: strip(tag(x, "title")), link, date, summary: strip(desc || content).slice(0, 280), image: image.startsWith("http") ? image : "" };
  });
}
const schools = JSON.parse(fs.readFileSync(path.join(process.cwd(), "public/data/v1/feed.json"), "utf8")).schools;
const sname = Object.fromEntries(schools.map((s) => [s.id, s.name]));
const ok = [], failed = [], items = [];
await Promise.all(FEEDS.map(async ([school, source, url]) => {
  try {
    const ctl = AbortSignal.timeout(15000);
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "*/*" }, signal: ctl, redirect: "follow" });
    const body = await r.text();
    if (!r.ok || !/<(rss|feed|rdf)/i.test(body.slice(0, 2000))) throw new Error("HTTP " + r.status + (r.ok ? " (not a feed)" : ""));
    const parsed = parse(body).filter((i) => i.title && /^https?:\/\//.test(i.link) && !isNaN(Date.parse(i.date)) && Date.now() - Date.parse(i.date) < MAX_AGE_DAYS * 864e5);
    if (!parsed.length) throw new Error("no recent items");
    for (const i of parsed.slice(0, PER_FEED)) items.push({ id: "news-" + crypto.createHash("sha1").update(i.link).digest("hex").slice(0, 14), title: i.title, summary: i.summary, url: i.link, source, schoolId: school, schoolName: sname[school] || school, publishedAt: new Date(i.date).toISOString(), image: i.image || null });
    ok.push(source);
  } catch (e) { failed.push(source + ": " + (e.name === "TimeoutError" ? "timeout" : e.message)); }
}));
// Resilience: if the network is down (or nearly all feeds fail) keep the last good campus-news.json instead of wiping it.
if (ok.length < 3 && fs.existsSync(OUT)) { console.log(JSON.stringify({ kept: "previous campus-news.json", working: ok.length, failed })); process.exit(0); }
const seen = new Set();
const out = items.filter((i) => (seen.has(i.url) ? false : seen.add(i.url))).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), sources: ok.sort(), items: out }));
console.log(JSON.stringify({ working: ok.length, items: out.length, schools: [...new Set(out.map((i) => i.schoolId))].length, withImage: out.filter((i) => i.image).length, ok: ok.sort(), failed }, null, 1));
