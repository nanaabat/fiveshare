import test from "node:test";
import assert from "node:assert/strict";
import { curatedFestivals, fetchLiveDinePosts, fetchNycParksFestivals, syncLiveLadder, resetLiveCache } from "./line-live.mjs";
import { lineRuleProblem } from "./line-dine.mjs";
import { seedLines, setExtraSeeds } from "./line-seed.mjs";
import { freshLadder, isFestivalEvent, isLocalAroundTown, isOutOfTownFestival } from "./line-page.mjs";

const NOW = Date.parse("2026-12-18T16:00:00.000Z");

test("curatedFestivals returns verified NYC festivals with official avatars and within Line rules", () => {
  const fests = curatedFestivals(NOW);
  assert.ok(fests.length >= 3, "expected at least 3 verified NYC festivals");
  for (const p of fests) {
    assert.equal(lineRuleProblem(p), null, p.id);
    assert.ok(p.caption.length <= 42, p.id + " caption too long");
    assert.ok(/^https:\/\//.test(p.sourceUrl), p.id + " sourceUrl");
    assert.ok(/^https:\/\//.test(p.imageUrl), p.id + " imageUrl");
    assert.equal(p.festivalEvent, true);
    assert.equal(p.city, "nyc");
    assert.ok(p.author?.avatar && p.author.avatar.startsWith("/line/avatars/"), p.id + " must have official avatar");
  }
});

test("fetchNycParksFestivals filters cultural events, verifies photos >= 25KB, and attaches official NYC Parks avatar", async () => {
  const rss = `<?xml version="1.0"?><rss xmlns:event="http://www.nycgovparks.org/xml/events"><channel>
    <item>
      <title>Winter Lantern Festival</title>
      <link>http://www.nycgovparks.org/events/2026/12/18/winter-lantern</link>
      <description>Illuminated lantern display in Staten Island.</description>
      <event:startdate>2026-12-18</event:startdate>
      <event:location>Snug Harbor</event:location>
      <event:categories>Arts &amp; Culture</event:categories>
      <event:image>http://www.nycgovparks.org/images/lantern.jpg</event:image>
    </item>
    <item>
      <title>Morning Zumba Fitness</title>
      <link>http://www.nycgovparks.org/events/2026/12/18/zumba</link>
      <description>Workout class.</description>
      <event:startdate>2026-12-18</event:startdate>
      <event:location>Central Park</event:location>
      <event:categories>Fitness</event:categories>
      <event:image>http://www.nycgovparks.org/images/zumba.jpg</event:image>
    </item>
  </channel></rss>`;
  const fakeFetch = async (url, opts) => {
    if (opts?.method === "HEAD") {
      return { ok: true, headers: new Headers({ "content-type": "image/jpeg", "content-length": "52000" }) };
    }
    return { ok: true, text: async () => rss, headers: new Headers() };
  };
  const posts = await fetchNycParksFestivals(fakeFetch, NOW);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].source, "nycparks");
  assert.equal(posts[0].city, "nyc");
  assert.equal(posts[0].festivalEvent, true);
  assert.equal(posts[0].author.avatar, "/line/avatars/nycparks.jpg");
  assert.equal(lineRuleProblem(posts[0]), null);
});

