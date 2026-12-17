/**
 * Line Worlds: Sports, Sport trending, Entertainment gossip and Explore (Jesse, Dec 16 2026, 11:06 PM ET):
 *   "Line worlds on sports should be keeping up with scores on the tournament and sports going on in the world and
 *    trending players. Sport trending. Entertainment gossip. Explore should be about the news happening maybe in colleges
 *    but the world of events (still quality requires). Pills should work."
 *
 * Verified data only. Every score, player line, headline and photo below is parsed from a public source and carries its
 * source URL; nothing is written, estimated or filled in. A game that has not started has no score (never 0-0 invented),
 * a world whose sources fail falls back to the last verified snapshot (config/line-worlds-snapshot.json, built by
 * scripts/sync-line-worlds.mjs) and says when that snapshot was fetched.
 *
 * Sources (all public, no keys):
 *   ESPN site API scoreboards + news   site.api.espn.com/apis/site/v2/sports/{sport}/{league}/{scoreboard|news}
 *   E! News, Variety                   RSS (entertainment + celebrity news)
 *   NYT World + Education, Harvard Gazette, MIT News   RSS (world events + college news)
 *
 * Business (Jesse, Dec 17 2026, 6:54 AM ET): "Business should be included where we see job offers for design, architecture,
 *   engineering fashion around the world and opportunities for tech startups plus news". Jobs are read from each employer's
 *   own public job board (Greenhouse / Lever board APIs) and Coroflot's design-jobs RSS: real company, role, city and the
 *   listing's own URL, nothing else. Startup opportunities come from config/line-worlds-opportunities.json, but only the
 *   ones whose official page still says what we show (scripts/sync-line-worlds.mjs checks every fact against the page and
 *   drops the rest); closed ones never show. News: NYT Business + Technology, Dezeen, TechCrunch, Sifted, TechCabal, Rest of World.
 * Explore (Jesse, Dec 17 2026, 6:55 AM ET): "News about campus' around the world": university newsrooms on five continents
 *   (UK, Europe, Asia, Africa, Australia, Canada, US) next to world events, mixed so every region shows.
 *
 * Quality: photos must clear the five standard (/workspace/five-dine-content/drops-and-stores.md, section 1c) at 8/10 or
 * better, adapted for stills in photoScore() below, or the story runs without it / is dropped.
 */
import { LINE_LIMITS, mediaCaptionOk, sentences, splitIntoLines } from "./line-rules.mjs";

import rejectFile from "../config/line-worlds-reject.json" with { type: "json" };
/** Items an editor looked at and turned down (config/line-worlds-reject.json). Matched by Line id or image URL, live and snapshot. */
export const EDITOR_REJECT = Object.freeze({ ids: { ...((rejectFile && rejectFile.ids) || {}) }, images: { ...((rejectFile && rejectFile.images) || {}) } });
export const editorRejected = (l) => Boolean(EDITOR_REJECT.ids[l.id] || (l.imageUrl && EDITOR_REJECT.images[l.imageUrl.split("?")[0]]));
export const WORLDS = Object.freeze(["sports", "sport-trending", "gossip", "business", "explore"]);
export const WORLDS_VERSION = 1;
const H = 36e5;

