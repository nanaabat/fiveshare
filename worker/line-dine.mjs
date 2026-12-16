/**
 * Dine -> Line. Turns what the Dine tab already pulls into Line posts, so the Ladder runs on the same data.
 *
 * Input is Dine's own output, nothing re-fetched from the sources:
 *   public/data/v1/feed.json         school + city calendar events (scripts/bake-feed.ts), with photo keys under /media/fs/{p,h}/
 *   public/data/v1/campus-news.json  campus news (scripts/fetch-campus-news.mjs)
 *
 * Mapping (config/line-dine.json holds the windows and caps):
 *   upcoming event (timed, within windowDays, reads as something to go to)  -> event card: Tap In + Go together chain (tapinId = the Dine event id, so taps match Dine)
 *   event that ended in the last recapDays, with its own photo              -> recap card (love, bring a friend, lines)
 *   standing food / drink spot on a city calendar (runs > maxRunDays)       -> photo post with the outing row (join a day, bring a friend)
 *   campus news with a photo                                                 -> photo post
 *   campus news without a photo                                              -> text post (title + whole sentences of the summary, 280 max)
 * Photo / video posts carry one sentence of 42 characters or fewer (the source's own title, trimmed at a whole phrase).
 * Anything longer continues as lines (280 max each), made only of the source's own complete sentences. Nothing is invented.
 * Every post is credited to its real source: the school, the venue's own Instagram when Dine has it, or the calendar that listed it.
 */
import cfgFile from "../config/line-dine.json" with { type: "json" };
import { LINE_LIMITS, mediaCaptionOk, sentences } from "./line-rules.mjs";
import { sourceById } from "./line-sources.mjs";
import { curateLadder } from "./line-curate.mjs";
import { seedRow } from "./line-seed.mjs";

export const DINE_PREFIX = "seed-dine-";
/** Bump when the mapping changes, so the Worker's edge-cached mapped list is rebuilt right after a deploy. */
export const DINE_MAP_VERSION = 2;
const DAY = 864e5;
const SNIPPET_CUT = 110; // bake-feed.ts keeps description.slice(0, 110)

export const decode = (s) => String(s || "")
  .replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|&#8217;/g, "\u2019").replace(/&lsquo;|&#8216;/g, "\u2018").replace(/&quot;|&ldquo;|&rdquo;|&#8220;|&#8221;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;|&#160;/g, " ").replace(/&ndash;|&#8211;/g, "\u2013").replace(/&mdash;|&#8212;/g, "\u2014").replace(/&hellip;|&#8230;/g, "\u2026")
  .replace(/\s+/g, " ").trim();
