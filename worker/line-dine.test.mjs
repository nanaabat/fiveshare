import test from "node:test";
import assert from "node:assert/strict";
import { dineCaption, dineLines, dineText, completeSentences, dinePostsFrom, lineRuleProblem, coveredSourceRowIds, authorFor, DINE_PREFIX } from "./line-dine.mjs";
import { LINE_LIMITS, mediaCaptionOk } from "./line-rules.mjs";
import { setExtraSeeds, seedLines, seedById, seedThread, seedRow, isSeedId } from "./line-seed.mjs";
import { curateLadder } from "./line-curate.mjs";

const NOW = Date.parse("2026-12-15T13:00:00.000Z");
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();

test("limits are the Line rules: 42 under media, 280 for text", () => {
  assert.equal(LINE_LIMITS.media, 42);
  assert.equal(LINE_LIMITS.text, 280);
});

test("caption: the source title, lowercase, cut at a whole phrase, 42 max, one sentence", () => {
  assert.equal(dineCaption("Alcove Boston: Mediterranean-inspired Fare | West End"), "alcove boston: mediterranean-inspired fare");
  assert.equal(dineCaption("A Christmas Carol *Low Ticket Alert*"), "a christmas carol");
  assert.equal(dineCaption("Duke vs. Campbell (Men's Basketball)"), "duke vs. campbell (men's basketball)");
  assert.equal(dineCaption("Ron Giorgio Live at Luigi&#39;s Restaurant in Johnston, Rhode Island"), "ron giorgio live at luigi\u2019s restaurant");
  assert.equal(dineCaption("Jazz Ensemble I. Jeffrey W. Holmes, director"), "jazz ensemble i");
});

test("caption: never cut mid-name or on a dangling word; null instead of a broken phrase", () => {
  assert.equal(dineCaption("Fordham's Annual Community Holiday Toy Drive Collection Celebration"), null);
  assert.equal(dineCaption("Art at Watson presents"), "art at watson", "cut where the next phrase starts, never ending on presents");
  const c = dineCaption("The Winter Wonderland Lantern Festival Opening Night with the Boston Pops Orchestra");
  assert.ok(c === null || !/\b(with|the|at|of|and)$/.test(c));
});

test("caption: every caption from a pile of real-looking titles fits the media rule", () => {
  const titles = [
    "Pitt vs. Drexel (Men's Basketball)", "The 117th Annual Christmas Carol Service", "Friday Night Glice Skating", "Contra Dance in Shelburne, VT",
    "Shared Student Recital (4 of 4)", "Gift Wrapping, Crafts & Hot Cocoa", "Map Room Tea-Infused Cocktail Lounge at Boston Public Library",
    "Knight Moves Board Game Cafe Brookline", "Art at Watson presents \u2014 Diagn\u00f3sticos: A Group Show by Recent Graduates", "Lessons Program Honors Recital",
    "An Extremely Long Title For A Holiday Concert Featuring Many Choirs From Across The Region", "Dr. Smith's Holiday Jazz Night at the St. James Lounge",
  ];
  for (const t of titles) {
    const c = dineCaption(t);
    if (c === null) continue;
    assert.ok(c.length <= 42, t + " -> " + c + " (" + c.length + ")");
    assert.ok(mediaCaptionOk(c), t + " -> " + c);
    assert.equal(c, c.toLowerCase());
  }
});

test("lines: only whole sentences; a description cut at 110 characters loses its unfinished tail", () => {
  const cut = "Dollar oysters are available on Sundays and Mondays all day. Tucked along the waterfront at Lovejoy Wharf, next";
  assert.equal(cut.length >= 110, true);
  assert.deepEqual(completeSentences(cut), ["Dollar oysters are available on Sundays and Mondays all day."]);
  assert.deepEqual(completeSentences("Free and open to all."), ["Free and open to all."]);
  assert.deepEqual(completeSentences("Jeffrey W. Holmes, director. Free."), ["Jeffrey W. Holmes, director.", "Free."], "an initial does not end a sentence");
  assert.deepEqual(completeSentences("Jeffrey W. Holmes, director Including works by Duke Ellington, Thad Jones, Maria Schneider and others from the big"), []);
  assert.deepEqual(dineLines("Tucked along the waterfront at Boston\u2019s Lovejoy Wharf, next to TD Garden and North Station in Boston\u2019s West En"), []);
  assert.deepEqual(dineLines("Jazz Ensemble I.", "Jazz Ensemble I"), [], "a line that only repeats the title is dropped");
});

