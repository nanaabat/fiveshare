import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSlides, hourLabel, dayLabel, slideImageUrls, wrappedSeason, wrappedAvailable, type WrappedApi } from "./wrapped-model";

const empty: WrappedApi = {
  year: 2026, generatedAt: "2026-12-15T12:00:00.000Z", hasData: false,
  user: { name: "Jesse N", username: "jesse", avatarUrl: null, joinedAt: "2026-02-01T00:00:00.000Z" },
  lines: { count: 0, photos: 0, loves: 0, perMonth: Array(12).fill(0) }, topLine: null, seals: { given: 0, received: 0 }, people: [],
  chains: { joined: 0, shared: 0, direct: 0, biggestPeople: 0 }, tapIns: { count: 0, events: [] }, spots: [], followers: { gained: 0, total: 0 },
  rhythm: { total: 0, byMonth: Array(12).fill(0), byWeekday: Array(7).fill(0), byHour: Array(24).fill(0), topMonth: null, topWeekday: null, topHour: null, busiestDay: null },
};
const NOW = Date.parse("2026-12-15T12:00:00Z");
const kinds = (d: WrappedApi, r?: Parameters<typeof buildSlides>[1]) => buildSlides(d, r, NOW).map((s) => s.kind);

test("no data, no slides", () => { assert.deepEqual(kinds(empty), []); });

test("a slide with empty data is skipped", () => {
  const only = { ...empty, hasData: true, lines: { ...empty.lines, count: 3 } };
  assert.deepEqual(kinds(only), ["intro", "lines"], "no summary until there are at least two real slides");
  const withSeals = { ...only, seals: { given: 0, received: 4 } };
  assert.deepEqual(kinds(withSeals), ["intro", "lines", "seals", "summary"]);
  assert.ok(!kinds({ ...withSeals, followers: { gained: 0, total: 9 } }).includes("followers"), "followers total alone is not a Wrapped slide");
  assert.ok(!kinds({ ...withSeals, rhythm: { ...empty.rhythm, total: 2, topMonth: 4 } }).includes("rhythm"), "too little activity for a rhythm slide");
});

test("a full year produces every slide in order", () => {
  const full: WrappedApi = {
    ...empty, hasData: true,
    lines: { count: 40, photos: 6, loves: 120, perMonth: Array(12).fill(3) },
    topLine: { id: "t", body: "best line", imageUrl: null, seals: 9, loves: 30, createdAt: "2026-05-01T00:00:00.000Z" },
    seals: { given: 55, received: 80 }, chains: { joined: 7, shared: 6, direct: 1, biggestPeople: 12 },
    tapIns: { count: 3, events: [{ id: "e1", title: null, startIso: null, place: null, at: "2026-11-01T00:00:00.000Z" }, { id: "e2", title: "Logged title", startIso: "2027-01-01T00:00:00.000Z", place: "Somewhere, MA", at: "2026-11-02T00:00:00.000Z" }, { id: "e3", title: "Old gig", startIso: "2026-03-01T00:00:00.000Z", place: null, at: "2026-02-02T00:00:00.000Z" }] },
    spots: [{ name: "Tatte Bakery", kind: "cafe", count: 4 }],
    people: [{ name: "Ama", username: "ama", avatarUrl: null, given: 5, received: 9, total: 14 }],
    followers: { gained: 21, total: 80 },
    rhythm: { ...empty.rhythm, total: 200, byMonth: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 90], topMonth: 11, topWeekday: 5, topHour: 21, busiestDay: { date: "2026-12-03", count: 14 } },
  };
  const info = (id: string) => (id === "e1" ? { title: "Jazz at the Lab", imageUrl: "https://x/j.jpg", venue: "The Lab, Boston", startMs: Date.parse("2026-12-01T00:00:00Z") } : id === "e2" ? { title: "Feed title wins", imageUrl: null, venue: null, startMs: null } : null);
  const slides = buildSlides(full, info, NOW);
  assert.deepEqual(slides.map((s) => s.kind), ["intro", "lines", "topline", "seals", "chains", "tapins", "spots", "rhythm", "people", "followers", "summary"]);
  const tap = slides.find((s) => s.kind === "tapins")!; if (tap.kind !== "tapins") throw 0;
  assert.equal(tap.count, 3);
  assert.equal(tap.past, 2, "e1 (feed start) and e3 (logged start) already happened; e2 is in 2027");
  assert.deepEqual(tap.tiles.map((t) => t.title), ["Jazz at the Lab", "Feed title wins", "Old gig"], "photos first, feed titles beat logged ones");
  assert.deepEqual(slideImageUrls(tap), ["https://x/j.jpg", null, null]);
  const spots = slides.find((s) => s.kind === "spots")!; if (spots.kind !== "spots") throw 0;
  assert.deepEqual(spots.items, [{ name: "Tatte Bakery", n: 4 }, { name: "Somewhere", n: 1 }, { name: "The Lab", n: 1 }], "plan spots + venues of events you tapped in to (feed venue, else the logged place)");
  const rh = slides.find((s) => s.kind === "rhythm")!; if (rh.kind !== "rhythm") throw 0;
  assert.equal(rh.month, "December"); assert.equal(rh.weekday, "Fridays"); assert.equal(rh.hour, "9 PM"); assert.equal(rh.busiest, "Dec 3 · 14 things");
  const sum = slides.at(-1)!; if (sum.kind !== "summary") throw 0;
  assert.deepEqual(sum.people, ["@ama"]); assert.equal(sum.stats.length, 6); assert.equal(sum.stats[0].label, "lines");
  const lines = slides[1]; if (lines.kind !== "lines") throw 0;
  assert.equal(lines.pace, "a new line every 8 days", "317 days since joining / 40 lines");
});

test("small labels", () => {
  assert.equal(hourLabel(0), "12 AM"); assert.equal(hourLabel(12), "12 PM"); assert.equal(hourLabel(15), "3 PM");
  assert.equal(dayLabel("2026-10-03"), "Oct 3");
});
test("Wrapped season: nothing before 30 Dec 2026 local, 2026 from then, last year in January, closed from 1 Feb 2027", () => {
  assert.equal(wrappedSeason(new Date(2026, 11, 15)), null);
  assert.equal(wrappedSeason(new Date(2026, 11, 29, 23, 59, 59)), null);
  assert.equal(wrappedSeason(new Date(2026, 11, 30, 0, 0, 0)), 2026);
  assert.equal(wrappedSeason(new Date(2027, 0, 5)), 2026);
  assert.equal(wrappedSeason(new Date(2027, 0, 31, 23, 59)), 2026);
  assert.equal(wrappedSeason(new Date(2027, 1, 1)), null);
  assert.equal(wrappedSeason(new Date(2026, 6, 1)), null);
});
test("the gate is the person's local midnight, not UTC", () => {
  // the same instant is 29 Dec in New York and 30 Dec in Auckland: availability follows the machine's own calendar (Date uses local time)
  assert.equal(wrappedAvailable(new Date(2026, 11, 30)), true);
  assert.equal(wrappedAvailable(new Date(2026, 11, 29, 23, 59)), false);
});