const norm = (s) => decode(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* Same go-out rules the Dine curation uses (src/fs/dine/curate.ts on dine-feed), copied read-only. */
export const BAD = /seminar|defen[cs]e|application|\bapply\b|training|webinar|info(?:rmation)? session|deadline|exam|final|lecture|colloquium|workshop|orientation|office hours|virtual|zoom|committee|meeting|tabling|symposium|admission|grades|registration|closed|closure|advising|research|policy|career|faculty|staff|online|study break|cohort|retreat|panel|fitness|yoga|zumba|cardio|sculpt|rehearsal|audition|food drive|donation|test exhibition|class\b|tour\b|volunteer|bodyweight|grant|professor|study finds|scientists?|nih\b|capstone|thesis|grading|vigil|memorial|remembrance|mass\b|prayer|fellowship|\bdrive\b|learners|beginners|conversation|language|design night|\bgpa\b|academic|alumni/i;
export const KINDS = [
  ["music", /concert|live music|jazz|a cappella|acapella|choir|chorale|orchestra|symphony|recital|carol|\bband\b|\bdj\b|karaoke|open mic|ensemble|sounds of|hell.s kitchen/i, 3],
  ["food", /tasting|wine|beer|cocktail|brunch|dinner|supper|cocoa|cider|market|pop-?up|chocolate|\bsip\b|feast|pizza|taco|ramen|bake|oysters?|restaurant|fare\b|eats\b|caf[eé]\b|lounge|\btea\b/i, 3.2],
  ["party", /party|mixer|\bsocial\b|gala|\bball\b|\bnight\b|rave|drag|gathering|game night|trivia|bingo|bash|holiday gathering/i, 3],
  ["stage", /theat(?:er|re)|musical|comedy|stand-?up|improv|ballet|nutcracker|dance|\bshow\b|showcase|performance|opera|cabaret|christmas carol/i, 2.6],
  ["fest", /festival|lights|lantern|wonderland|wonderlights|winter|holiday|skating|tree lighting|menorah|ornament|snow/i, 2.6],
  ["film", /\bfilm\b|movie|screening|cinema/i, 2],
];
const NEWS_GO = /basketball|football|hockey|soccer|heisman|\bbowl\b|new eats|restaurant|\bopens?\b|opening|concert|festival|premiere|on stage|\bshow\b|musical|exhibit/i;
const GAME = /basketball|football|hockey|bowl\b|\bvs\.?\s/i;

export function kindOf(e) {
  if ((e.tags || []).some((t) => /^(sports|basketball)$/i.test(t)) || (GAME.test(decode(e.title)) && /\bvs\.?\b|\bat\b/i.test(decode(e.title)))) return { kind: "game", weight: 3.1 };
  const hay = decode(e.title) + " " + decode(e.category || "");
  for (const [kind, re, weight] of KINDS) if (re.test(hay)) return { kind, weight };
  return null;
}

/* ------------------------------------------------ text: captions and lines, from the source's own words */
const DANGLING = new Set(["a", "an", "the", "at", "of", "and", "&", "for", "with", "in", "on", "to", "from", "by", "vs", "vs.", "featuring", "feat.", "ft.", "+", "-", "\u2013", "\u2014", "|", "/", "or", "your", "our", "its", "into", "presents", "present", "presenting", "hosts", "featuring"]);
const tidyEnd = (s) => s.replace(/[\s,;:|/\u2013\u2014-]+$/g, "").trim();
function trimWords(text, max) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  for (const w of words) { if ((out.concat(w).join(" ")).length > max) break; out.push(w); }
  while (out.length && (DANGLING.has(out[out.length - 1].toLowerCase()) || /^[^a-z0-9]+$/i.test(out[out.length - 1]))) out.pop();
  return tidyEnd(out.join(" "));
}

/* A title may only be cut where a new phrase starts ("... live at luigi's", "... with the band"), never mid-name ("holiday toy" from "holiday toy drive"). */
const PHRASE_START = new Set(["at", "in", "on", "with", "for", "featuring", "feat.", "ft.", "presented", "presents", "hosted", "by", "from", "during", "\u2013", "\u2014", "-", "|", "/", "x"]);
function cutAtPhrase(text, max) {
  const words = text.split(/\s+/).filter(Boolean);
  let best = null;
  for (let i = 1; i < words.length; i += 1) {
    const head = tidyEnd(words.slice(0, i).join(" "));
    if (head.length > max) break;
    if (PHRASE_START.has(words[i].toLowerCase()) || /[,;:]$/.test(words[i - 1])) best = head;
  }
  if (!best) return null;
  return trimWords(best, max) || null;
}