test("lines: packed to 280 at most, never mid-sentence", () => {
  const s = "This is a complete sentence about the show that keeps going for a while. ";
  const text = s.repeat(9).trim();
  const lines = dineLines(text, "", 5, Infinity);
  assert.ok(lines.length >= 2);
  for (const l of lines) { assert.ok(l.length <= 280, String(l.length)); assert.match(l, /\.$/); }
});

test("text post: headline plus whole summary sentences, 280 max", () => {
  const b = dineText("Villanova Men\u2019s Basketball Defeats Wisconsin, 60-52", "Villanova battled for a hard-fought win. " + "More words here and there. ".repeat(20));
  assert.ok(b.length <= 280);
  assert.ok(b.startsWith("Villanova Men\u2019s Basketball Defeats Wisconsin, 60-52. Villanova battled for a hard-fought win."));
  const long = dineText("word ".repeat(80));
  assert.ok(long.length <= 280 && !/\s$/.test(long));
});

test("rule check catches a 43-character photo caption and a 281-character text post", () => {
  assert.equal(lineRuleProblem({ caption: "a".repeat(42), imageUrl: "/x.jpg", thread: [] }), null);
  assert.match(lineRuleProblem({ caption: "a".repeat(43), imageUrl: "/x.jpg", thread: [] }), /42/);
  assert.match(lineRuleProblem({ caption: "two sentences. here they are", imageUrl: "/x.jpg", thread: [] }), /one sentence/);
  assert.equal(lineRuleProblem({ caption: "t".repeat(280), imageUrl: null, thread: [] }), null);
  assert.match(lineRuleProblem({ caption: "t".repeat(281), imageUrl: null, thread: [] }), /280/);
  assert.match(lineRuleProblem({ caption: "ok", imageUrl: "/x.jpg", thread: ["l".repeat(281)] }), /280/);
});