/* ------------------------------------------------ sources */
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/";
/** In season mid-December, plus the tournaments running now (Champions League, Conference League, college bowls). */
export const LEAGUES = Object.freeze([
  { id: "nba", path: "basketball/nba", label: "NBA", head: "nba" },
  { id: "nfl", path: "football/nfl", label: "NFL", head: "nfl" },
  { id: "nhl", path: "hockey/nhl", label: "NHL", head: "nhl" },
  { id: "ucl", path: "soccer/uefa.champions", label: "Champions League", head: "soccer" },
  { id: "uecl", path: "soccer/uefa.europa.conf", label: "Conference League", head: "soccer" },
  { id: "epl", path: "soccer/eng.1", label: "Premier League", head: "soccer" },
  { id: "laliga", path: "soccer/esp.1", label: "LaLiga", head: "soccer" },
  { id: "cbb", path: "basketball/mens-college-basketball", label: "NCAA Men's Basketball", head: "mens-college-basketball" },
  { id: "wcbb", path: "basketball/womens-college-basketball", label: "NCAA Women's Basketball", head: "womens-college-basketball" },
  { id: "cfb", path: "football/college-football", label: "College Football", head: "college-football" },
]);
export const RSS = Object.freeze([
  { id: "eonline", world: "gossip", name: "e! news", url: "https://www.eonline.com/syndication/feeds/rssfeeds/topstories.xml", site: "https://www.eonline.com" },
  { id: "pagesix", world: "gossip", name: "page six", url: "https://pagesix.com/feed/", site: "https://pagesix.com" },
  { id: "usmagazine", world: "gossip", name: "us weekly", url: "https://www.usmagazine.com/feed/", site: "https://www.usmagazine.com" },
  { id: "variety", world: "gossip", name: "variety", url: "https://variety.com/feed/", site: "https://variety.com" },
  { id: "nytworld", world: "explore", tag: "world", name: "new york times", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", site: "https://www.nytimes.com" },
  { id: "nytedu", world: "explore", tag: "college", name: "new york times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Education.xml", site: "https://www.nytimes.com" },
  { id: "harvard", world: "explore", tag: "college", name: "harvard gazette", url: "https://news.harvard.edu/gazette/feed/", site: "https://news.harvard.edu" },
  { id: "mit", world: "explore", tag: "college", name: "mit news", url: "https://news.mit.edu/rss/feed", site: "https://news.mit.edu" },
  // Campuses around the world: each university's own newsroom feed (checked live Dec 17 2026).
  { id: "cambridge", world: "explore", tag: "college", region: "uk", name: "university of cambridge", url: "https://www.cam.ac.uk/news/feed", site: "https://www.cam.ac.uk" },
  { id: "eth", world: "explore", tag: "college", region: "europe", name: "eth zurich", url: "https://ethz.ch/en/news-und-veranstaltungen/eth-news/news/_jcr_content.feed.html", site: "https://ethz.ch" },
  { id: "epfl", world: "explore", tag: "college", region: "europe", name: "epfl", url: "https://actu.epfl.ch/feeds/rss/mediacom/en/", site: "https://actu.epfl.ch" },
  { id: "tum", world: "explore", tag: "college", region: "europe", name: "technical university of munich", url: "https://www.tum.de/en/news.rss", site: "https://www.tum.de" },
  { id: "heidelberg", world: "explore", tag: "college", region: "europe", name: "heidelberg university", url: "https://backend.uni-heidelberg.de/en/newsroom/3007/all/feed.xml", site: "https://www.uni-heidelberg.de" },
  { id: "nus", world: "explore", tag: "college", region: "asia", name: "national university of singapore", url: "https://news.nus.edu.sg/feed/", site: "https://news.nus.edu.sg" },
  { id: "kyoto", world: "explore", tag: "college", region: "asia", name: "kyoto university", url: "https://www.kyoto-u.ac.jp/en/rss.xml", site: "https://www.kyoto-u.ac.jp" },
  { id: "uct", world: "explore", tag: "college", region: "africa", name: "university of cape town", url: "https://www.news.uct.ac.za/article/embed/rss/-9459a561f3ee6084045397fd8612c412", site: "https://www.news.uct.ac.za" },
  { id: "ashesi", world: "explore", tag: "college", region: "africa", name: "ashesi university", url: "https://ashesi.edu.gh/feed/", site: "https://ashesi.edu.gh" },
  { id: "unimelb", world: "explore", tag: "college", region: "australia", name: "university of melbourne", url: "https://www.unimelb.edu.au/newsroom/feed", site: "https://www.unimelb.edu.au" },
  { id: "ubc", world: "explore", tag: "college", region: "canada", name: "ubc news", url: "https://news.ubc.ca/feed/", site: "https://news.ubc.ca" },
  { id: "mcmaster", world: "explore", tag: "college", region: "canada", name: "mcmaster university", url: "https://news.mcmaster.ca/feed/", site: "https://news.mcmaster.ca" },
  // Business news: markets, tech and startups on three continents, plus design and architecture.
  { id: "nytbiz", world: "business", tag: "business", name: "new york times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml", site: "https://www.nytimes.com" },
  { id: "nyttech", world: "business", tag: "tech", name: "new york times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml", site: "https://www.nytimes.com" },
  { id: "dezeen", world: "business", tag: "design", name: "dezeen", url: "https://www.dezeen.com/feed/", site: "https://www.dezeen.com" },
  { id: "techcrunch", world: "business", tag: "startups", name: "techcrunch", url: "https://techcrunch.com/category/startups/feed/", site: "https://techcrunch.com" },
  { id: "sifted", world: "business", tag: "startups", region: "europe", name: "sifted", url: "https://sifted.eu/feed", site: "https://sifted.eu" },
  { id: "techcabal", world: "business", tag: "startups", region: "africa", name: "techcabal", url: "https://techcabal.com/feed/", site: "https://techcabal.com" },
  { id: "restofworld", world: "business", tag: "tech", name: "rest of world", url: "https://restofworld.org/feed/latest/", site: "https://restofworld.org" },
]);
/** Where each campus is, so Explore can mix regions (and filter by them). US newsrooms and NYT Education are "us". */
const REGION_OF = { nytworld: "world", nytedu: "us", harvard: "us", mit: "us" };
export const regionOf = (src) => src.region || REGION_OF[src.id] || null;
/** Publisher marks, copied once into public/line/worlds/av by scripts/sync-line-worlds.mjs. Cambridge, NUS, Dezeen and Sifted publish no
 * square mark (only .ico / .svg), so their Lines get the grey placeholder circle. */
export const SOURCE_AVATAR = Object.freeze({ espn: "/line/worlds/av/espn.png", eonline: "/line/worlds/av/eonline.png", variety: "/line/worlds/av/variety.png", usmagazine: "/line/worlds/av/usmagazine.png", nytworld: "/line/worlds/av/nyt.png", nytedu: "/line/worlds/av/nyt.png", harvard: "/line/worlds/av/harvard.png", mit: "/line/worlds/av/mit.png",
  eth: "/line/worlds/av/eth.png", epfl: "/line/worlds/av/epfl.png", tum: "/line/worlds/av/tum.png", heidelberg: "/line/worlds/av/heidelberg.png", kyoto: "/line/worlds/av/kyoto.png", uct: "/line/worlds/av/uct.png", ashesi: "/line/worlds/av/ashesi.png", unimelb: "/line/worlds/av/unimelb.png", ubc: "/line/worlds/av/ubc.png", mcmaster: "/line/worlds/av/mcmaster.png",
  nytbiz: "/line/worlds/av/nyt.png", nyttech: "/line/worlds/av/nyt.png", techcrunch: "/line/worlds/av/techcrunch.png", techcabal: "/line/worlds/av/techcabal.png", restofworld: "/line/worlds/av/restofworld.png" });
/** Image hosts that belong to the publisher of the story (G3: official). Anything else is not shown. */
const OFFICIAL_IMG = /^https:\/\/(a\.espncdn\.com|akns-images\.eonline\.com|variety\.com|pagesix\.com|www\.usmagazine\.com|static01\.nyt\.com|news\.harvard\.edu|news\.mit\.edu|static-\d{4}\.dezeen\.com|www\.uni-heidelberg\.de)\//;

/* ------------------------------------------------ small helpers */
export const decode = (s) => String(s == null ? "" : s)
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const iso = (d) => { const t = Date.parse(d || ""); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Text-only Line from the source's own whole sentences, 280 max; never a cut sentence. */
export function textLine(title, summary = "") {
  const t = decode(title).replace(/\s+/g, " ").trim();
  const parts = [t ? (/[.!?\u2026]["'\u201d\u2019)]*$/.test(t) ? t : t + ".") : ""];
  for (const s of sentences(decode(summary))) {
    if (!/[.!?\u2026]["'\u201d\u2019)]*$/.test(s)) break;
    if (decode(s).toLowerCase() === t.toLowerCase()) continue;
    if ((parts.join(" ") + " " + s).trim().length > LINE_LIMITS.text) break;
    parts.push(s);
  }
  const out = parts.join(" ").trim();
  return out.length <= LINE_LIMITS.text ? out : (t.length <= LINE_LIMITS.text ? t : null);
}

/* ------------------------------------------------ quality: the five standard for stills */
const JUNK = /poster|key[-_ ]?art|key[-_ ]?visual|teaser|flyer|logo|graphic|illustration|screenshot|screen[-_ ]?shot|stitcher|infographic|header\.png|thumbnail|title[-_ ]?card|promo|banner|-icon\b|icon-|collage|split[-_ ]?screen|instagram|top-us-stories|roundup|\/opinion\/|\billo[_-]/i;
/**
 * drops-and-stores.md 1c, for photos. Gates (any fail = 0): G1 orientation (square or portrait; landscape only through the
 * publisher's own square crop), G2 clean frame (no posters, key art, graphics, title cards, logos), G3 official (the
 * publisher's own image host), G4 safe, G5 readable at once (sharp: short side >= 700 px).
 * Points: framing 2 (editor's square/portrait crop 2, our centre crop 1.5), light 1.5 + motion 1.5 (staff or wire
 * photography from an allowlisted desk), colour 1, pacing 1 (still), type 1 (no text in frame), resolution 1 (long side
 * >= 1200 and short >= 1000: 1, short >= 700: 0.5), sound 0.5 (silent still), ending 0.5 (one frame).
 */
export function photoScore(img) {
  const reasons = [];
  if (!img || !img.url) return { score: 0, pass: false, reasons: ["no photo"] };
  const w = num(img.width), h = num(img.height);
  if (!OFFICIAL_IMG.test(img.url)) reasons.push("G3 not the publisher's own image");
  if (JUNK.test(img.url) || JUNK.test(img.caption || "") || JUNK.test(img.kind || "")) reasons.push("G2 poster, graphic or text in frame");
  if (img.unsafe) reasons.push("G4 unsafe");
  if (!w || !h) reasons.push("G5 size unknown");
  else if (Math.min(w, h) < 700) reasons.push("G5 too small (" + w + "x" + h + ")");
  const landscape = w && h && w / h > 1.05;
  if (landscape && !img.squareCrop) reasons.push("G1 landscape with no square crop");
  if (reasons.length) return { score: 0, pass: false, reasons };
  let s = 0;
  s += landscape ? 1.5 : 2;
  s += 1.5 + 1.5 + 1 + 1 + 1;
  s += Math.max(w, h) >= 1200 && Math.min(w, h) >= 1000 ? 1 : 0.5;
  s += 0.5 + 0.5;
  return { score: s, pass: s >= 8, reasons: s >= 8 ? [] : ["below 8/10"] };
}

/* ------------------------------------------------ ESPN scoreboards -> scores + players */
const STAT = { points: "pts", rebounds: "reb", assists: "ast", passingYards: "pass yds", rushingYards: "rush yds", receivingYards: "rec yds", goals: "g", assists_h: "a", savePct: "sv%", goalsAgainstAverage: "gaa" };
export function parseScoreboard(json, league) {
  const games = [];
  for (const e of (json && json.events) || []) {
    const c = (e.competitions || [])[0]; if (!c) continue;
    const st = (e.status || c.status || {}).type || {};
    const state = st.state === "in" ? "in" : st.state === "post" ? "post" : "pre";
    if (st.name === "STATUS_POSTPONED" || st.name === "STATUS_CANCELED") continue;
    const side = (ha) => { const t = (c.competitors || []).find((x) => x.homeAway === ha); if (!t || !t.team) return null; return {
      abbr: String(t.team.abbreviation || "").toUpperCase(), name: decode(t.team.shortDisplayName || t.team.displayName || t.team.name), logo: typeof t.team.logo === "string" && /^https:\/\/a\.espncdn\.com\//.test(t.team.logo) ? t.team.logo : null,
      score: state === "pre" ? null : num(t.score), winner: state === "post" ? Boolean(t.winner) : false, record: (t.records && t.records[0] && t.records[0].summary) || null }; };
    const home = side("home"), away = side("away"); if (!home || !away) continue;
    if (state !== "pre" && (home.score == null || away.score == null)) continue; // never show a half-known score
    const web = (e.links || []).find((l) => (l.rel || []).includes("summary") || /\/game\//.test(l.href || "")) || (e.links || [])[0];
    const note = ((c.notes || [])[0] || {}).headline || null;
    games.push({ id: league.id + "-" + e.id, espnId: String(e.id), league: league.id, leagueLabel: league.label, state, detail: decode(st.shortDetail || st.detail || ""), startsAt: iso(e.date), home, away, note: note ? decode(note) : null, url: web && /^https:\/\/www\.espn\.com\//.test(web.href) ? web.href : null, recap: recapOf(c) });
  }
  return games;
}
function recapOf(c) {
  const r = (c.headlines || []).find((x) => x.type === "Recap");
  return r ? { short: decode(r.shortLinkText || ""), text: decode(r.description || "").replace(/^[\u2014-]\s*/, "") } : null;
}
/** Top performers of finished and live games: the box score leader for each team, with the ESPN headshot. */
export function playersFrom(json, league, games) {
  const byId = new Map(games.map((g) => [g.espnId, g]));
  const out = [];
  for (const e of (json && json.events) || []) {
    const g = byId.get(String(e.id)); if (!g || g.state === "pre") continue;
    const c = (e.competitions || [])[0];
    for (const t of c.competitors || []) {
      const cats = t.leaders || [];
      const main = cats.find((x) => x.name === "points") || cats.find((x) => x.name === "goals") || cats.find((x) => x.name === "passingYards") || cats[0];
      const top = main && main.leaders && main.leaders[0]; if (!top || !top.athlete) continue;
      const a = top.athlete, val = num(top.value);
      if (val == null || val <= 0) continue;
      const extra = cats.filter((x) => x !== main && x.leaders && x.leaders[0] && x.leaders[0].athlete && x.leaders[0].athlete.id === a.id && STAT[x.name]).map((x) => x.leaders[0].displayValue + " " + STAT[x.name]);
      const label = main.name === "points" || main.name === "goals" ? val + " " + (STAT[main.name]) : decode(top.displayValue);
      const mine = t.homeAway === "home" ? g.home : g.away, them = t.homeAway === "home" ? g.away : g.home;
      out.push({ id: league.id + "-" + a.id, athleteId: String(a.id), name: decode(a.displayName || a.fullName), headshot: typeof a.headshot === "string" && /^https:\/\/a\.espncdn\.com\//.test(a.headshot) ? a.headshot : null,
        team: mine.abbr, league: league.id, leagueLabel: league.label, stat: [label, ...extra].join(" · "), value: val, statKind: main.name,
        game: mine.abbr.toLowerCase() + " " + mine.score + "\u2013" + them.score + " " + them.abbr.toLowerCase() + (g.state === "in" ? " · live" : ""), gameId: g.id,
        url: (((a.links || [])[0] || {}).href) || g.url || null });
    }
  }
  return out;
}
/** How far above a typical night the line is, so a 40-point game outranks a 2-goal game fairly. */
const NORM = { points: 25, goals: 1, passingYards: 280 };
export function rankPlayers(players, max = 12) {
  const seen = new Set();
  return players.map((p) => ({ p, r: p.value / (NORM[p.statKind] || p.value || 1) })).sort((a, b) => b.r - a.r)
    .map((x) => x.p).filter((p) => (seen.has(p.athleteId) ? false : (seen.add(p.athleteId), true))).slice(0, max);
}

/* ------------------------------------------------ ESPN news -> stories, recaps, trending players */
export function espnImage(a) {
  const im = (a.images || []).find((x) => x.type === "header" && /a\.espncdn\.com\/photo\//.test(x.url || "")) || null;
  if (!im) return null;
  // Photos are JPEGs at ESPN; PNGs there are made graphics (text, logos), which fail G2.
  if (!/_(\d+)x(\d+)_16-9\.jpg$/.test(im.url)) return null;
  const big = im.url.replace(/_(\d+)x(\d+)_16-9\.jpg$/, "_1296x729_16-9.jpg");
  const path = big.replace(/^https:\/\/a\.espncdn\.com/, "");
  // ESPN's own resizer makes the square crop (G1); the subject of a wire action photo is centred.
  return { url: "https://a.espncdn.com/combiner/i?img=" + encodeURIComponent(path) + "&w=1080&h=1080&scale=crop&cquality=80", width: 1296, height: 729, squareCrop: true, caption: decode(im.caption || ""), kind: "photo", credit: decode(im.credit || "") };
}
export function parseEspnNews(json, league) {
  const out = [];
  for (const a of (json && json.articles) || []) {
    const url = (((a.links || {}).web || {}).href) || null;
    if (!url || !/^https?:\/\/(www\.)?espn\.com\//.test(url) || a.premium) continue;
    const athletes = (a.categories || []).filter((c) => c.type === "athlete" && (c.athleteId || (c.athlete && c.athlete.id))).map((c) => ({ id: String(c.athleteId || c.athlete.id), name: decode(c.description || (c.athlete && c.athlete.description)), url: (((c.athlete || {}).links || {}).web || {}).athletes ? c.athlete.links.web.athletes.href : null }));
    out.push({ id: "espn-" + (a.id || hash(url)), type: a.type, league: league.id, leagueLabel: league.label, headline: decode(a.headline), summary: decode(a.description), publishedAt: iso(a.published), url: url.replace(/^http:/, "https:"), image: espnImage(a), athletes });
  }
  return out;
}
const headshotUrl = (head, id) => "https://a.espncdn.com/i/headshots/" + head + "/players/full/" + id + ".png";
/** Trending players = the athletes ESPN wrote about most in the last 72 hours (counted from its own story tags). */
export function trendingPlayers(news, now = Date.now(), max = 10) {
  const m = new Map();
  for (const n of news) {
    const t = Date.parse(n.publishedAt || ""); if (!Number.isFinite(t) || now - t > 72 * H) continue;
    if (n.type === "Media") continue;
    const lg = LEAGUES.find((l) => l.id === n.league);
    for (const a of n.athletes) {
      const k = a.id; const cur = m.get(k) || { id: n.league + "-" + a.id, athleteId: a.id, name: a.name, league: n.league, leagueLabel: n.leagueLabel, headshot: lg ? headshotUrl(lg.head, a.id) : null, url: a.url, stories: 0, latest: null, lastAt: 0 };
      cur.stories += 1; if (t > cur.lastAt) { cur.lastAt = t; cur.latest = { headline: n.headline, url: n.url }; }
      m.set(k, cur);
    }
  }
  return [...m.values()].sort((a, b) => b.stories - a.stories || b.lastAt - a.lastAt).slice(0, max).map(({ lastAt, ...p }) => p);
}

/* ------------------------------------------------ RSS */
export function parseRss(xml, src) {
  const out = [];
  const x = String(xml || "");
  const atom = !/<item[\s>]/.test(x) && /<entry[\s>]/.test(x);
  for (const it of (atom ? x.match(/<entry[\s>][\s\S]*?<\/entry>/g) : x.match(/<item[\s>][\s\S]*?<\/item>/g)) || []) {
    const tag = (n) => { const m = new RegExp("<" + n + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + n + ">").exec(it); return m ? m[1] : ""; };
    // Atom (ETH, TUM): <link rel="alternate" href>, <published>/<updated>, <summary>/<content>.
    const atomLink = atom ? ((/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/.exec(it) || /<link(?![^>]*rel="(?:self|enclosure)")[^>]*href="([^"]+)"/.exec(it) || [])[1] || "") : "";
    const link = atom ? decode(atomLink) : decode(tag("link")) || decode(tag("guid"));
    if (!/^https:\/\//.test(link)) continue;
    const media = /<media:content[^>]*url="([^"]+)"[^>]*>/.exec(it) || /<media:thumbnail[^>]*url="([^"]+)"[^>]*>/.exec(it) || /<img[^>]*?\ssrc="([^"]+)"[^>]*>/.exec(it);
    let image = null;
    if (media) {
      const url = media[1].replace(/&amp;/g, "&");
      const wm = /width="(\d+)"/.exec(media[0]), hm = /height="(\d+)"/.exec(media[0]);
      const crop = publisherCrop(url);
      image = crop ? { kind: "photo", caption: decode(tag("media:description")), ...crop } : { url, kind: "photo", caption: decode(tag("media:description")), ...knownSize(url, wm && +wm[1], hm && +hm[1]) };
    }
    const summary = atom ? decode(tag("summary")) || decode(tag("content")) : decode(tag("description"));
    const when = atom ? decode(tag("published")) || decode(tag("updated")) : decode(tag("pubDate")) || decode(tag("dc:date"));
    out.push({ id: src.id + "-" + hash(link), source: src.id, sourceName: src.name, world: src.world, tag: src.tag || null, region: regionOf(src), headline: decode(tag("title")), summary: summary.slice(0, 600), publishedAt: iso(when), url: link, image });
  }
  return out;
}
/** Publisher-side crops (WordPress VIP photon on the publisher's own host) for full-resolution originals: 4:5, 1080 wide. */
const WP_CROP = /^https:\/\/(pagesix\.com|www\.usmagazine\.com)\/wp-content/;
export function publisherCrop(url) {
  if (WP_CROP.test(url)) return { url: url.split("?")[0] + "?w=1080&h=1350&crop=1", width: 1080, height: 1350, squareCrop: true, cropped: true };
  if (/^https:\/\/news\.harvard\.edu\/wp-content\/uploads\/.*resize=1680%2C945/.test(url)) return { url: url.split("?")[0] + "?resize=1080%2C1080", width: 1680, height: 945, squareCrop: true, cropped: true };
  return null;
}
/** Sizes are read off each publisher's own URL scheme (checked Dec 17 2026); unknown = not shown (G5). */
export function knownSize(url, w, h) {
  if (/static01\.nyt\.com\/.*-mediumSquareAt3X\.jpg/.test(url)) return { width: 1800, height: 1800 };
  if (/akns-images\.eonline\.com\/eol_images\//.test(url)) return { width: 1200, height: 1200 };
  if (/news\.harvard\.edu\/.*resize=1680%2C945/.test(url)) return { width: 1680, height: 945 };
  if (/variety\.com\/wp-content\/uploads\//.test(url)) return { width: 1000, height: 667 };
  if (/news\.mit\.edu\/.*news_article__cover_image__original/.test(url)) return { width: 1500, height: 1000 };
  if (/static-\d{4}\.dezeen\.com\/uploads\/.*-1024x1024\.jpg$/.test(url)) return { width: 1024, height: 1024 }; // Dezeen's own square crop
  return { width: w || null, height: h || null };
}

/* ------------------------------------------------ editorial filters (G4 safe, and no shopping posts dressed as news) */
const UNSAFE = /\b(stripmas|strip club|strippers?|sex toys?|sex tape|nude|nudes|naked|porn|onlyfans|explicit photos?|lingerie|topless|suicide|overdose|graphic video|beheaded|massacre video)\b/i;
const COMMERCE = /\b(shop|shopping|deals?|sale|sales event|% off|amazon|gift guide|gifts? for|wishlist|inspo|secret i swear|must[- ]haves?|discount|coupon|promo code|buys?|editor[- ]approved|on sale|stocking stuffers?|horoscope|quiz|giveaway|sponsored)\b/i;
const NEWSLETTER = /\b(daily|weekly|newsletter)\s*[\u2013\u2014-]\s|\bnewsletter\b|^\W*(the )?(morning|evening) (brief|briefing)\b/i;
export function editorialProblem(n) {
  const t = (n.headline || "") + " " + (n.summary || "").slice(0, 200);
  if (UNSAFE.test(t)) return "G4 not safe for the feed";
  if (COMMERCE.test(n.headline || "") || /\/(shop|shopping|deals)\//.test(n.url || "")) return "shopping post, not news";
  if (NEWSLETTER.test(n.headline || "")) return "newsletter digest, not a story";
  if (/^here[\u2019']s (the latest|what to know|what we know)\b/i.test(decode(n.headline || "")) || decode(n.headline || "").split(/\s+/).length < 3) return "live-blog stub, not a story";
  return null;
}
/**
 * A photo caption is one sentence of 42 characters or fewer that reads on its own, lowercase like every Line:
 * the whole headline, or its whole lead clause (split at ": ", " | ", " - ", " — ", "; "). Never a mid-clause word cut
 * ("philippine senate to vote" from a longer headline is not allowed). No caption = the story runs as a text Line.
 */
const LOOSE_END = new Set(["a", "an", "the", "at", "of", "and", "&", "for", "with", "in", "on", "to", "from", "by", "vs", "vs.", "or", "as", "but", "into", "onto", "about", "over", "after", "before", "than", "that", "who", "is", "are", "was", "were", "be", "could", "would", "will", "can", "his", "her", "their", "its", "your", "our", "my", "how", "why", "what", "when", "where", "which", "while", "not"]);
export function captionFor(headline) {
  const full = decode(headline).replace(/\s+/g, " ").replace(/[.!?\u2026]+$/, "").trim();
  if (!full) return null;
  const cands = [full];
  // Only the lead clause: a later clause ("dwayne johnson, jack black") loses what the story is about.
  const seps = [": ", " | ", " \u2014 ", " \u2013 ", " - ", "; "].map((x) => [x, full.indexOf(x)]).filter(([, i]) => i > 0).sort((x, y) => x[1] - y[1]);
  if (seps.length) cands.push(full.slice(0, seps[0][1]).trim());
  for (const c of cands) {
    const words = c.split(/\s+/);
    if (c !== full && words.length < 3) continue;
    if (LOOSE_END.has(words[words.length - 1].toLowerCase())) continue;
    if (/^['"\u2018\u201c]|['"\u2019\u201d]$/.test(c) && c !== full) continue;
    if (c !== full && /[\u2019\u201d"](\s|$)/.test(c) && !/[\u2018\u201c]/.test(c)) continue; // a closing quote whose opening quote is in another clause
    const low = c.toLowerCase();
    if (mediaCaptionOk(low) && sentences(low).length === 1) return low;
  }
  return null;
}
const SERVICE = /\b(fantasy|betting|bets?|odds|picks|predictions?|parlay|sportsbook|how to watch|where to watch|tv schedule)\b/i;

/* ------------------------------------------------ to Line rows */
const base = (o) => ({ userId: "src:" + o.source, eventId: null, parentId: null, rootId: null, forkFromId: null, isAddon: false, expiresAt: null, username: null, school: "", verified: false,
  likes: 0, seals: 0, addons: 0, forks: 0, liked: false, saved: false, omg: 0, reposts: 0, views: 0, omgByMe: false, repostedByMe: false, quote: null, forkHandle: null, forkName: null, external: true, seeded: false });
const wholeSentences = (t) => sentences(decode(t)).filter((x) => /[.!?\u2026]["'\u201d\u2019)\]]*$/.test(x) && x.length <= LINE_LIMITS.text);
const endStop = (t) => (/[.!?\u2026]["'\u201d\u2019)\]]*$/.test(t) ? t : t + ".");
/**
 * A story with a photo that clears 8/10 is a photo Line: a caption of one sentence, 42 characters or fewer (the whole
 * headline or one whole clause of it), and the rest continues as lines (280 max each), exactly like a long post with a
 * photo in the composer (splitIntoLines). Only the source's own headline and complete summary sentences are used.
 * Without a passing photo it is a text-only Line (headline + whole sentences, 280 max). Returns { line } or { skip }.
 */
export function storyLine(n, world, { name, source, avatar }) {
  if (!n.headline || !n.publishedAt) return { skip: "no headline or date" };
  const ed = editorialProblem(n); if (ed) return { skip: ed };
  if (world === "sport-trending" && SERVICE.test(n.headline)) return { skip: "betting / fantasy service piece, not a moment" };
  const q = n.image ? photoScore(n.image) : { score: 0, pass: false, reasons: ["no photo"] };
  const common = { ...base({ source }), id: "w-" + world + "-" + n.id, world: "worlds:" + world, createdAt: n.publishedAt, name, avatarUrl: avatar || null, permalink: n.url,
    worlds: { world, kind: "story", source: name, sourceUrl: n.url, headline: n.headline, league: n.leagueLabel || null, tag: n.tag || null, region: n.region || null, photoScore: q.score, photoReasons: q.reasons, credit: n.image && n.image.credit ? n.image.credit : null, lines: [] } };
  const head = decode(n.headline).replace(/\s+/g, " ").trim();
  const summary = wholeSentences(n.summary).filter((x) => x.toLowerCase() !== head.toLowerCase());
  if (q.pass) {
    const clean = captionFor(head);
    let caption, rest;
    if (clean) { caption = clean; rest = (clean === head.replace(/[.!?\u2026]+$/, "").toLowerCase() ? "" : endStop(head) + " ") + summary.join(" "); }
    else {
      const all = splitIntoLines(endStop(head) + " " + summary.join(" "), true);
      const words = (all[0] || "").split(/\s+/).filter(Boolean), moved = [];
      // The caption never ends on a loose word ("... a 10-year plan for"): those words open the next line instead.
      // Nor on a word whose quote opens here and closes in the next line ('could be "completely').
      const openQuote = (w) => /^["\u201c\u2018']/.test(w) && !/["\u201d\u2019']$/.test(w.replace(/[,;:.]$/, ""));
      while (words.length > 3 && (LOOSE_END.has(words[words.length - 1].toLowerCase().replace(/[,;:]$/, "")) || openQuote(words[words.length - 1]))) moved.unshift(words.pop());
      caption = words.length ? words.join(" ").replace(/[,;:]$/, "").toLowerCase() : null;
      // An abbreviation's dots are not a sentence end ("states sue a.i."): such a cut, or one under three words, isn't a caption.
      if (caption && (caption.split(/\s+/).length < 3 || /\b[a-z]\.[a-z]\.$/.test(caption) || LOOSE_END.has(caption.split(/\s+/).pop()))) caption = null;
      rest = [moved.join(" "), ...all.slice(1)].filter(Boolean).join(" ");
    }
    if (caption && mediaCaptionOk(caption)) {
      const lines = rest.trim() ? splitIntoLines(rest.trim(), false).slice(0, 2) : [];
      // card = the Ladder's media-first flush card (is-seed): photo on top, 12.75px corners, then name, caption, lines, icons.
      const card = { kind: "news", title: head, startsAt: null, endsAt: null, place: null, city: null, sourceUrl: n.url, actions: [], reserveUrl: null, reserveAlt: [], imageCredit: { label: "photo via " + name, url: n.url }, video: null, igPosts: [], tapinId: "", roomId: "" };
      return { line: { ...common, body: caption, imageUrl: n.image.url, card, worlds: { ...common.worlds, lines, wrapped: !clean } } };
    }
  }
  const text = textLine(head, summary.join(" "));
  if (!text) return { skip: "headline over 280 characters" };
  return { line: { ...common, body: text, imageUrl: null }, photoRejected: n.image ? (q.pass ? ["caption can't be one sentence of 42 characters"] : q.reasons) : null };
}
export function recapLine(g) {
  if (!g.recap || g.state !== "post") return null;
  const text = textLine(g.recap.short || g.recap.text, g.recap.short ? g.recap.text : "");
  if (!text) return null;
  return { ...base({ source: "espn" }), id: "w-sports-recap-" + g.id, world: "worlds:sports", createdAt: g.startsAt, name: "espn", avatarUrl: SOURCE_AVATAR.espn, permalink: g.url, body: text, imageUrl: null,
    worlds: { world: "sports", kind: "recap", source: "espn", sourceUrl: g.url, league: g.leagueLabel, gameId: g.id } };
}

/* ------------------------------------------------ world builders (pure: input = parsed source data) */
const fresh = (x, now, hours) => { const t = Date.parse(x.publishedAt || x.createdAt || ""); return Number.isFinite(t) && now - t <= hours * H && t <= now + H; };
const newest = (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
/** One per source in turn, newest first inside each, so no single source or league takes over the top. */
export function interleave(lines, key) {
  const groups = new Map(); for (const l of lines) { const k = key(l); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
  const qs = [...groups.values()].map((g) => g.sort(newest)).sort((a, b) => newest(a[0], b[0]));
  const out = []; while (qs.some((q) => q.length)) for (const q of qs) if (q.length) out.push(q.shift());
  return out;
}
/** Media first: photo, then text, alternating (two photos per text while photos last), each half already mixed by source. */
export function mediaFirst(lines) {
  const ph = lines.filter((l) => l.imageUrl), tx = lines.filter((l) => !l.imageUrl), out = [];
  while (ph.length || tx.length) { if (ph.length) out.push(ph.shift()); if (ph.length) out.push(ph.shift()); if (tx.length) out.push(tx.shift()); }
  return out;
}
const gameOrder = { in: 0, post: 1, pre: 2 };
export function buildSports(espn, now = Date.now()) {
  const games = espn.games.filter((g) => (g.state === "in") || (g.state === "post" && now - Date.parse(g.startsAt) <= 40 * H) || (g.state === "pre" && Date.parse(g.startsAt) - now <= 36 * H && Date.parse(g.startsAt) > now - 6 * H));
  games.sort((a, b) => gameOrder[a.state] - gameOrder[b.state] || (a.state === "pre" ? Date.parse(a.startsAt) - Date.parse(b.startsAt) : Date.parse(b.startsAt) - Date.parse(a.startsAt)));
  const live = new Set(games.map((g) => g.id));
  const players = rankPlayers(espn.players.filter((p) => live.has(p.gameId)), 12);
  const recaps = interleave(games.map(recapLine).filter(Boolean), (l) => l.worlds.league).slice(0, 24);
  return { scores: games.slice(0, 40), players, lines: recaps };
}
export function buildTrending(espn, now = Date.now()) {
  const pool = espn.news.filter((n) => (n.type === "Story" || n.type === "HeadlineNews") && fresh(n, now, 48));
  const lines = [], rejected = [];
  const seen = new Set();
  for (const n of pool) {
    const key = n.headline.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); if (seen.has(key) || seen.has(n.url)) continue; seen.add(key); seen.add(n.url);
    const r = storyLine(n, "sport-trending", { name: "espn", source: "espn", avatar: SOURCE_AVATAR.espn });
    if (r.line && !lines.some((x) => x.body === r.line.body)) { r.line.worlds.league = n.leagueLabel; lines.push(r.line); }
    if (r.skip || r.photoRejected) rejected.push({ id: n.id, headline: n.headline, why: r.skip || r.photoRejected, ranAsText: Boolean(r.line) });
  }
  return { players: trendingPlayers(espn.news, now, 10), lines: mediaFirst(interleave(lines, (l) => l.worlds.league)).slice(0, 30), rejected };
}
function rssWorld(world, items, now, hours) {
  const lines = [], rejected = [];
  for (const n of items.filter((x) => x.world === world && fresh(x, now, hours))) {
    const r = storyLine(n, world, { name: n.sourceName, source: n.source, avatar: SOURCE_AVATAR[n.source] });
    if (r.line && !lines.some((x) => x.body === r.line.body || x.permalink === r.line.permalink)) lines.push(r.line);
    if (r.skip || r.photoRejected) rejected.push({ id: n.id, source: n.source, headline: n.headline, why: r.skip || r.photoRejected, ranAsText: Boolean(r.line) });
  }
  return { lines, rejected };
}
export function buildGossip(rss, now = Date.now()) {
  const { lines, rejected } = rssWorld("gossip", rss, now, 72);
  return { lines: mediaFirst(interleave(lines, (l) => l.userId)).slice(0, 30), rejected };
}
export const REGIONS = Object.freeze(["world", "us", "uk", "europe", "asia", "africa", "australia", "canada"]);
/**
 * Explore: world events and campus news from every region. One region at a time in turn (world, then each campus region,
 * newest region first), photos first inside each region, and inside a region one newsroom at a time, so the first screens
 * show several continents instead of one busy newsroom.
 */
export function buildExplore(rss, now = Date.now()) {
  const { lines, rejected } = rssWorld("explore", rss, now, 7 * 24);
  const byRegion = new Map();
  for (const l of lines) { const r = l.worlds.region || (l.worlds.tag === "world" ? "world" : "us"); if (!byRegion.has(r)) byRegion.set(r, []); byRegion.get(r).push(l); }
  const qs = [...byRegion.entries()].map(([r, ls]) => [r, mediaFirst(interleave(ls, (l) => l.userId))]);
  qs.sort((a, b) => (a[0] === "world" ? -1 : b[0] === "world" ? 1 : newest(a[1][0], b[1][0])));
  const out = []; while (qs.some(([, q]) => q.length)) for (const [, q] of qs) if (q.length) out.push(q.shift());
  return { lines: out.slice(0, 48), rejected };
}

/* ------------------------------------------------ Business: jobs, startup opportunities, news */
export const JOB_CATS = Object.freeze(["design", "architecture", "engineering", "fashion"]);
/**
 * Employers' own public job boards (no keys). Each board says which of Jesse's four fields it can supply; a role only
 * counts when its title says so (ROLE below). Picked for reach: studios and firms in the US, UK, Europe, India, Nigeria,
 * the Gulf, Canada and Australia.
 */
export const JOB_BOARDS = Object.freeze([
  { ats: "greenhouse", slug: "figma", company: "Figma", cats: ["design"] },
  { ats: "greenhouse", slug: "ideo", company: "IDEO", cats: ["design"] },
  { ats: "greenhouse", slug: "airbnb", company: "Airbnb", cats: ["design"] },
  { ats: "greenhouse", slug: "duolingo", company: "Duolingo", cats: ["design"] },
  { ats: "greenhouse", slug: "pinterest", company: "Pinterest", cats: ["design"] },
  { ats: "greenhouse", slug: "squarespace", company: "Squarespace", cats: ["design"] },
  { ats: "greenhouse", slug: "sumup", company: "SumUp", cats: ["design", "engineering"] },
  { ats: "greenhouse", slug: "cannondesign", company: "CannonDesign", cats: ["architecture"] },
  { ats: "greenhouse", slug: "dlrgroup", company: "DLR Group", cats: ["architecture"] },
  { ats: "greenhouse", slug: "brph", company: "BRPH", cats: ["architecture"] },
  { ats: "lever", slug: "waremalcomb", company: "Ware Malcomb", cats: ["architecture"] },
  { ats: "greenhouse", slug: "monzo", company: "Monzo", cats: ["engineering"] },
  { ats: "greenhouse", slug: "moniepoint", company: "Moniepoint", cats: ["engineering"] },
  { ats: "greenhouse", slug: "careem", company: "Careem", cats: ["engineering"] },
  { ats: "greenhouse", slug: "n26", company: "N26", cats: ["engineering"] },
  { ats: "greenhouse", slug: "celonis", company: "Celonis", cats: ["engineering"] },
  { ats: "greenhouse", slug: "jumia", company: "Jumia", cats: ["engineering"] },
  { ats: "greenhouse", slug: "stripe", company: "Stripe", cats: ["engineering"] },
  { ats: "lever", slug: "palantir", company: "Palantir", cats: ["engineering"] },
  { ats: "greenhouse", slug: "wolt", company: "Wolt", cats: ["engineering"] },
  { ats: "greenhouse", slug: "hellofresh", company: "HelloFresh", cats: ["engineering"] },
  { ats: "greenhouse", slug: "glossier", company: "Glossier", cats: ["fashion"] },
  { ats: "greenhouse", slug: "reformation", company: "Reformation", cats: ["fashion"] },
  { ats: "greenhouse", slug: "everlane", company: "Everlane", cats: ["fashion"] },
  { ats: "greenhouse", slug: "onrunning", company: "On", cats: ["fashion"] },
  { ats: "greenhouse", slug: "gymshark", company: "Gymshark", cats: ["fashion"] },
  { ats: "greenhouse", slug: "mejuri", company: "Mejuri", cats: ["fashion"] },
  { ats: "greenhouse", slug: "aloyoga", company: "Alo", cats: ["fashion"] },
  { ats: "greenhouse", slug: "aimeleondore", company: "Aimé Leon Dore", cats: ["fashion"] },
  { ats: "lever", slug: "farfetch", company: "Farfetch", cats: ["fashion"] },
]);
export const COROFLOT = "https://www.coroflot.com/jobs/rss";
const ROLE = {
  design: /\b(designer|design (lead|director|manager|researcher|systems?|intern)|ux|ui|user experience|product design|brand design|visual design|creative director|art director|illustrator|motion design|industrial design|content design)\b/i,
  architecture: /\b(architect|architectural|architecture|interior design(er)?|urban design(er)?|planner|bim|landscape architect|project designer|design intern)\b/i,
  engineering: /\b(engineer|engineering)\b/i,
  fashion: /\b(designer|design|merchandis\w*|product develop\w*|textile|pattern ?maker|technical design|creative|brand|buyer|sourcing|footwear|apparel|copywriter|photographer|art director)\b/i,
};
/** Store-floor, warehouse and sales roles are real jobs, but not the design / architecture / engineering / fashion work Jesse asked for. */
const NOT_ROLE = {
  design: /\b(engineer|account|sales|recruit\w*|counsel|finance)\b/i,
  architecture: /\b(account\w*|payroll|marketing|recruit\w*|it |solutions architect|software|cloud|data)\b/i,
  engineering: /\b(sales engineer|solutions? engineer|pre-sales|support engineer|recruit\w*|manager, recruiting)\b/i,
  fashion: /\b(store|retail|boutique|visual merchandising|talent|recruit\w*|warehouse|distribution|fulfil\w*|cashier|stock|sales associate|key ?holder|part[- ]time|seasonal|3ic|2ic|assistant manager|guide|educator|showroom|wholesale account|engineer|data|finance|legal)\b/i,
};
export function roleCat(title, cats) {
  for (const c of cats) if (ROLE[c].test(title) && !NOT_ROLE[c].test(title)) return c;
  return null;
}
/** "San Francisco, CA • New York, NY • United States" -> "San Francisco, CA +2". */
export function shortPlace(p) {
  const parts = decode(p).split(/\s*(?:[;•|]|\s\/\s)\s*/).map((x) => x.trim().replace(/^[,\s]+|[,\s]+$/g, "")).filter((x) => x && !/^(n\/a|tbd|various)$/i.test(x));
  if (!parts.length) return null;
  return parts[0] + (parts.length > 1 ? " +" + (parts.length - 1) : "");
}
const job = (o) => ({ id: o.id, category: o.category, title: decode(o.title).replace(/\s+/g, " ").trim(), company: o.company, place: o.place ? shortPlace(o.place) : null, remote: /\bremote\b/i.test(o.place || "") || o.remote === true, url: o.url, source: o.source, postedAt: o.postedAt || null });
export function parseGreenhouse(json, board) {
  const out = [];
  for (const j of (json && json.jobs) || []) {
    // The employer's own listing. A few boards still publish http:// careers links; their sites answer on https (checked Dec 17 2026).
    const url = /^https?:\/\/[^\s]+$/.test(j.absolute_url || "") ? j.absolute_url.replace(/^http:/, "https:") : null; if (!url) continue;
    const category = roleCat(j.title || "", board.cats); if (!category) continue;
    out.push(job({ id: "gh-" + board.slug + "-" + j.id, category, title: j.title, company: board.company, place: (j.location && j.location.name) || "", url, source: "greenhouse", postedAt: iso(j.first_published || j.updated_at) }));
  }
  return out;
}
export function parseLever(json, board) {
  const out = [];
  for (const j of Array.isArray(json) ? json : []) {
    const url = j.hostedUrl; if (!url || !/^https:\/\/jobs\.lever\.co\//.test(url)) continue;
    const category = roleCat(j.text || "", board.cats); if (!category) continue;
    const c = j.categories || {};
    out.push(job({ id: "lever-" + board.slug + "-" + j.id, category, title: j.text, company: board.company, place: (c.allLocations && c.allLocations.join(" • ")) || c.location || "", remote: j.workplaceType === "remote", url, source: "lever", postedAt: Number.isFinite(j.createdAt) ? new Date(j.createdAt).toISOString() : null }));
  }
  return out;
}
const ACADEMIC = /\b(university|college|school of|institute of|professor|faculty|dean|lecturer|instructor|tenure)\b/i;
/** Coroflot design jobs: "<Company> is seeking a(n) <Role>", location in the description. */
export function parseCoroflot(xml) {
  const out = [];
  for (const it of String(xml || "").match(/<item[\s>][\s\S]*?<\/item>/g) || []) {
    const tag = (n) => { const m = new RegExp("<" + n + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + n + ">").exec(it); return m ? decode(m[1]) : ""; };
    const m = /^(.+?) is seeking (?:an? )?(.+)$/i.exec(tag("title")); const url = tag("link");
    if (!m || !/^https:\/\/www\.coroflot\.com\/design-jobs\//.test(url)) continue;
    // Teaching posts at universities are real, but Jesse asked for design work in the field; those stay out of the strip.
    if (ACADEMIC.test(m[1]) || ACADEMIC.test(m[2])) continue;
    const category = roleCat(m[2], ["architecture", "design"]); if (!category) continue;
    out.push(job({ id: "coroflot-" + hash(url), category, title: m[2], company: m[1].trim(), place: tag("description"), url, source: "coroflot", postedAt: iso(tag("pubDate")) }));
  }
  return out;
}
/**
 * The jobs strip: fresh roles only (posted or updated in the last 60 days), at most 3 per employer, employers taken in
 * turn inside each field and the four fields in turn, so a scroll shows every field and many cities.
 */
export function pickJobs(jobs, now = Date.now(), max = 48) {
  const seen = new Set(), byCat = new Map(JOB_CATS.map((c) => [c, new Map()]));
  for (const j of jobs) {
    const t = Date.parse(j.postedAt || ""); if (!Number.isFinite(t) || now - t > 60 * 24 * H || t > now + H) continue;
    const k = (j.company + "|" + j.title + "|" + j.place).toLowerCase(); if (seen.has(k) || seen.has(j.url)) continue; seen.add(k); seen.add(j.url);
    const m = byCat.get(j.category); if (!m) continue;
    if (!m.has(j.company)) m.set(j.company, []); m.get(j.company).push(j);
  }
  const cats = JOB_CATS.map((c) => {
    const qs = [...byCat.get(c).values()].map((q) => q.sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt)).slice(0, 3)).sort((a, b) => Date.parse(b[0].postedAt) - Date.parse(a[0].postedAt));
    const o = []; while (qs.some((q) => q.length)) for (const q of qs) if (q.length) o.push(q.shift());
    return o.slice(0, Math.ceil(max / JOB_CATS.length));
  });
  const out = []; while (cats.some((q) => q.length)) for (const q of cats) if (q.length) out.push(q.shift());
  return out.slice(0, max);
}
/**
 * Startup programs still open: deadline in the future (or rolling / a future start), checked against the official page by
 * the sync script within the last 45 days. An older check doesn't count: the program might have changed since.
 */
export const OPP_MAX_AGE = 45 * 24 * H;
export function openOpps(opps, now = Date.now()) {
  return (opps || []).filter((o) => o && o.url && o.verifiedAt && now - Date.parse(o.verifiedAt) <= OPP_MAX_AGE && (!o.deadline || Date.parse(o.deadline) > now) && (!o.closesBy || Date.parse(o.closesBy) > now));
}
export function buildBusiness(data, now = Date.now()) {
  const { lines, rejected } = rssWorld("business", data.rss || [], now, 72);
  return { jobs: pickJobs(data.jobs || [], now), opps: openOpps(data.opps || [], now), lines: mediaFirst(interleave(lines, (l) => l.userId)).slice(0, 40), rejected };
}
export function buildWorld(world, data, now = Date.now()) {
  const b = world === "sports" ? buildSports(data.espn, now) : world === "sport-trending" ? buildTrending(data.espn, now) : world === "gossip" ? buildGossip(data.rss, now) : world === "business" ? buildBusiness(data, now) : world === "explore" ? buildExplore(data.rss, now) : null;
  if (!b) return null;
  const out = b.lines.filter((l) => editorRejected(l));
  return { ...b, lines: b.lines.filter((l) => !editorRejected(l)), rejected: [...(b.rejected || []), ...out.map((l) => ({ id: l.id, headline: (l.worlds && l.worlds.headline) || l.body, why: ["editor: " + (EDITOR_REJECT.ids[l.id] || EDITOR_REJECT.images[l.imageUrl.split("?")[0]])] }))] };
}

/* ------------------------------------------------ fetching (Worker + sync script share this) */
async function getText(fetchFn, url, timeoutMs = 6000) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchFn(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: ctl ? ctl.signal : undefined, cf: { cacheTtl: url.includes("/scoreboard") ? 30 : 300 } });
    if (!r.ok) return null;
    return await r.text();
  } catch { return null; } finally { if (t) clearTimeout(t); }
}
/** Pull everything one world needs. ok=false when every source of that world failed. */
export async function fetchSources(world, fetchFn) {
  const sourcesUsed = [];
  if (world === "sports" || world === "sport-trending") {
    const want = world === "sports" ? "scoreboard" : "news";
    const res = await Promise.all(LEAGUES.map(async (lg) => { const url = ESPN + lg.path + "/" + want + (want === "news" ? "?limit=25" : ""); const t = await getText(fetchFn, url); if (t) sourcesUsed.push(url); try { return t ? [lg, JSON.parse(t)] : null; } catch { return null; } }));
    const games = [], players = [], news = [];
    for (const r of res) { if (!r) continue; const [lg, j] = r; if (want === "scoreboard") { const g = parseScoreboard(j, lg); games.push(...g); players.push(...playersFrom(j, lg, g)); } else news.push(...parseEspnNews(j, lg)); }
    return { ok: sourcesUsed.length > 0, sourcesUsed, data: { espn: { games, players, news } } };
  }
  const feeds = RSS.filter((s) => s.world === world);
  const res = await Promise.all(feeds.map(async (s) => { const t = await getText(fetchFn, s.url); if (t) sourcesUsed.push(s.url); return t ? parseRss(t, s) : []; }));
  if (world !== "business") return { ok: sourcesUsed.length > 0, sourcesUsed, data: { rss: res.flat() } };
  // Business also reads each employer's own job board and Coroflot's design jobs.
  const boards = await Promise.all(JOB_BOARDS.map(async (b) => {
    const url = b.ats === "lever" ? "https://api.lever.co/v0/postings/" + b.slug + "?mode=json" : "https://boards-api.greenhouse.io/v1/boards/" + b.slug + "/jobs";
    const t = await getText(fetchFn, url, 8000); if (!t) return [];
    try { const j = JSON.parse(t); const got = b.ats === "lever" ? parseLever(j, b) : parseGreenhouse(j, b); sourcesUsed.push(url); return got; } catch { return []; }
  }));
  const coro = await getText(fetchFn, COROFLOT); if (coro) sourcesUsed.push(COROFLOT);
  return { ok: sourcesUsed.length > 0, sourcesUsed, data: { rss: res.flat(), jobs: [...boards.flat(), ...(coro ? parseCoroflot(coro) : [])] } };
}
/** Trending players' headshots are built from ESPN's id scheme, so each is checked once (HEAD); a missing one shows the grey placeholder. */
const headOk = new Map();
export async function verifyHeadshots(players, fetchFn) {
  return Promise.all(players.map(async (p) => {
    if (!p.headshot || !p.stories) return p;
    if (!headOk.has(p.headshot)) { let ok = false; try { const r = await fetchFn(p.headshot, { method: "HEAD", headers: { "user-agent": "Mozilla/5.0" } }); ok = r.ok; } catch { ok = false; } headOk.set(p.headshot, ok); }
    return headOk.get(p.headshot) ? p : { ...p, headshot: null };
  }));
}
const memo = new Map();
const TTL = { sports: 60e3, "sport-trending": 5 * 60e3, gossip: 10 * 60e3, business: 15 * 60e3, explore: 15 * 60e3 };
/**
 * GET /api/line/worlds/feed?world=... : live when the sources answer (cached 1 min for scores, 5-15 min for news),
 * otherwise the verified snapshot, labelled with when it was fetched. Never an empty made-up world.
 */
export async function worldFeed(world, { fetchFn = fetch, snapshot = null, now = Date.now(), live = true } = {}) {
  if (!WORLDS.includes(world)) return { error: "Unknown world" };
  const hit = memo.get(world);
  if (hit && now - hit.at < TTL[world]) return hit.value;
  let value = null;
  if (live) {
    const src = await fetchSources(world, fetchFn);
    if (src.ok) {
      // Startup programs are verified against their official pages by the sync script; the Worker only drops closed ones.
      if (world === "business") src.data.opps = (snapshot && snapshot.worlds && snapshot.worlds.business && snapshot.worlds.business.opps) || [];
      const built = buildWorld(world, src.data, now);
      if (world === "sport-trending") built.players = await verifyHeadshots(built.players, fetchFn);
      const enough = world === "sports" ? built.scores.length > 0 : world === "business" ? built.lines.length > 0 && built.jobs.length > 0 : built.lines.length > 0;
      if (enough) value = { world, live: true, fetchedAt: new Date(now).toISOString(), sources: src.sourcesUsed, ...strip(built) };
    }
  }
  if (!value && snapshot && snapshot.worlds && snapshot.worlds[world]) { const sw = snapshot.worlds[world]; value = { world, live: false, fetchedAt: snapshot.fetchedAt, sources: sw.sources || [], ...strip({ ...sw, opps: openOpps(sw.opps, now) }) }; }
  if (!value) value = { world, live: false, fetchedAt: null, sources: [], scores: [], players: [], lines: [], jobs: [], opps: [], unavailable: true };
  memo.set(world, { at: now, value });
  return value;
}
const strip = (b) => ({ scores: b.scores || [], players: b.players || [], lines: b.lines || [], jobs: b.jobs || [], opps: b.opps || [] });
export function _resetWorldsCache() { memo.clear(); }