/** One sentence, 42 characters or fewer, lowercase: the source's title, cut at a whole phrase (parenthetical, " | ", " - ", ": ") or whole words. */
export function dineCaption(title, max = LINE_LIMITS.media) {
  let t = decode(title);
  if (!t) return null;
  t = t.replace(/\*[^*]*\*/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  t = (sentences(t)[0] || t).replace(/[.!?\u2026]+$/, "").trim();
  const noParen = t.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const cands = [t, noParen];
  for (const sep of [" | ", " \u2014 ", " \u2013 ", " - ", ": "]) {
    if (noParen.includes(sep)) cands.push(noParen.split(sep)[0].trim());
  }
  const endsLoose = (c) => DANGLING.has(c.split(/\s+/).pop().toLowerCase());
  let pick = cands.map(tidyEnd).find((c) => c.length >= 4 && c.length <= max && !endsLoose(c));
  if (!pick) pick = cutAtPhrase(noParen, max);
  if (!pick) return null;
  pick = tidyEnd(pick).toLowerCase();
  if (pick.length < 4 || !mediaCaptionOk(pick)) return null;
  return pick;
}

/** Whole sentences of a Dine snippet. bake-feed cuts descriptions at 110 characters, so a cut-off last sentence is dropped, never finished. */
export function completeSentences(snippet, cutAt = SNIPPET_CUT) {
  const raw = decode(snippet);
  if (!raw) return [];
  let ss = [];
  for (const s of sentences(raw)) {
    // "Jeffrey W. Holmes" is one sentence: a single capital initial never ends one.
    if (ss.length && /(?:^|\s)[A-Z]\.$/.test(ss[ss.length - 1])) ss[ss.length - 1] += " " + s;
    else ss.push(s);
  }
  const cut = String(snippet || "").length >= cutAt;
  if (cut && ss.length && !/[.!?\u2026]["'\u201d\u2019)\]]*$/.test(ss[ss.length - 1])) ss = ss.slice(0, -1);
  return ss.filter((s) => s.length <= LINE_LIMITS.text);
}

/** Continuation lines (280 max each), packed from whole sentences; none that only repeat the title. */
export function dineLines(snippet, title = "", maxLines = 2, cutAt = SNIPPET_CUT) {
  const t = norm(title);
  const lines = [];
  let cur = "";
  for (const s of completeSentences(snippet, cutAt)) {
    if (t && norm(s) === t) continue;
    if (!cur) cur = s;
    else if ((cur + " " + s).length <= LINE_LIMITS.text) cur += " " + s;
    else { lines.push(cur); cur = s; }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

/** Text-only post: the headline, plus whole sentences of the summary while it fits in 280. */
export function dineText(title, summary = "") {
  let body = decode(title);
  if (body.length > LINE_LIMITS.text) body = trimWords(body, LINE_LIMITS.text);
  if (!body) return null;
  for (const s of completeSentences(summary, Infinity)) {
    if (norm(s) === norm(title)) continue;
    const next = body + (/[.!?\u2026]$/.test(body) ? " " : ". ") + s;
    if (next.length > LINE_LIMITS.text) break;
    body = next;
  }
  return body.length <= LINE_LIMITS.text ? body : null;
}

/* ------------------------------------------------ who posts it */
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const igProfile = (u) => { const m = /^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?$/.exec(String(u || "")); return m && !/^(p|reel|explore|accounts)$/i.test(m[1]) ? m[1].toLowerCase() : null; };

export function authorFor(e, schools, cfg = cfgFile) {
  const school = schools.get(e.school) || null;
  if (school && !school.city) {
    const src = sourceById(e.school);
    const ig = src?.ig || null;
    return { id: e.school, type: "school", name: decode(school.name).toLowerCase(), ig, avatar: (ig && cfg.avatars[ig]) || null, verified: true, claimed: false, adult: false };
  }
  const venueIg = igProfile(e.reg);
  if (venueIg) return { id: venueIg, type: "company", name: venueIg, ig: venueIg, avatar: cfg.avatars[venueIg] || null, verified: false, claimed: false, adult: false };
  const pub = cfg.publishers[hostOf(e.url)];
  if (pub) return { id: pub.id, type: "company", name: pub.name, ig: pub.ig || null, avatar: null, verified: false, claimed: false, adult: false };
  const name = school ? decode(school.name).replace(/\s*\(city\)\s*/i, "").toLowerCase() : e.school;
  return { id: e.school, type: "company", name, ig: null, avatar: null, verified: false, claimed: false, adult: false };
}

function newsAuthor(n, cfg = cfgFile) {
  const name = decode(n.source || n.schoolName || "campus news").toLowerCase();
  const src = n.schoolId ? sourceById(n.schoolId) : null;
  return { id: slug(n.source || n.schoolId || "news").slice(0, 40), type: "company", name, ig: null, avatar: null, verified: Boolean(src), claimed: false, adult: false };
}

/* ------------------------------------------------ the mapping */
const placeOf = (e, school) => {
  const parts = decode(e.location).split(" \u00b7 ").map((x) => x.trim()).filter(Boolean);
  const first = (parts[0] || "").replace(/\s*\(in [^)]*\)/i, "").replace(/\s+,/g, ",").trim();
  const town = school ? (school.city ? "" : school.town || "") : "";
  return [first, town].filter(Boolean).join(", ") || null;
};
const imgOf = (e) => (e.img ? "/media/fs/h/" + e.img + ".jpg" : null);

function eventPost(e, ctx, kind, mode) {
  const school = ctx.schools.get(e.school) || null;
  const author = authorFor(e, ctx.schools, ctx.cfg);
  const caption = dineCaption(e.title);
  if (!caption) return { skip: "title can't be cut to one sentence of 42 characters" };
  const title = decode(e.title);
  const lines = dineLines(e.snippet, title, ctx.cfg.caps.lines);
  const start = e.start, end = e.end || new Date(Date.parse(e.start) + 2 * 3600e3).toISOString();
  const expires = mode === "recap" ? new Date(Date.parse(end) + ctx.cfg.recapDays * DAY).toISOString()
    : mode === "special" ? end : new Date(Date.parse(end) + 3 * 3600e3).toISOString();
  const place = placeOf(e, school);
  const special = mode === "special";
  return {
    post: {
      id: DINE_PREFIX + e.id, source: author.id, author, kind: special ? "photos" : "event",
      seedKind: "dine-" + kind, category: "dine", eventId: e.id,
      caption, thread: lines, startsAt: special ? null : start, endsAt: special ? null : end,
      place, city: school ? slug(school.city ? school.short : school.town) : null,
      sourceUrl: e.url || e.reg || null, imageUrl: imgOf(e), image: null,
      postedAt: ctx.postedAt, expiresAt: expires,
      actions: special ? ["join"] : ["tapin"],
      dine: { from: "feed", eventId: e.id, school: e.school, mode, kind },
      cardExtra: {
        title, tapinId: e.id,
        imageCredit: { label: e.own ? "photo from " + author.name : "photo via " + (hostOf(e.url) || author.name), url: e.url || null },
        ...(special ? { together: { kind: "place", refId: e.id, label: "Go together" } } : { event: { name: title, venue: place, startsAt: start, endsAt: end, dateOnly: Boolean(e.allDay) }, together: { kind: "event", refId: e.id, label: "Go together" } }),
      },
    },
  };
}

function newsPost(n, ctx) {
  const author = newsAuthor(n, ctx.cfg);
  const hasImg = typeof n.image === "string" && /^https:\/\//.test(n.image);
  const base = { id: DINE_PREFIX + n.id, source: author.id, author, category: "dine", eventId: null, startsAt: null, endsAt: null, place: null, city: null,
    sourceUrl: n.url, image: null, postedAt: n.publishedAt, expiresAt: new Date(Date.parse(n.publishedAt) + ctx.cfg.newsDays * DAY).toISOString(), actions: [], dine: { from: "news", newsId: n.id, school: n.schoolId } };
  if (hasImg) {
    const caption = dineCaption(n.title);
    if (!caption) return { skip: "headline can't be cut to one sentence of 42 characters" };
    const rest = [decode(n.title), ...completeSentences(n.summary, Infinity)].join(" ");
    const lines = norm(caption) === norm(n.title) ? dineLines(n.summary, n.title, ctx.cfg.caps.lines, Infinity) : dineLines(rest, "", ctx.cfg.caps.lines, Infinity);
    return { post: { ...base, kind: "photos", seedKind: "dine-news", caption, thread: lines, imageUrl: n.image, cardExtra: { title: decode(n.title), tapinId: "ed:" + DINE_PREFIX + n.id, imageCredit: { label: "photo via " + author.name, url: n.url } } } };
  }
  const body = dineText(n.title, n.summary);
  if (!body) return { skip: "headline longer than 280 characters" };
  return { post: { ...base, kind: "text", seedKind: "dine-news", caption: body, thread: [], imageUrl: null, textOnly: true, cardExtra: {} } };
}

/** Rules the post must pass before it can go on Line. Returns the problem, or null. */
export function lineRuleProblem(post) {
  const media = Boolean(post.imageUrl || post.video);
  const cap = String(post.caption || "");
  if (!cap) return "empty caption";
  if (media && !mediaCaptionOk(cap)) return "photo caption must be one sentence of 42 characters or fewer";
  if (!media && cap.length > LINE_LIMITS.text) return "text post over 280 characters";
  if ((post.thread || []).some((l) => !l || l.length > LINE_LIMITS.text)) return "a line is over 280 characters";
  if (/\bthreads?\b/i.test(cap)) return "copy says thread";
  return null;
}

const similar = (a, b) => { const x = norm(a), y = norm(b); if (!x || !y) return false; if (x === y) return true; const [s, l] = x.length < y.length ? [x, y] : [y, x]; return s.length >= 14 && l.includes(s); };

/**
 * feed: Dine's feed.json. news: Dine's campus-news.json (optional). existing: posts already on Line ({ id, title, url }).
 * Returns { posts, skipped: [{ id, title, reason }], counts }.
 */
export function dinePostsFrom(feed, news, opts = {}) {
  const cfg = opts.config || cfgFile;
  const out = { posts: [], skipped: [], counts: {} };
  if (!cfg || cfg.enabled === false || !feed || !Array.isArray(feed.events)) return out;
  const now = opts.now ?? Date.now();
  const existing = opts.existing || [];
  const ctx = { cfg, schools: new Map((feed.schools || []).map((s) => [s.id, s])), postedAt: feed.generatedAt || new Date(now).toISOString() };
  const skip = (id, title, reason) => out.skipped.push({ id, title: decode(title).slice(0, 90), reason });
  const dupOfExisting = (title, url) => existing.find((x) => (url && x.url && x.url === url) || similar(x.title, title));

  const upcoming = [], recaps = [], specials = [];
  for (const e of feed.events) {
    const title = decode(e.title);
    const t0 = Date.parse(e.start), t1 = e.end ? Date.parse(e.end) : t0 + 2 * 3600e3;
    if (!Number.isFinite(t0)) { skip(e.id, title, "no start time"); continue; }
    if (!e.img) { skip(e.id, title, "no photo"); continue; }
    if (opts.imageExists && !opts.imageExists(e.img)) { skip(e.id, title, "broken image (photo file missing)"); continue; }
    if (!/^[a-z0-9-]{1,54}$/.test(e.id)) { skip(e.id, title, "id doesn't fit a Line id"); continue; }
    const k = kindOf(e) || (opts.pool ? { kind: "campus", weight: 1 } : null);
    const long = t1 - t0 > cfg.maxRunDays * DAY;
    const city = Boolean(ctx.schools.get(e.school)?.city);
    if (BAD.test(title)) { skip(e.id, title, "admin, academic or class listing"); continue; }
    if (long) {
      if (city && k && k.kind === "food" && t1 > now && t0 <= now + cfg.windowDays * DAY) specials.push({ e, k, score: k.weight + (e.own ? 1.5 : 0) });
      else skip(e.id, title, "standing listing (runs longer than " + cfg.maxRunDays + " days), not a food or drink spot");
      continue;
    }
    if (t1 <= now) {
      if (now - t1 > cfg.recapDays * DAY) skip(e.id, title, "already happened (more than " + cfg.recapDays + " days ago)");
      else if (!e.own) skip(e.id, title, "already happened, and the photo isn't the event's own (no recap without real photos)");
      else if (!k || !["music", "stage", "game"].includes(k.kind) || e.allDay) skip(e.id, title, "already happened, and not a show, concert or game people go to");
      else recaps.push({ e, k, score: k.weight + (now - t1 < DAY ? 1 : 0) });
      continue;
    }
    if (e.allDay && !opts.pool) { skip(e.id, title, "all-day listing, no start time"); continue; }
    if (!k) { skip(e.id, title, "doesn't read as something to go to (no music, food, social, stage, seasonal, film or game signal)"); continue; }
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(new Date(t0))) % 24;
    const days = (t0 - now) / DAY;
    upcoming.push({ e, k, days, score: k.weight - (e.allDay ? 0.8 : 0) + (e.own ? 1.5 : 0) + (hour >= 17 ? 0.5 : 0) - days * 0.12 });
  }

  let window = cfg.windowDays;
  if (upcoming.filter((x) => x.days <= window).length < cfg.minUpcoming) window = cfg.widenDays;
  for (const x of upcoming) if (x.days > window) skip(x.e.id, x.e.title, "more than " + window + " days out");

  const seenTitle = new Set(), seenImg = new Map();
  const pickFrom = (list, cap, mode) => {
    const seenVenue = new Set(), perSchool = new Map();
    let games = 0;
    const picked = [];
    for (const x of list.sort((a, b) => b.score - a.score)) {
      const e = x.e, title = decode(e.title);
      const city = Boolean(ctx.schools.get(e.school)?.city);
      const tk = norm(title), venue = norm(e.location || "") + "|" + e.school;
      const dup = dupOfExisting(title, e.url);
      if (dup) { skip(e.id, title, "duplicate of the Line card " + dup.id); continue; }
      if (seenTitle.has(tk) || (seenImg.get(e.img) || 0) >= (opts.pool ? (opts.photoReuse ?? 3) : 1)) { skip(e.id, title, "duplicate (same title or same photo as another Dine pick)"); continue; }
      if (!opts.pool && mode === "event" && e.location && seenVenue.has(venue)) { skip(e.id, title, "same venue as another pick"); continue; }
      const n = perSchool.get(e.school) || 0;
      if (!opts.pool && n >= (city ? cfg.caps.perCity : cfg.caps.perSchool)) { skip(e.id, title, "cap of " + (city ? cfg.caps.perCity : cfg.caps.perSchool) + " per " + (city ? "city calendar" : "school") + " reached"); continue; }
      if (x.k.kind === "game" && games >= cfg.caps.games) { skip(e.id, title, "cap of " + cfg.caps.games + " games reached"); continue; }
      const built = eventPost(e, ctx, x.k.kind, mode);
      if (built.skip) { skip(e.id, title, built.skip); continue; }
      const problem = lineRuleProblem(built.post);
      if (problem) { skip(e.id, title, problem); continue; }
      const verdict = opts.curate === false ? null : curateLadder([seedRow(built.post, now)], { rank: false }).hidden[0];
      if (verdict) { skip(e.id, title, "Line curation: " + verdict.reason); continue; }
      if (picked.length >= cap) { skip(e.id, title, "over the cap of " + cap + " " + mode + " posts (lower ranked)"); continue; }
      seenTitle.add(tk); seenImg.set(e.img, (seenImg.get(e.img) || 0) + 1); seenVenue.add(venue); perSchool.set(e.school, n + 1);
      if (x.k.kind === "game") games += 1;
      picked.push(built.post);
    }
    return picked;
  };

  const ev = pickFrom(upcoming.filter((x) => x.days <= window), cfg.caps.events, "event");
  const rc = pickFrom(recaps, cfg.caps.recaps, "recap");
  const sp = pickFrom(specials, cfg.caps.specials, "special");

  const nw = [];
  const seenNews = new Set(), perSource = new Map();
  for (const n of (news && Array.isArray(news.items) ? news.items : []).slice().sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))) {
    const title = decode(n.title);
    const at = Date.parse(n.publishedAt);
    if (!/^[a-z0-9-]{1,54}$/.test(String(n.id || ""))) { skip(n.id, title, "id doesn't fit a Line id"); continue; }
    if (!Number.isFinite(at) || now - at > cfg.newsDays * DAY) { skip(n.id, title, "news older than " + cfg.newsDays + " days"); continue; }
    if (BAD.test(title)) { skip(n.id, title, "research, grant or admin news (nothing to go to)"); continue; }
    if (!NEWS_GO.test(title)) { skip(n.id, title, "news with no event, food, music, film or game in it"); continue; }
    const dup = dupOfExisting(title, n.url);
    if (dup) { skip(n.id, title, "duplicate of the Line card " + dup.id); continue; }
    if (seenNews.has(norm(title))) { skip(n.id, title, "duplicate headline"); continue; }
    const srcKey = norm(n.source || n.schoolId || "");
    if ((perSource.get(srcKey) || 0) >= (cfg.caps.newsPerSource || 1)) { skip(n.id, title, "cap of " + (cfg.caps.newsPerSource || 1) + " per news source reached"); continue; }
    const built = newsPost(n, ctx);
    if (built.skip) { skip(n.id, title, built.skip); continue; }
    const problem = lineRuleProblem(built.post);
    if (problem) { skip(n.id, title, problem); continue; }
    const verdict = opts.curate === false ? null : curateLadder([seedRow(built.post, now)], { rank: false }).hidden[0];
    if (verdict) { skip(n.id, title, "Line curation: " + verdict.reason); continue; }
    if (nw.length >= cfg.caps.news) { skip(n.id, title, "over the cap of " + cfg.caps.news + " news posts"); continue; }
    seenNews.add(norm(title)); perSource.set(srcKey, (perSource.get(srcKey) || 0) + 1);
    nw.push(built.post);
  }

  out.posts = [...ev, ...rc, ...sp, ...nw];
  out.counts = { event: ev.length, recap: rc.length, outing: sp.length, photo: nw.filter((p) => !p.textOnly).length, text: nw.filter((p) => p.textOnly).length, withLines: out.posts.filter((p) => p.thread.length).length, skipped: out.skipped.length, window };
  return out;
}

/** D1 rows from the old one-off school/news seed (src-<event id>, src-<news id>) that a Dine post now covers. */
export function coveredSourceRowIds(posts) {
  const ids = new Set();
  for (const p of posts || []) {
    const d = p.dine || {};
    if (d.eventId) ids.add("src-" + d.eventId);
    if (d.newsId) ids.add("src-" + d.newsId);
  }
  return ids;
}


/* ------------------------------------------------ the new Dine feed (fiveshare-dine public/dine/d/items.json, via config/line-dine-items.json) */
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** Last day named in Dine's "when" text ("Dec 28 – Jan 1", "Through Dec 24", "Dec 10–12, 2027"), as an ISO end of that day (ET), or null. */
export function whenEnd(when, startIso, now = Date.now()) {
  const w = decode(when);
  if (!w) return null;
  const yearM = /\b(20\d\d)\b/.exec(w);
  const parts = [...w.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b|(?:[\u2013\u2014-]\s*)(\d{1,2})\b/gi)];
  if (!parts.length) return null;
  let month = null, day = null;
  for (const m of parts) { if (m[1]) { month = MONTHS[m[1].toLowerCase().slice(0, 3)]; day = Number(m[2]); } else if (m[3] && month != null) day = Number(m[3]); }
  if (month == null || !day) return null;
  const ref = new Date(startIso ? Date.parse(startIso) : now);
  let year = yearM ? Number(yearM[1]) : ref.getUTCFullYear();
  let end = Date.UTC(year, month, day, 28, 59); // 11:59 PM ET is ~04:59 UTC next day
  if (!yearM && end < ref.getTime() - 864e5) end = Date.UTC(year + 1, month, day, 28, 59);
  return new Date(end).toISOString();
}