const feed = {
  generatedAt: iso(-3),
  schools: [
    { id: "umass", name: "UMass Amherst", short: "UMass", town: "Amherst, MA", city: false },
    { id: "brown", name: "Brown University", short: "Brown", town: "Providence, RI", city: false },
    { id: "boston-city", name: "Boston (City)", short: "Boston City", town: "Boston, MA", city: true },
  ],
  events: [
    { id: "umass-aaa111", title: "Jazz Ensemble I", school: "umass", start: iso(30), end: iso(32), allDay: false, location: "Bezanson Recital Hall", category: "Music", snippet: "Jeffrey W. Holmes, director. Free and open to the public.", url: "https://www.umass.edu/events/jazz", img: "img1", own: true },
    { id: "brown-bbb222", title: "Winter Choir Concert", school: "brown", start: iso(-30), end: iso(-28), allDay: false, location: "Sayles Hall", category: "", snippet: "The choir sings carols.", url: "https://events.brown.edu/choir", img: "img2", own: true },
    { id: "boston-city-ccc333", title: "Alcove Boston: Mediterranean-inspired Fare | West End", school: "boston-city", start: "2020-08-13T16:00:00.000Z", end: "2027-01-01T03:00:00.000Z", allDay: false, location: "Alcove , Boston", category: "Boston", snippet: "Tucked along the waterfront at Boston\u2019s Lovejoy Wharf, next to TD Garden and North Station in Boston\u2019s West En", url: "https://www.thebostoncalendar.com/events/alcove", reg: "https://www.instagram.com/alcoveboston/", img: "img3", own: false },
    { id: "umass-ddd444", title: "Grades Due Workshop", school: "umass", start: iso(20), end: iso(21), allDay: false, location: "", category: "", snippet: "", url: null, img: "img4", own: false },
    { id: "umass-eee555", title: "Holiday Concert", school: "umass", start: iso(26), end: iso(28), allDay: true, location: "", category: "", snippet: "", url: null, img: "img5", own: false },
    { id: "brown-fff666", title: "Knicks vs. Spurs Christmas Day watch party", school: "brown", start: iso(40), end: iso(43), allDay: false, location: "Pembroke", category: "", snippet: "", url: null, img: "img6", own: false },
    { id: "brown-ggg777", title: "Spring Gala Concert", school: "brown", start: iso(24 * 60), end: iso(24 * 60 + 2), allDay: false, location: "", category: "", snippet: "", url: null, img: "img7", own: false },
  ],
};
const news = { items: [
  { id: "news-n1", title: "Villanova Men\u2019s Basketball Defeats Wisconsin, 60-52", summary: "Villanova battled for a hard-fought win over Wisconsin at Xfinity Mobile Arena, 60-52.", url: "https://villanovan.com/1", source: "The Villanovan", schoolId: "villanova", publishedAt: iso(-20), image: null },
  { id: "news-n2", title: "URI professor awarded $1M NIH grant", summary: "", url: "https://pbn.com/x", source: "URI News", schoolId: "uri", publishedAt: iso(-5), image: null },
] };
const existing = [{ id: "seed-knicks-spurs-xmas", title: "Knicks vs. Spurs Christmas Day", url: "https://www.nba.com/knicks" }];

test("mapping: each kind of Dine item becomes the right Line post, credited to its real source", () => {
  const r = dinePostsFrom(feed, news, { now: NOW, existing });
  const by = Object.fromEntries(r.posts.map((p) => [p.dine.eventId || p.dine.newsId, p]));
  const ev = by["umass-aaa111"];
  assert.ok(ev, "upcoming concert is an event card");
  assert.equal(ev.id, DINE_PREFIX + "umass-aaa111");
  assert.ok(isSeedId(ev.id));
  assert.deepEqual(ev.actions, ["tapin"]);
  assert.equal(ev.cardExtra.tapinId, "umass-aaa111", "Tap In uses the Dine event id, so taps match the Dine tab");
  assert.equal(ev.caption, "jazz ensemble i");
  assert.deepEqual(ev.thread, ["Jeffrey W. Holmes, director. Free and open to the public."]);
  assert.equal(ev.imageUrl, "/media/fs/h/img1.jpg");
  assert.equal(ev.author.name, "umass amherst");

  const rc = by["brown-bbb222"];
  assert.ok(rc && rc.dine.mode === "recap", "a concert that just happened, with its own photo, is a recap");
  assert.ok(Date.parse(rc.endsAt) < NOW);

  const sp = by["boston-city-ccc333"];
  assert.ok(sp && sp.dine.mode === "special", "a standing restaurant listing is a photo post");
  assert.deepEqual(sp.actions, ["join"]);
  assert.equal(sp.author.name, "alcoveboston", "credited to the venue's own Instagram that Dine has");
  assert.equal(sp.author.avatar, null, "grey placeholder when there is no saved avatar");
  assert.deepEqual(sp.thread, [], "the cut-off description is not turned into a line");

  const tx = by["news-n1"];
  assert.ok(tx && tx.textOnly, "news without a photo is a text post");
  assert.ok(tx.caption.length <= 280);
  assert.equal(tx.author.name, "the villanovan");

  for (const p of r.posts) assert.equal(lineRuleProblem(p), null, p.id);
  const reasons = Object.fromEntries(r.skipped.map((s) => [s.id, s.reason]));
  assert.match(reasons["umass-ddd444"], /admin|academic/);
  assert.match(reasons["umass-eee555"], /all-day/);
  assert.match(reasons["brown-fff666"], /duplicate of the Line card seed-knicks-spurs-xmas/);
  assert.match(reasons["brown-ggg777"], /days out/);
  assert.match(reasons["news-n2"], /research|grant/);
});

