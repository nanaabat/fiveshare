/**
 * Rank and filter the public Line ladder at serve time.
 * Topic rules and the East Coast list live in config/line-curation.json.
 * Image feel is a separate, explainable adjustment (URL signals the photo pipeline already uses).
 */
import curationConfig from "../config/line-curation.json" with { type: "json" };

const WEIGHT = {
  sports: 88,
  brand: 84,
  celebrity: 82,
  conference: 76,
  screen: 74,
  dinner: 72,
  arts: 66,
  social: 58,
  campus: 44,
};

const ACADEMIC = /\b(seminars?|grand rounds|lectures?|brown\s?bags?|colloqui(?:um|a)|symposiums?|information sessions?|info sessions?|office hours|drop-in hours|departmental|provost|pharmaceuticals?|policymaking)\b/i;
const ESSAY = /^(what|why|how|should|study)\b/i;
const ADMIN = /\b(grades due|grades available|reading days?|ledger review|commencement speaker|wall of encouragement)\b/i;
const CAREER = /\b(career fair|job fair|internship|peer mentor|recruiting session)\b/i;
const RELIGIOUS = /\b(worship|bible study|bible|advent|faith feeds|religious service|chapel service|weekly mass)\b/i;
const FLYER_WORD = /\bflyers?\b/i;
const SPORTS_WORD = /\b(basketball|football|tennis|tailgate|rivalry|watch party|hockey|lacrosse|soccer|heisman|bowl)\b/i;
const EVENT_SPORT = /\b(basketball|tennis|tailgate|rivalry|watch party|heisman|bowl)\b/i;
const SPORT_FIXTURE = /\bvs\.?\b|\b(tickets|kickoff|tip-?off)\b/i;
const CONFERENCE = /\b(pitch night|demo day|startup weekend|business conference|founder meetup)\b/i;
const SCREEN = /\b(fan fest|premiere|screening|watch party)\b/i;
const DINNER = /\b(dinner|supper club|restaurant|tasting menu|new eats|girls['’]? night|social dinner)\b/i;
const ARTS = /\b(recital|quartet|jazz|ensemble|exhibition|gallery|concert|musical|orchestra|theatre|theater|art league)\b/i;
const SOCIAL = /\b(trivia|bob ross|unwind|breakfast)\b/i;
const BETTING = /\b(betting|sportsbook|moneyline|parlay|point spread|odds)\b/i;
const SEASON_ONLY = /^(fall|spring|summer|winter)\s+20\d{2}$/i;
const CAMPUS_WORD = /\b(campus|college|university|students?|quad|dorms?|greek life|on tour)\b/i;
const LOGO_URL = /\/media\/ig\/|logo|wordmark|favicon|app-icon|seal\b|badge|\/themes\//;
const FLYER_URL = /flyer|poster|screenshot|clip-?art|adobestock|shutterstock|gettyimages|placeholder|picsart|collage|montage/;
const NEON_URL = /neon|glitch|rave/;
const LOWRES_URL = /(?:[-_])(?:thumb|small|150x150|320x)|[?&]w=\d{2,3}(?:&|$)/;

const SEED_CATEGORY = { game: "sports", popup: "brand", restaurant: "dinner", trailer: "screen", event: "brand", travel: "dinner", campus: "brand", movie: "screen" };

function titleOf(line) {
  return String(line.body || "").split("\n")[0].trim().slice(0, 140);
}

function blob(line) {
  return [line.name, line.username, line.school, line.world, line.body].filter(Boolean).join(" ");
}

function hasDateOrLink(line) {
  if (line.permalink && /^https:\/\//i.test(line.permalink)) return true;
  if (line.eventId || line.event_id) return true;
  const b = String(line.body || "");
  if (/https?:\/\//i.test(b)) return true;
  if (/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i.test(b)) return true;
  if (/\b\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?)\b/i.test(b)) return true;
  if (/\b20\d{2}-\d{2}-\d{2}\b/.test(b)) return true;
  return false;
}

function wordHit(text, phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(text);
}

function brandHit(text, brand) {
  if (brand.toLowerCase() === "rhode") return /\brhode\b(?!\s+island)/i.test(text);
  return wordHit(text, brand);
}

/** Signed-in student with a verified student mark or a confirmed .edu. School accounts are not 21+. */
export function canSee21(viewer) {
  if (!viewer) return false;
  if (viewer.eduConfirmed || viewer.edu_confirmed) return true;
  const type = viewer.verifiedType || viewer.verified_type;
  const verified = viewer.verified === true || viewer.verified === 1;
  return verified && type === "student";
}

/**
 * Practical image signals. The repo's vision step (scripts/judge.py via photo-kind) needs the file
 * on disk, so the request path uses the same URL rejects as src/lib/photos.ts, plus size and logo paths.
 * A stored imageKind of photo | flyer | excluded is honored when ingest has already classified the file.
 */
export function aesthetic(line) {
  const kind = line.imageKind || line.image_kind;
  if (kind === "flyer") return { hide: true, delta: 0, note: "text-heavy flyer (classified)" };
  if (kind === "excluded") return { hide: true, delta: 0, note: "image excluded (logo, clip art, or unreadable)" };
  const url = String(line.imageUrl || line.image_url || "");
  if (!url) return { hide: false, delta: -14, note: "text only" };
  const hay = url.toLowerCase();
  if (LOGO_URL.test(hay)) return { hide: true, delta: 0, note: "logo or mark, not a scene" };
  if (FLYER_URL.test(hay)) return { hide: true, delta: 0, note: "flyer, poster, or stock graphic" };
  if (NEON_URL.test(hay)) return { hide: false, delta: -18, note: "harsh graphic" };
  if (LOWRES_URL.test(hay)) return { hide: false, delta: -12, note: "low-res image" };
  if (/^\/line\/seed\//.test(url)) return { hide: false, delta: 14, note: "editorial seed photo" };
  if (kind === "photo" || /\/media\/fs\/|wp-content\/uploads\//.test(hay)) return { hide: false, delta: 12, note: "soft editorial photo" };
  return { hide: false, delta: 4, note: "has a photo" };
}

/** Seeded, mirrored, or school-feed posts (not a real person's own Line). Date, link and editorial rules apply only to these
 *  (copied from line-editorial-feed); a person's own Line is never hidden for having no event date or link. */
export function isSourcePost(line) {
  const uid = String(line.userId || line.user_id || "");
  return Boolean(line.seeded || line.mirrored || line.external || !uid || uid.startsWith("src-"));
}

function classify(line, cfg) {
  // Featured Ladder posts (config/line-featured.json) are pinned above the ranked feed, in their "featured" order.
  if (line.featured) return { hide: false, category: "featured", score: 1000 - Number(line.featured), reason: "featured · pinned to the top" };
  const text = blob(line);
  const school = String(line.school || "").toLowerCase();
  const world = String(line.world || "").toLowerCase();
  const east = (cfg.eastCoast || []).includes(school) || (cfg.eastCoast || []).includes(world)
    || /\b(boston|new york|nyc|manhattan|cambridge|brooklyn)\b/i.test(text);

  const source = isSourcePost(line);
  const alcohol = line.adult || (cfg.alcoholBrands || []).some((b) => wordHit(text, b)) || /\b(tequila|happy hour|open bar|wine tasting)\b/i.test(text);
  const betting = BETTING.test(text);
  if ((alcohol || betting) && !canSee21(line.viewer)) {
    return { hide: true, category: "restricted", reason: alcohol ? "21+ alcohol brand, hidden from unverified viewers" : "21+ betting or odds, hidden from unverified viewers" };
  }
  if (source && RELIGIOUS.test(text)) return { hide: true, category: "religious", reason: "Religious service" };
  if (source && CAREER.test(text)) return { hide: true, category: "admin", reason: "Career-office or internship notice" };
  if (source && ADMIN.test(text)) return { hide: true, category: "admin", reason: "Campus admin notice" };
  if (source && ACADEMIC.test(text)) return { hide: true, category: "academic", reason: "Dry academic or professional panel" };
  if (source && !hasDateOrLink(line)) return { hide: true, category: "undated", reason: "No event date and no link" };
  if (source && FLYER_WORD.test(text) && String(line.body || "").length < 80) return { hide: true, category: "flyer", reason: "Flyer-only post" };
  if (source && SEASON_ONLY.test(titleOf(line))) return { hide: true, category: "admin", reason: "Calendar placeholder, not an event" };
  if (source && ESSAY.test(titleOf(line))) return { hide: true, category: "academic", reason: "Explainer with no plan to attend" };

  const look = aesthetic(line);
  if (source && look.hide) return { hide: true, category: "aesthetic", reason: look.note };
  if (line.mirrored && look.delta < 0) return { hide: true, category: "aesthetic", reason: look.note };

  let category = line.seeded && SEED_CATEGORY[line.seedKind] ? SEED_CATEGORY[line.seedKind] : null;
  const sports = SPORTS_WORD.test(text) && (EVENT_SPORT.test(text) || SPORT_FIXTURE.test(text));
  if (category) { /* seeded kind decides */ }
  else if (sports) category = "sports";
  else if ((cfg.brands || []).some((b) => brandHit(text, b)) || /\b(streetwear|sneaker drop|pop-up|popup)\b/i.test(text)) category = "brand";
  else if ((cfg.celebrities || []).some((b) => wordHit(text, b)) || /\b(red carpet|meet and greet|appearance)\b/i.test(text)) category = "celebrity";
  else if (CONFERENCE.test(text)) category = "conference";
  else if (SCREEN.test(text)) category = "screen";
  else if (DINNER.test(text)) category = "dinner";
  else if (ARTS.test(text)) category = "arts";
  else if (SOCIAL.test(text)) category = "social";
  if (!category && line.feed === "celebrity") category = "celebrity";
  else if (!category && line.feed === "brand") category = "brand";
  else if (!category && line.feed === "sports") category = "sports";

  const nationwide = category && ["sports", "brand", "celebrity", "conference", "screen", "dinner"].includes(category);
  const news = !line.eventId && !line.event_id;
  if (source && news && !nationwide && category !== "arts") {
    return { hide: true, category: category || "news", reason: "News item with no event to attend" };
  }
  if (source && !nationwide && !east) {
    return { hide: true, category: category || "other", reason: "Outside the East Coast, and not a nationwide category" };
  }
  if (!category) category = "campus";

  const weights = { ...WEIGHT, ...(cfg.weights || {}) };
  let score = weights[category] || weights.campus;
  const reasons = [category === "sports" ? "college sports" : category];
  if (line.seeded) {
    const kindBoost = (cfg.seedKindBoost || {})[line.seedKind] || 0;
    score += kindBoost;
    reasons.push("seeded " + line.seedKind);
  }
  const startsAt = Date.parse(line.card?.startsAt || "");
  if (line.seeded && Number.isFinite(startsAt)) {
    const until = (startsAt - Date.now()) / 36e5;
    const soon = until <= 0 ? (cfg.soonBoost?.now ?? 4) : until <= 72 ? (cfg.soonBoost?.within72h ?? 6) : until <= 168 ? (cfg.soonBoost?.within7d ?? 3) : 0;
    if (soon) { score += soon; reasons.push(until <= 0 ? "happening now" : "soon"); }
  }
  if (category === "brand" && CAMPUS_WORD.test(text)) {
    score += cfg.campusBrandBoost ?? 10;
    reasons.push("brand on campus");
  }
  if (!source) {
    score += cfg.realUserBoost ?? 6;
    reasons.push("real user");
  }
  score += look.hide ? -20 : look.delta;
  reasons.push(look.note);
  const hours = Math.max(0, (Date.now() - Date.parse(line.createdAt || line.created_at || 0)) / 36e5);
  if (Number.isFinite(hours)) score += Math.max(0, 8 - hours / 18);
  return { hide: false, category, score, reason: reasons.join(" · ") };
}

/** Keep the ladder balanced: no two cards of the same kind back to back when a different one is close behind. */
export function mixKinds(items, lookahead = 3) {
  const kindOf = (it) => it.line.seedKind || it.curation.category;
  for (let i = 1; i < items.length; i += 1) {
    if (kindOf(items[i]) !== kindOf(items[i - 1])) continue;
    for (let j = i + 1; j < Math.min(items.length, i + 1 + lookahead); j += 1) {
      if (kindOf(items[j]) !== kindOf(items[i - 1])) { const [pick] = items.splice(j, 1); items.splice(i, 0, pick); break; }
    }
  }
  return items;
}

/**
 * @param {object[]} lines raw or shaped Line rows
 * @param {{ viewer?: object, config?: object, rank?: boolean }} [opts]
 */
export function curateLadder(lines, opts = {}) {
  const cfg = opts.config || curationConfig;
  const rank = opts.rank !== false;
  const kept = [];
  const hidden = [];
  for (const line of lines) {
    const judged = classify({ ...line, viewer: opts.viewer }, cfg);
    const title = titleOf(line);
    if (judged.hide) {
      hidden.push({ id: line.id, title, category: judged.category, reason: judged.reason });
      continue;
    }
    kept.push({ line, curation: { category: judged.category, score: Math.round(judged.score * 10) / 10, reason: judged.reason } });
  }
  if (rank) {
    kept.sort((a, b) => b.curation.score - a.curation.score || String(b.line.createdAt || "").localeCompare(String(a.line.createdAt || "")));
  }
  const pinned = rank ? kept.filter((it) => it.line.featured).sort((a, b) => a.line.featured - b.line.featured) : [];
  if (pinned.length) kept.splice(0, kept.length, ...kept.filter((it) => !it.line.featured));
  if (rank) mixKinds(kept);
  if (pinned.length) kept.unshift(...pinned);
  const seen = new Set();
  const unique = [];
  for (const item of kept) {
    const key = titleOf(item.line).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (key && seen.has(key)) {
      hidden.push({ id: item.line.id, title: titleOf(item.line), category: item.curation.category, reason: "Duplicate of a higher-ranked Line" });
      continue;
    }
    if (key) seen.add(key);
    unique.push(item);
  }
  return { kept: unique, hidden };
}

export { curationConfig };
