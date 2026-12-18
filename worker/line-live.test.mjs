import test from "node:test";
import assert from "node:assert/strict";
import { fetchLiveDinePosts, fetchNycParksFestivals, curatedFestivals, syncLiveLadder, resetLiveCache } from "./line-live.mjs";
import { seedLines, setExtraSeeds } from "./line-seed.mjs";

const NOW = Date.parse("2026-12-18T16:00:00.000Z");

test("curatedFestivals returns active verified NYC around-town festivals and drops expired ones", () => {
  const active = curatedFestivals(NOW);
  assert.ok(active.length >= 2);
  assert.ok(active.every((p) => p.festivalEvent === true && p.city === "nyc" && /^https:\/\//.test(p.sourceUrl)));
  const expired = curatedFestivals(Date.parse("2027-02-01T00:00:00.000Z"));
  assert.equal(expired.length, 0);
});

test("fetchNycParksFestivals keeps cultural festivals with verified photos and rejects fitness/kids/broken images", async () => {
  const xml = `<rss><channel>
    <item>
      <title>Zumba Gold</title>
      <link>http://www.nycgovparks.org/events/2026/12/18/zumba-gold</link>
      <event:startdate>2026-12-18</event:startdate>
      <event:location>Rec Center</event:location>
      <event:image>http://www.nycgovparks.org/common_images/events/zumba.jpg</event:image>
      <event:categories>Dance | Fitness</event:categories>
    </item>
    <item>
      <title>Winter Solstice Lantern Festival</title>
      <link>http://www.nycgovparks.org/events/2026/12/19/winter-solstice-lantern-festival</link>
      <event:startdate>2026-12-19</event:startdate>
      <event:location>Central Park</event:location>
      <event:image>http://www.nycgovparks.org/common_images/events/lantern.jpg</event:image>
      <event:categories>Festivals | Winter Holidays</event:categories>
      <description>Evening lantern walk and live brass in Central Park.</description>
    </item>
    <item>
      <title>Broken Photo Festival</title>
      <link>http://www.nycgovparks.org/events/2026/12/19/broken-photo-festival</link>
      <event:startdate>2026-12-19</event:startdate>
      <event:location>Prospect Park</event:location>
      <event:image>http://www.nycgovparks.org/common_images/events/broken.jpg</event:image>
      <event:categories>Festivals</event:categories>
    </item>
  </channel></rss>`;
  const mockFetch = async (url, opts) => {
    if (opts?.method === "HEAD") {
      if (url.includes("lantern.jpg")) return { ok: true, headers: new Headers({ "content-type": "image/jpeg", "content-length": "85000" }) };
      return { ok: false, headers: new Headers({ "content-type": "text/html" }) };
    }
    return { ok: true, text: async () => xml };
  };
  const out = await fetchNycParksFestivals(mockFetch, NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].city, "nyc");
  assert.equal(out[0].festivalEvent, true);
  assert.match(out[0].sourceUrl, /^https:\/\//);
  assert.match(out[0].imageUrl, /^https:\/\//);
});

test("syncLiveLadder fetches live Dine items, caches by TTL, and replaces stale pool posts with same id", async () => {
  resetLiveCache();
  let calls = 0;
  const fakeItems = [
    {
      id: "fest-rhythm-vines",
      kind: "fest",
      row: "festivals",
      title: "Rhythm & Vines",
      when: "Dec 28 – 31",
      start: "2026-12-28T05:00:00Z",
      place: "Waiohika Estate, Gisborne, New Zealand",
      host: "Rhythm & Vines",
      tix: "https://rhythmandvines.co.nz/",
      snippet: "Four days of live music and camping for New Year's Eve."
    },
    {
      id: "detty-wizkid-ddfest",
      kind: "music",
      row: "detty",
      title: "Wizkid at Detty December Fest",
      start: "2026-12-19T20:00:00Z",
      place: "Detty December Village, Lagos",
      host: "Wizkid",
      video: "yO6DYZLzwC8",
      url: "https://punchng.com/lagos-december-events/",
      snippet: "Wizkid headlines Detty December Fest in Lagos."
    }
  ];
  const mockFetch = async (url) => {
    calls += 1;
    if (url.includes("items.json")) {
      return { ok: true, headers: new Headers({ etag: '"v2"' }), json: async () => fakeItems };
    }
    return { ok: false, text: async () => "" };
  };
  try {
    const r1 = await syncLiveLadder({}, { fetchFn: mockFetch, now: NOW });
    assert.equal(r1.live, true);
    assert.equal(r1.counts.dine, 2);
    assert.equal(calls, 2); // items.json + nyc parks rss
    const r2 = await syncLiveLadder({}, { fetchFn: mockFetch, now: NOW + 60_000 });
    assert.equal(calls, 2); // served from 10-min cache
    assert.equal(r2.refreshedAt, r1.refreshedAt);
    const lines = seedLines({ now: NOW });
    const rv = lines.filter((l) => l.id === "seed-dn-fest-rhythm-vines");
    assert.equal(rv.length, 1); // deduped: live replaced static pool
    assert.equal(rv[0].createdAt, new Date(NOW).toISOString());
    const wiz = lines.find((l) => l.id === "seed-dn-detty-wizkid-ddfest");
    assert.ok(wiz);
    assert.equal(wiz.festivalEvent, true);
    assert.equal(wiz.card.video.id, "yO6DYZLzwC8");
  } finally {
    setExtraSeeds([]);
    resetLiveCache();
  }
});