const siteOf = (u) => { try { const x = new URL(u); return /cdn|imgix|cloudfront|contentstack|warnermediacdn|website-files/.test(x.hostname) ? null : x.origin + "/"; } catch { return null; } };

/** The new Dine feed's items as Line posts. They rank right under the pinned Ladder, in Dine's own order. */
export function dineItemPosts(snap, opts = {}) {
  const cfg = opts.config || cfgFile;
  const now = opts.now ?? Date.now();
  const existing = opts.existing || [];
  const out = { posts: [], skipped: [] };
  const skip = (it, reason) => out.skipped.push({ id: it.id, title: decode(it.title).slice(0, 90), reason });
  const items = (snap && Array.isArray(snap.items) ? snap.items : []).slice().sort((a, b) => (a.top ?? 99) - (b.top ?? 99));
  const vids = new Set(existing.map((x) => x.video).filter(Boolean));
  for (const it of items) {
    const title = decode(it.title);
    if (/^line-/.test(it.id) || /\/line\/seed\//.test(it.src || "") || /^the line$/i.test(it.host || "")) { skip(it, "already on Line (Dine shows this Line card)"); continue; }
    const dup = existing.find((x) => similar(x.title, title)) || (it.video && vids.has(it.video) ? { id: "video " + it.video } : null);
    if (dup) { skip(it, "duplicate of the Line card " + dup.id); continue; }
    if (!it.image) { skip(it, "no photo in Dine's copy (broken or missing image)"); continue; }
    const film = it.kind === "film", game = it.kind === "game";
    const end = whenEnd(it.when, it.start, now);
    const startT = Date.parse(it.start || "");
    const lastT = end ? Date.parse(end) : Number.isFinite(startT) ? startT + (it.dateonly ? 864e5 : 3 * 3600e3) : null;
    if (!film && lastT != null && lastT < now) { skip(it, "already happened"); continue; }
    if (film && Number.isFinite(startT) && startT + cfg.filmDays * 864e5 < now) { skip(it, "release is more than " + cfg.filmDays + " days old"); continue; }
    const caption = dineCaption(title);
    if (!caption) { skip(it, "title can't be cut to one sentence of 42 characters"); continue; }
    const yt = it.video && /^[A-Za-z0-9_-]{11}$/.test(it.video) ? it.video : null;
    const link = it.url || it.tix || (yt ? "https://www.youtube.com/watch?v=" + yt : null) || siteOf(it.imageSource);
    if (!link) { skip(it, "no official link in Dine's item"); continue; }
    const host = decode(it.host || "");
    const alias = cfg.hostAlias && cfg.hostAlias[host];
    const cfgSrc = alias ? null : sourceById(host.toLowerCase().replace(/[^a-z0-9]+/g, ""));
    const author = alias ? { id: alias.id, type: "company", name: alias.name, ig: null, avatar: null, verified: false, claimed: false, adult: false }
      : cfgSrc || { id: slug(host) || "dine", type: "company", name: host.toLowerCase(), ig: null, avatar: it.hostAvatar || null, verified: false, claimed: false, adult: false };
    const popup = it.row === "popups" || (it.nodate && /visit/i.test(it.cta || ""));
    const onsale = it.row === "onsale" && it.tix;
    const as = film ? "film" : game ? "game" : popup ? "popup" : onsale ? "on sale" : "event";
    const actions = film ? ["together"] : popup ? ["join"] : onsale ? ["reserve"] : ["tapin"];
    const expires = film ? new Date((Number.isFinite(startT) ? startT : now) + cfg.filmDays * 864e5).toISOString()
      : lastT != null ? new Date(lastT + 3 * 3600e3).toISOString() : new Date(now + cfg.defaultDays * 864e5).toISOString();
    const post = {
      id: "seed-dn-" + it.id, source: author.id, author, kind: film ? "movie" : game ? "game" : popup ? "popup" : "event",
      seedKind: film ? "movie" : game ? "game" : popup ? "popup" : "event", category: "dine", eventId: null,
      caption, thread: dineLines(it.snippet, title, 1, Infinity),
      startsAt: it.nodate ? null : it.start || null, endsAt: end, place: decode(it.place || "") || null, city: null,
      sourceUrl: link, imageUrl: it.image, image: null,
      video: yt ? { provider: "youtube", id: yt, url: "https://www.youtube.com/watch?v=" + yt, title } : null,
      postedAt: (snap && snap.syncedAt) || new Date(now).toISOString(), expiresAt: expires,
      actions, reserveUrl: onsale ? it.tix : null, featured: null, dineTop: true,
      dine: { as, from: "dine-d", itemId: it.id, row: it.row },
      cardExtra: {
        title, imageCredit: { label: "photo via " + (hostOf(it.imageSource) || author.name), url: it.imageSource || null },
        ...(film ? { together: { kind: "movie", refId: "seed-dn-" + it.id, label: "Watch together" } } : popup ? { together: { kind: "place", refId: "seed-dn-" + it.id, label: "Go together" } } : actions[0] === "tapin" ? { together: { kind: "event", refId: "seed-dn-" + it.id, label: "Go together" }, ...(it.pick ? { pick: it.pick } : {}) } : {}),
      },
    };
    const problem = lineRuleProblem(post);
    if (problem) { skip(it, problem); continue; }
    out.posts.push(post);
  }
  return out;
}
