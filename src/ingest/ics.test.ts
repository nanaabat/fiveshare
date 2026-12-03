import assert from "node:assert/strict";
import test from "node:test";
import { parseSmithWhen } from "./smith";
import { icsToNormalized, unfoldIcs } from "./ics";
import { zonedToMs } from "@/lib/time";
import type { CalendarSource } from "@/lib/config";

const source: CalendarSource = {
  id: "test",
  schoolId: "smith",
  type: "ical",
  priority: 1,
  enabled: true,
  label: "Test",
  url: "https://example.edu/cal.ics",
  notes: "",
};

test("unfolds folded iCal lines", () => {
  const raw = "SUMMARY:Presiden\r\n t's Challenge\r\n";
  assert.equal(unfoldIcs(raw).includes("President's Challenge"), true);
});

test("keeps an in-window iCal event and drops an old one", () => {
  const start = zonedToMs(2026, 12, 3, 16, 0, "America/New_York");
  const windowStart = zonedToMs(2026, 12, 3, 0, 0, "America/New_York");
  const windowEnd = zonedToMs(2026, 12, 10, 0, 0, "America/New_York");
  const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:abc@example
DTSTART;TZID=America/New_York:20261203T160000
DTEND;TZID=America/New_York:20261203T173000
SUMMARY:Fencing practice
LOCATION:Middleton Gym
DESCRIPTION:Bring a mask\\, please.
CATEGORIES:Athletics,Club
URL:https://example.edu/fencing
END:VEVENT
BEGIN:VEVENT
UID:old@example
DTSTART;VALUE=DATE:20130608
SUMMARY:Old forum
END:VEVENT
END:VCALENDAR`;
  const parsed = icsToNormalized(source, ics, windowStart, windowEnd);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].title, "Fencing practice");
  assert.equal(parsed.events[0].location, "Middleton Gym");
  assert.equal(parsed.events[0].category, "Athletics");
  assert.equal(parsed.events[0].startMs, start);
  assert.match(parsed.events[0].description || "", /mask, please/);
});

test("converts an Eastern clock time to UTC", () => {
  const midnight = zonedToMs(2026, 12, 3, 0, 0, "America/New_York");
  assert.equal(new Date(midnight).toISOString(), "2026-12-03T05:00:00.000Z");
  const evening = zonedToMs(2026, 12, 3, 18, 0, "America/New_York");
  assert.equal(new Date(evening).toISOString(), "2026-12-03T23:00:00.000Z");
});

test("parses a Smith listing time", () => {
  const when = parseSmithWhen("Thursday, December 3, 2026 | 6-7:30 p.m.");
  assert.ok(when);
  assert.equal(when.allDay, false);
  assert.equal(when.startMs, zonedToMs(2026, 12, 3, 18, 0, "America/New_York"));
  assert.equal(when.endMs, zonedToMs(2026, 12, 3, 19, 30, "America/New_York"));
});
