import test from "node:test";
import assert from "node:assert/strict";
import { parseScoreboard, playersFrom, rankPlayers, parseEspnNews, parseRss, photoScore, storyLine, captionFor, buildWorld, worldFeed, trendingPlayers, editorialProblem, mediaFirst, WORLDS, _resetWorldsCache, parseGreenhouse, parseLever, parseCoroflot, pickJobs, openOpps, shortPlace, roleCat, JOB_CATS, REGIONS, RSS } from "./line-worlds.mjs";
import oppConfig from "../config/line-worlds-opportunities.json" with { type: "json" };
import { mediaCaptionOk, LINE_LIMITS } from "./line-rules.mjs";
import snapshot from "../config/line-worlds-snapshot.json" with { type: "json" };

const NBA = { id: "nba", path: "basketball/nba", label: "NBA", head: "nba" };
const NOW = Date.parse("2026-12-17T09:00:00Z");
const athlete = (id, name) => ({ id, displayName: name, headshot: "https://a.espncdn.com/i/headshots/nba/players/full/" + id + ".png", links: [{ href: "https://www.espn.com/nba/player/_/id/" + id }] });
const team = (abbr, score, winner, ha, leaders = []) => ({ homeAway: ha, score: String(score), winner, team: { abbreviation: abbr, shortDisplayName: abbr, logo: "https://a.espncdn.com/i/teamlogos/nba/500/" + abbr.toLowerCase() + ".png" }, records: [{ summary: "10-5" }], leaders });
const board = { events: [
  { id: "1", date: "2026-12-17T00:00Z", status: { type: { state: "post", name: "STATUS_FINAL", shortDetail: "Final" } }, links: [{ rel: ["summary"], href: "https://www.espn.com/nba/game/_/gameId/1" }],
    competitions: [{ competitors: [team("BOS", 119, true, "home", [{ name: "points", leaders: [{ value: 36, displayValue: "36", athlete: athlete("4065648", "Jayson Tatum") }] }]), team("WSH", 114, false, "away", [{ name: "points", leaders: [{ value: 31, displayValue: "31", athlete: athlete("6583", "Anthony Davis") }] }, { name: "rebounds", leaders: [{ value: 19, displayValue: "19", athlete: athlete("6583", "Anthony Davis") }] }])],
      headlines: [{ type: "Recap", shortLinkText: "Tatum scores 36 as the Celtics beat the Wizards 119-114", description: "Jayson Tatum hit a go-ahead 3-pointer." }] }] },
  { id: "2", date: "2026-12-17T23:30Z", status: { type: { state: "pre", name: "STATUS_SCHEDULED", shortDetail: "12/17 - 6:30 PM EST" } }, links: [], competitions: [{ competitors: [team("NYK", 0, false, "home"), team("SAS", 0, false, "away")] }] },
  { id: "3", date: "2026-12-17T01:00Z", status: { type: { state: "in", name: "STATUS_IN_PROGRESS", shortDetail: "Q3 4:12" } }, links: [], competitions: [{ competitors: [team("LAL", 88, false, "home"), { homeAway: "away", score: "", team: { abbreviation: "MIN" } }] }] },
] };

test("scoreboard: real scores only, scheduled games carry no score, half-known games are dropped", () => {
  const g = parseScoreboard(board, NBA);
  assert.equal(g.length, 2);
  const fin = g.find((x) => x.espnId === "1");
  assert.deepEqual([fin.home.abbr, fin.home.score, fin.away.abbr, fin.away.score, fin.state], ["BOS", 119, "WSH", 114, "post"]);
  assert.equal(fin.home.winner, true);
  assert.equal(fin.url, "https://www.espn.com/nba/game/_/gameId/1");
  const pre = g.find((x) => x.espnId === "2");
  assert.equal(pre.home.score, null); assert.equal(pre.away.score, null); // never 0-0 for a game that hasn't started
  assert.equal(g.some((x) => x.espnId === "3"), false);
});