test("fetchLiveDinePosts excludes out-of-town festivals (Rhythm & Vines, Accra) while keeping NYC pop-ups", async () => {
  const sampleDine = [
    {
      id: "fest-rhythm-vines",
      row: "festivals",
      title: "Rhythm & Vines",
      place: "Waiohika Estate, Gisborne, New Zealand", host: "Rhythm & Vines",
      when: "Dec 28 – 31",
      link: "https://www.rhythmandvines.co.nz",
      src: "https://www.rhythmandvines.co.nz/hero.jpg",
    },
    {
      id: "detty-accra-fw",
      row: "detty",
      title: "Accra Fashion Week",
      place: "Accra, Ghana", host: "Accra Fashion Week",
      when: "Dec 20 – 22",
      link: "https://accrafashionweek.org",
      src: "https://accrafashionweek.org/hero.jpg",
    },
    {
      id: "pop-loveshackfancy",
      row: "popups",
      title: "LoveShackFancy SoHo Holiday Shop",
      place: "462 Broome St, SoHo, New York", host: "LoveShackFancy",
      when: "Through Dec 24",
      link: "https://www.loveshackfancy.com",
      src: "https://www.loveshackfancy.com/soho.jpg",
    },
  ];
  const fakeFetch = async () => ({
    ok: true,
    json: async () => sampleDine,
    headers: new Headers({ "last-modified": "Fri, 18 Dec 2026 15:00:00 GMT" }),
  });
  const res = await fetchLiveDinePosts(fakeFetch, { now: NOW });
  assert.equal(res.ok, true);
  const ids = res.posts.map((p) => p.id);
  assert.ok(!ids.some((id) => /rhythm|accra/i.test(id)), "out-of-town festivals must be excluded: " + ids.join(","));
  const lsf = res.posts.find((p) => /loveshackfancy/i.test(p.id));
  assert.ok(lsf, "NYC SoHo pop-up should be included");
  assert.equal(lsf.city, "nyc");
  assert.equal(lsf.festivalEvent, true);
  assert.equal(lsf.author.avatar, "/line/avatars/loveshackfancy.jpg");
});

test("freshLadder puts fresh NYC around-town festivals at the very top above 4-day-old pinned posts and demotes out-of-town festivals", () => {
  const afro = {
    line: {
      id: "seed-featured-afrofuture-dezemba",
      featured: 1,
      createdAt: "2026-12-14T16:00:00.000Z",
      place: "Future Club, 1 Shiashie, Accra",
      city: "accra",
    },
  };
  const nybg = {
    line: {
      id: "seed-fest-nybg-train-show",
      featured: null,
      festivalEvent: true,
      city: "nyc",
      place: "New York Botanical Garden, Bronx, NY",
      createdAt: "2026-12-18T16:00:00.000Z",
      startsAt: "2026-12-18T15:00:00.000Z",
    },
  };
  const bbg = {
    line: {
      id: "seed-fest-bbg-lightscape",
      featured: null,
      festivalEvent: true,
      city: "nyc",
      place: "Brooklyn Botanic Garden, Brooklyn, NY",
      createdAt: "2026-12-18T16:00:00.000Z",
      startsAt: "2026-12-18T22:00:00.000Z",
    },
  };
  const rv = {
    line: {
      id: "seed-dn-fest-rhythm-vines",
      featured: null,
      festivalEvent: false,
      place: "Waiohika Estate, Gisborne, New Zealand",
      createdAt: "2026-12-16T20:07:15.213Z",
    },
  };
  assert.equal(isFestivalEvent(nybg.line), true);
  assert.equal(isLocalAroundTown(nybg.line), true);
  assert.equal(isLocalAroundTown(rv.line), false);
  assert.equal(isOutOfTownFestival(rv.line), true);

  const ordered = freshLadder([afro, rv, bbg, nybg], 0, NOW);
  assert.deepEqual(ordered.slice(0, 2).map((x) => x.line.id).sort(), ["seed-fest-bbg-lightscape", "seed-fest-nybg-train-show"]);
  assert.equal(ordered[2].line.id, "seed-featured-afrofuture-dezemba");
  assert.equal(ordered[3].line.id, "seed-dn-fest-rhythm-vines");
});

test("syncLiveLadder registers extra seeds so seedLines() serves fresh NYC festivals with current timestamps", async () => {
  resetLiveCache();
  const fakeFetch = async () => ({ ok: false, status: 503, headers: new Headers() });
  const state = await syncLiveLadder({}, { fetchFn: fakeFetch, now: NOW, force: true });
  assert.ok(state.counts.festivals >= 3);
  const lines = seedLines({ now: NOW });
  const nybg = lines.find((l) => l.id === "seed-fest-nybg-train-show");
  assert.ok(nybg);
  assert.equal(nybg.createdAt, new Date(NOW).toISOString());
  assert.equal(nybg.avatar_url, "/line/avatars/nybg.jpg");
  setExtraSeeds([]);
  resetLiveCache();
});
