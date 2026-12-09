import assert from "node:assert/strict";
import test from "node:test";
import { dedupeKey } from "@/lib/text";
import { chooseSourceUrl, dropReason, isOfficialHost, isStillOn, isWithdrawn } from "./verify";

test("official hosts are the school and its athletics site", () => {
  assert.equal(isOfficialHost("smith", "https://www.smith.edu/news-events/events/concert"), true);
  assert.equal(isOfficialHost("smith", "https://smithpioneers.com/sports/wsoc/2026-27/schedule"), true);
  assert.equal(isOfficialHost("smith", "https://smith.campusgroups.com/ical/smith/ical_smith.ics"), true);
  assert.equal(isOfficialHost("smith", "https://evil.campusgroups.com/ical/other/ical_other.ics"), false);
  assert.equal(isOfficialHost("amherst", "https://thehub.amherst.edu/events.rss"), true);
  assert.equal(isOfficialHost("hampshire", "https://engage.hampshire.edu/events.ics"), true);
  assert.equal(isOfficialHost("bu", "https://butodayevents.bu.edu/event/open-house"), true);
});

test("a calendar link prefers the event page on the school domain", () => {
  const source = { url: "https://events.mtholyoke.edu/api/2/events?start={start}&days={days}" };
  assert.equal(chooseSourceUrl("mtholyoke", "https://events.mtholyoke.edu/event/concert", source), "https://events.mtholyoke.edu/event/concert");
  assert.equal(chooseSourceUrl("mtholyoke", "https://facebook.com/events/1", source), "https://events.mtholyoke.edu/");
});

test("canceled and postponed listings are withdrawn", () => {
  assert.equal(isWithdrawn("Concert", "Bring a chair.", null), false);
  assert.equal(isWithdrawn("Concert canceled", null, null), true);
  assert.equal(isWithdrawn("Concert", "This event has been postponed.", null), true);
  assert.equal(isWithdrawn("Concert", "See you there.", "CANCELLED"), true);
});

test("an event that has ended is past, and one in progress is not", () => {
  const now = Date.parse("2026-12-09T18:00:00Z");
  assert.equal(isStillOn(now - 3_600_000, now + 3_600_000, now), true);
  assert.equal(isStillOn(now - 7_200_000, now - 3_600_000, now), false);
  assert.equal(isStillOn(now + 3_600_000, null, now), true);
  assert.equal(dropReason({ title: "Talk", startMs: now - 7_200_000, endMs: now - 3_600_000 }, true, now), "past");
  assert.equal(dropReason({ title: "Talk", startMs: now + 3_600_000, endMs: null, status: "postponed" }, true, now), "canceled");
  assert.equal(dropReason({ title: "Talk", startMs: now + 3_600_000, endMs: null }, false, now), "unofficial");
});

test("the same long title at the same minute is one cross-listed event", () => {
  const start = Date.parse("2026-12-15T20:00:00Z");
  const title = "Five College Orchestra winter concert";
  assert.equal(dedupeKey("amherst", title, start), dedupeKey("smith", title, start));
  assert.notEqual(dedupeKey("amherst", "Lunch", start), dedupeKey("smith", "Lunch", start));
});