test("top performers come straight from the box score leaders, with ESPN headshots", () => {
  const g = parseScoreboard(board, NBA);
  const ps = rankPlayers(playersFrom(board, NBA, g));
  assert.deepEqual(ps.map((p) => p.name), ["Jayson Tatum", "Anthony Davis"]);
  assert.equal(ps[0].stat, "36 pts"); assert.equal(ps[0].game, "bos 119\u2013114 wsh");
  assert.equal(ps[1].stat, "31 pts · 19 reb");
  assert.match(ps[0].headshot, /^https:\/\/a\.espncdn\.com\//);
});

test("five standard for photos: gates and the 8/10 bar", () => {
  assert.equal(photoScore({ url: "https://static01.nyt.com/images/x-mediumSquareAt3X.jpg", width: 1800, height: 1800 }).pass, true);
  assert.equal(photoScore({ url: "https://static01.nyt.com/images/x-mediumSquareAt3X.jpg", width: 1800, height: 1800 }).score, 10);
  assert.equal(photoScore({ url: "https://example.com/a.jpg", width: 1800, height: 1800 }).pass, false); // G3 not the publisher's own
  assert.equal(photoScore({ url: "https://variety.com/wp-content/uploads/x-Poster.jpg", width: 1080, height: 1350 }).pass, false); // G2 poster
  assert.equal(photoScore({ url: "https://variety.com/wp-content/uploads/x.jpg", width: 1000, height: 667 }).pass, false); // G1 landscape, no crop
  assert.equal(photoScore({ url: "https://variety.com/wp-content/uploads/x.jpg", width: 600, height: 600 }).pass, false); // G5 small
  const espn = photoScore({ url: "https://a.espncdn.com/combiner/i?img=%2Fphoto%2Fa.jpg&w=1080&h=1080&scale=crop", width: 1296, height: 729, squareCrop: true });
  assert.equal(espn.pass, true); assert.ok(espn.score >= 8 && espn.score < 10);
});

test("captions: one sentence of 42 or fewer, the whole headline or a whole clause, never a mid-clause cut", () => {
  assert.equal(captionFor("Rangers acquire Victor Mancini"), "rangers acquire victor mancini");
  assert.equal(captionFor("Transfer rumors, news: Man United eye Dortmund defender Nico Schlotterbeck"), "transfer rumors, news");
  assert.equal(captionFor("Philippine Senate to Vote on Vice President Sara Duterte’s Impeachment Trial"), null);
  assert.equal(captionFor("‘Jumanji: Open World’ LA premiere red carpet: Dwayne Johnson, Jack Black"), null);
});

test("stories: photo Lines keep the 42 rule and continue as lines; no photo = text Line within 280", () => {
  const n = { id: "x1", headline: "Philippine Senate to Vote on Vice President Sara Duterte’s Impeachment Trial", summary: "Sara Duterte, a front-runner for the presidency, faces a verdict. More soon", publishedAt: "2026-12-17T05:00:00Z", url: "https://www.nytimes.com/a.html", image: { url: "https://static01.nyt.com/images/a-mediumSquareAt3X.jpg", width: 1800, height: 1800 } };
  const r = storyLine(n, "explore", { name: "new york times", source: "nytworld", avatar: null });
  assert.ok(r.line.imageUrl);
  assert.ok(mediaCaptionOk(r.line.body));
  for (const l of r.line.worlds.lines) assert.ok(l.length <= LINE_LIMITS.text);
  assert.ok(!r.line.worlds.lines.join(" ").includes("More soon")); // cut-off sentence never finished or kept
  const joined = (r.line.body + " " + r.line.worlds.lines.join(" ")).toLowerCase();
  assert.ok(joined.includes("impeachment trial"));
  const t = storyLine({ ...n, image: null }, "explore", { name: "new york times", source: "nytworld" });
  assert.equal(t.line.imageUrl, null); assert.ok(t.line.body.length <= 280);
  assert.equal(t.line.external, true); assert.equal(t.line.permalink, "https://www.nytimes.com/a.html");
});

test("editorial: unsafe and shopping posts never run", () => {
  assert.ok(editorialProblem({ headline: "The smoothing secret I swear by is on sale" }));
  assert.ok(editorialProblem({ headline: "Inside a wild Stripmas bash" }));
  assert.equal(editorialProblem({ headline: "Kaia Gerber and Lewis Pullman break up" }), null);
});

test("ESPN news: trending players are counted from ESPN's own athlete tags; graphics (PNG) never pass as photos", () => {
  const j = { articles: [
    { id: 1, type: "Story", headline: "A", description: "a.", published: "2026-12-17T05:00:00Z", links: { web: { href: "https://www.espn.com/a" } }, images: [{ type: "header", url: "https://a.espncdn.com/photo/2026/1217/r1_608x342_16-9.jpg" }], categories: [{ type: "athlete", athleteId: 9, description: "Luka Doncic" }] },
    { id: 2, type: "Story", headline: "B", description: "b.", published: "2026-12-17T06:00:00Z", links: { web: { href: "https://www.espn.com/b" } }, images: [{ type: "header", url: "https://a.espncdn.com/photo/2026/1202/r2_944x531_16-9.png" }], categories: [{ type: "athlete", athleteId: 9, description: "Luka Doncic" }, { type: "athlete", athleteId: 5, description: "Kris Dunn" }] },
  ] };
  const news = parseEspnNews(j, NBA);
  assert.match(news[0].image.url, /r1_1296x729_16-9\.jpg/);
  assert.equal(news[1].image, null);
  const tp = trendingPlayers(news, NOW);
  assert.equal(tp[0].name, "Luka Doncic"); assert.equal(tp[0].stories, 2);
  assert.equal(tp[0].headshot, "https://a.espncdn.com/i/headshots/nba/players/full/9.png");
});

test("RSS parse keeps the source link and the publisher's own image", () => {
  const xml = '<rss><channel><item><title><![CDATA[Kaia Gerber and Lewis Pullman Break Up]]></title><link>https://www.eonline.com/news/1</link><pubDate>Wed, 16 Dec 2026 23:29:00 GMT</pubDate><description>They split. </description><media:thumbnail url="https://akns-images.eonline.com/eol_images/Entire_Site/20261216/a.jpg"/></item></channel></rss>';
  const [it] = parseRss(xml, { id: "eonline", world: "gossip", name: "e! news" });
  assert.equal(it.url, "https://www.eonline.com/news/1"); assert.equal(it.image.width, 1200); assert.equal(it.headline, "Kaia Gerber and Lewis Pullman Break Up");
});

test("media first: photos lead, text Lines mix in after", () => {
  const L = (id, img) => ({ id, imageUrl: img ? "x" : null });
  assert.deepEqual(mediaFirst([L("t1"), L("p1", 1), L("p2", 1), L("p3", 1), L("t2")]).map((x) => x.id), ["p1", "p2", "t1", "p3", "t2"]);
});

test("snapshot: every world is non-empty, distinct, sourced and inside the Line rules", () => {
  const seen = new Map();
  for (const w of WORLDS) {
    const v = snapshot.worlds[w];
    assert.ok(v, w + " missing");
    if (w === "sports") { assert.ok(v.scores.length > 0); for (const s of v.scores) { assert.match(s.url || "https://www.espn.com/", /^https:\/\/www\.espn\.com\//); if (s.state === "pre") assert.equal(s.home.score, null); else assert.equal(typeof s.home.score, "number"); } }
    else assert.ok(v.lines.length > 0, w + " empty");
    for (const l of v.lines) {
      assert.match(l.permalink, /^https:\/\//);
      if (l.imageUrl) { assert.ok(mediaCaptionOk(l.body), l.body); assert.ok(l.worlds.photoScore >= 8); } else assert.ok(l.body.length <= 280);
      assert.ok(!seen.has(l.id), "duplicate across worlds " + l.id); seen.set(l.id, w);
    }
  }
});

test("worldFeed: live when sources answer, verified snapshot (with its date) when they don't, never invented", async () => {
  _resetWorldsCache();
  const down = async () => ({ ok: false, text: async () => "" });
  const r = await worldFeed("gossip", { fetchFn: down, snapshot, now: NOW });
  assert.equal(r.live, false); assert.equal(r.fetchedAt, snapshot.fetchedAt); assert.ok(r.lines.length > 0);
  _resetWorldsCache();
  const none = await worldFeed("explore", { fetchFn: down, snapshot: null, now: NOW });
  assert.equal(none.unavailable, true); assert.equal(none.lines.length, 0);
  _resetWorldsCache();
  const up = async (u) => ({ ok: true, text: async () => (u.includes("/scoreboard") ? JSON.stringify(board) : "{}") });
  const live = await worldFeed("sports", { fetchFn: up, snapshot, now: NOW });
  assert.equal(live.live, true); assert.ok(live.scores.some((s) => s.home.abbr === "BOS" && s.home.score === 119));
  assert.equal((await worldFeed("nope", {})).error, "Unknown world");
});

test("buildWorld keeps worlds distinct: sports = scores + recaps, trending = stories", () => {
  const g = parseScoreboard(board, NBA);
  const s = buildWorld("sports", { espn: { games: g, players: playersFrom(board, NBA, g), news: [] } }, Date.parse("2026-12-17T03:00:00Z"));
  assert.ok(s.scores.length >= 1); assert.ok(s.lines.every((l) => l.worlds.kind === "recap"));
});

test("a wrapped caption never ends on a loose word; that word opens the next line", () => {
  const n = { id: "b1", headline: "Burnham Lays Out a 10-Year Plan for Britain", summary: "", publishedAt: "2026-12-17T05:00:00Z", url: "https://www.nytimes.com/b.html", image: { url: "https://static01.nyt.com/images/b-mediumSquareAt3X.jpg", width: 1800, height: 1800 } };
  const r = storyLine(n, "explore", { name: "new york times", source: "nytworld" });
  assert.equal(r.line.body, "burnham lays out a 10-year plan");
  assert.equal(r.line.worlds.lines[0], "for Britain.");
});

/* ---------------------------------------------------------------- Business (Dec 17 2026) */
const GH = { ats: "greenhouse", slug: "cannondesign", company: "CannonDesign", cats: ["architecture"] };
test("business jobs: real roles from the employer's own board, by field; store, sales and recruiting roles stay out", () => {
  const j = { jobs: [
    { id: 1, title: "Architect II", absolute_url: "http://www.cannondesign.com/careers/?gh_jid=1", location: { name: "Pune, India" }, first_published: "2026-11-30T04:42:53-05:00" },
    { id: 2, title: "Accounts Payable Specialist", absolute_url: "https://job-boards.greenhouse.io/x/jobs/2", location: { name: "Omaha" }, updated_at: "2026-12-10T00:00:00Z" },
    { id: 3, title: "Solutions Architect", absolute_url: "https://job-boards.greenhouse.io/x/jobs/3", location: { name: "Remote" }, updated_at: "2026-12-10T00:00:00Z" },
  ] };
  const got = parseGreenhouse(j, GH);
  assert.equal(got.length, 1);
  assert.deepEqual([got[0].title, got[0].company, got[0].place, got[0].category], ["Architect II", "CannonDesign", "Pune, India", "architecture"]);
  assert.equal(got[0].url, "https://www.cannondesign.com/careers/?gh_jid=1"); // the employer's own link, on https
  assert.equal(roleCat("Visual Merchandising Associate, Full-Time - Flatiron", ["fashion"]), null);
  assert.equal(roleCat("Talent Acquisition Sourcing Specialist", ["fashion"]), null);
  assert.equal(roleCat("Senior Designer, Bags & Leather Goods", ["fashion"]), "fashion");
  assert.equal(roleCat("Senior Pre-Sales & Solution Engineer", ["engineering"]), null);
  assert.equal(roleCat("Senior Backend Engineer", ["engineering"]), "engineering");
  assert.equal(roleCat("Product Designer, FigJam", ["design"]), "design");
  assert.equal(shortPlace("San Francisco, CA • New York, NY • United States"), "San Francisco, CA +2");
  assert.equal(shortPlace("N/A"), null);
  const lv = parseLever([{ id: "a", text: "Architectural Designer II", hostedUrl: "https://jobs.lever.co/waremalcomb/a", categories: { location: "Irvine, CA" }, createdAt: Date.parse("2026-12-14T00:00:00Z") }], { ats: "lever", slug: "waremalcomb", company: "Ware Malcomb", cats: ["architecture"] });
  assert.equal(lv[0].category, "architecture"); assert.equal(lv[0].postedAt, "2026-12-14T00:00:00.000Z");
});

test("coroflot: '<company> is seeking a <role>' with its own link; teaching posts stay out", () => {
  const xml = '<rss><channel>' +
    '<item><title><![CDATA[bould design, llc is seeking an Industrial Designer]]></title><link>https://www.coroflot.com/design-jobs/Industrial-Designer-bould-1</link><description><![CDATA[San Mateo, CA]]></description><pubDate>Mon, 07 Dec 2026 17:26:00 GMT</pubDate></item>' +
    '<item><title><![CDATA[The University of Michigan is seeking an Assistant Professor in 2D/Expanded Media]]></title><link>https://www.coroflot.com/design-jobs/x-2</link><description>Ann Arbor, MI</description><pubDate>Wed, 16 Dec 2026 22:51:00 GMT</pubDate></item>' +
    '</channel></rss>';
  const got = parseCoroflot(xml);
  assert.equal(got.length, 1);
  assert.deepEqual([got[0].company, got[0].title, got[0].place, got[0].category], ["bould design, llc", "Industrial Designer", "San Mateo, CA", "design"]);
});

test("jobs strip: fresh roles only, at most 3 per employer, every field in turn", () => {
  const mk = (i, cat, co, days) => ({ id: "j" + i, category: cat, title: "Role " + i, company: co, place: "X", url: "https://e.com/" + i, source: "greenhouse", postedAt: new Date(NOW - days * 864e5).toISOString() });
  const jobs = [...Array.from({ length: 6 }, (_, i) => mk(i, "engineering", "Stripe", i)), mk(10, "design", "Figma", 1), mk(11, "architecture", "DLR Group", 2), mk(12, "fashion", "Reformation", 3), mk(13, "fashion", "Alo", 90)];
  const p = pickJobs(jobs, NOW);
  assert.deepEqual(p.slice(0, 4).map((j) => j.category).sort(), [...JOB_CATS].sort());
  assert.equal(p.filter((j) => j.company === "Stripe").length, 3);
  assert.ok(!p.some((j) => j.id === "j13")); // 90 days old
});

test("startup opportunities: only verified, open programs; closed ones disappear on their own", () => {
  const o = [{ id: "a", url: "https://x.org", verifiedAt: "2026-12-17T00:00:00Z", deadline: "2027-01-15T04:00:00Z" }, { id: "b", url: "https://x.org", verifiedAt: "2026-12-17T00:00:00Z", deadline: "2026-12-01T00:00:00Z" }, { id: "c", url: "https://x.org", deadline: null }, { id: "d", url: "https://x.org", verifiedAt: "2026-12-17T00:00:00Z", closesBy: "2027-03-01T00:00:00Z" }];
  assert.deepEqual(openOpps(o, NOW).map((x) => x.id), ["a", "d"]);
  assert.deepEqual(openOpps(o, Date.parse("2027-01-20T00:00:00Z")).map((x) => x.id), ["d"]);
  assert.deepEqual(openOpps(o, Date.parse("2027-02-05T00:00:00Z")).map((x) => x.id), []); // checked 50 days ago: no longer counts
  for (const it of oppConfig.items) { assert.match(it.url, /^https:\/\//); assert.ok(it.proof.length > 0, it.id + " has no proof"); assert.ok(it.when && it.org && it.program && it.place, it.id); }
});

test("editorial: newsletter digests and live-blog stubs never run; an abbreviation is not a caption end", () => {
  assert.ok(editorialProblem({ headline: "\u{1F468}TechCabal Daily \u2013 MNTing new shares" }));
  assert.ok(editorialProblem({ headline: "Here\u2019s the latest.", url: "https://www.nytimes.com/live/2026/12/17/x/heres-the-latest" }));
  const n = { id: "s", headline: "States Sue A.I. Companies Over \u2018Ultrahazardous Activity\u2019", summary: "", publishedAt: "2026-12-17T05:00:00Z", url: "https://www.nytimes.com/s.html", image: { url: "https://static01.nyt.com/images/s-mediumSquareAt3X.jpg", width: 1800, height: 1800 } };
  const r = storyLine(n, "business", { name: "new york times", source: "nyttech" });
  assert.notEqual(r.line.body, "states sue a.i.");
  if (r.line.imageUrl) assert.ok(r.line.body.split(/\s+/).length >= 3);
});

test("atom feeds (ETH, TUM) parse with their own link, date and summary", () => {
  const xml = '<feed xmlns="http://www.w3.org/2005/Atom"><link rel="self" href="https://ethz.ch/feed"/><entry><title type="html">2026 at ETH Zurich: the year in review</title><link href="https://ethz.ch/en/news/2026/review.html" /><published>2026-12-17T07:00:00Z</published><content type="html">New approaches to treating disease. Catch up on the highlights.</content></entry></feed>';
  const [it] = parseRss(xml, { id: "eth", world: "explore", tag: "college", region: "europe", name: "eth zurich" });
  assert.equal(it.url, "https://ethz.ch/en/news/2026/review.html"); assert.equal(it.publishedAt, "2026-12-17T07:00:00.000Z"); assert.equal(it.region, "europe");
  assert.ok(it.summary.startsWith("New approaches"));
});

test("explore mixes regions: world first, then a different campus region every story", () => {
  const items = [];
  for (const s of RSS.filter((x) => x.world === "explore")) for (let i = 0; i < 3; i++) items.push(...parseRss('<rss><item><title>' + s.id + ' story number ' + i + ' is here</title><link>https://' + s.id + '.example/' + i + '</link><pubDate>' + new Date(NOW - (i + 1) * 36e5).toUTCString() + '</pubDate><description>Whole sentence.</description></item></rss>', s));
  const e = buildWorld("explore", { rss: items }, NOW);
  assert.equal(e.lines[0].worlds.region, "world");
  const first8 = new Set(e.lines.slice(0, 8).map((l) => l.worlds.region));
  assert.equal(first8.size, 8); // world, us, uk, europe, asia, africa, australia, canada
});

test("snapshot: Business has real jobs in every field, verified open programs and news; Explore spans the continents", () => {
  const b = snapshot.worlds.business; assert.ok(b, "business missing");
  const cats = new Set(b.jobs.map((j) => j.category));
  for (const c of JOB_CATS) assert.ok(cats.has(c), "no " + c + " jobs");
  for (const j of b.jobs) { assert.match(j.url, /^https:\/\//); assert.ok(j.company && j.title, j.id); assert.ok(Date.parse(j.postedAt) > 0); }
  assert.ok(b.opps.length > 0);
  for (const o of b.opps) { assert.ok(o.verifiedAt); assert.match(o.url, /^https:\/\//); assert.ok(!("proof" in o)); assert.ok(oppConfig.items.some((c) => c.id === o.id)); }
  assert.ok(b.lines.length > 0);
  const regions = new Set(snapshot.worlds.explore.lines.map((l) => l.worlds.region));
  for (const r of ["world", "us", "europe", "asia", "africa", "australia", "canada"]) assert.ok(regions.has(r), "explore has no " + r);
  assert.ok(regions.size >= 7); assert.ok(REGIONS.length === 8);
});

test("worldFeed business: snapshot fallback keeps jobs and open programs, live build adds the snapshot's verified programs", async () => {
  _resetWorldsCache();
  const down = async () => ({ ok: false, text: async () => "" });
  const r = await worldFeed("business", { fetchFn: down, snapshot, now: NOW });
  assert.equal(r.live, false); assert.ok(r.jobs.length > 0); assert.ok(r.opps.length > 0); assert.ok(r.lines.length > 0);
  _resetWorldsCache();
  const later = await worldFeed("business", { fetchFn: down, snapshot, now: Date.parse("2028-01-01T00:00:00Z") });
  assert.equal(later.opps.length, 0); // every program in the snapshot has closed by then
  _resetWorldsCache();
});