test("served like seeds: ranked (not pinned), text posts have no card, lines open in the Lines view, old src rows give way", () => {
  const r = dinePostsFrom(feed, news, { now: NOW, existing });
  setExtraSeeds(r.posts);
  try {
    const lines = seedLines({ now: NOW });
    const mine = new Set(r.posts.map((p) => p.id)); // the Dine pool (config/line-pool.json) also serves seed-dine-* posts; check only these
    const dine = lines.filter((l) => mine.has(l.id));
    assert.equal(dine.length, r.posts.length);
    for (const l of dine) { assert.equal(l.featured, null); assert.equal(l.seeded, true); }
    const text = dine.find((l) => l.id === DINE_PREFIX + "news-n1");
    assert.equal(text.card, null);
    assert.equal(text.image_url, null);
    const ev = seedById(DINE_PREFIX + "umass-aaa111", { now: NOW });
    assert.equal(ev.eventId, "umass-aaa111");
    assert.equal(ev.card.tapinId, "umass-aaa111");
    assert.equal(ev.addons, 1);
    const th = seedThread(DINE_PREFIX + "umass-aaa111", { now: NOW });
    assert.equal(th.length, 1);
    assert.equal(th[0].rootId, DINE_PREFIX + "umass-aaa111");
    assert.ok(th[0].body.length <= 280);
    const ranked = curateLadder(lines, { rank: true }).kept.map((k) => k.line);
    const firstDine = ranked.findIndex((l) => l.id.startsWith(DINE_PREFIX));
    const lastPinned = ranked.map((l) => Boolean(l.featured)).lastIndexOf(true);
    assert.ok(firstDine > lastPinned, "Dine posts rank below the pinned Ladder, mixed with the rest");
    const covered = coveredSourceRowIds(r.posts);
    assert.ok(covered.has("src-umass-aaa111") && covered.has("src-news-n1"));
  } finally { setExtraSeeds([]); }
  const ids = new Set(r.posts.map((p) => p.id));
  assert.equal(seedLines({ now: NOW }).some((l) => ids.has(l.id) && !l.id.startsWith(DINE_PREFIX + "boston-city")), false);
});

test("expired Dine posts drop off on their own", () => {
  const r = dinePostsFrom(feed, news, { now: NOW, existing });
  setExtraSeeds(r.posts);
  try {
    const later = NOW + 40 * 864e5;
    const ids = new Set(r.posts.map((p) => p.id));
    assert.equal(seedLines({ now: later }).filter((l) => ids.has(l.id) && !l.id.includes("boston-city")).length, 0);
  } finally { setExtraSeeds([]); }
});

test("authors: school, venue Instagram, calendar publisher", () => {
  const schools = new Map(feed.schools.map((s) => [s.id, s]));
  assert.equal(authorFor({ school: "umass" }, schools).name, "umass amherst");
  assert.equal(authorFor({ school: "umass" }, schools).avatar, "/media/ig/umass.jpg");
  assert.equal(authorFor({ school: "boston-city", url: "https://www.thebostoncalendar.com/events/x" }, schools).name, "the boston calendar");
  assert.equal(authorFor({ school: "boston-city", url: "https://x.com", reg: "https://www.instagram.com/p/abc/" }, schools).name, "boston");
});

test("seedRow keeps the old seeds' shape", () => {
  const row = seedRow({ id: "seed-test-row", source: "rhode", kind: "photos", caption: "hi.", image: { file: "x.jpg" }, sourceUrl: "https://x", postedAt: iso(0) }, NOW);
  assert.equal(row.image_url, "/line/seed/x.jpg");
  assert.equal(row.seedKind, "photos");
  assert.equal(row.eventId, null);
});
