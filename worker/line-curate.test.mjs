import assert from "node:assert/strict";
import test from "node:test";
import { canSee21, curateLadder, fiveConfig } from "./line-curate.mjs";

const img = "https://example.com/photo.jpg";
const line = (body, extra = {}) => ({ id: body.slice(0, 12), body, school: "bu", world: "bu", createdAt: "2026-12-14T12:00:00.000Z", eventId: "bu-1", image_url: img, ...extra });

test("current five and sports outrank a dry panel, which is hidden", () => {
  const rows = [
    line("Infectious Diseases Grand Rounds: evidence-based vaccination", { school: "duke", world: "duke", id: "rounds" }),
    line("Duke vs. Campbell (Men's Basketball)\nMen's Basketball at Duke", { school: "duke", world: "duke", id: "hoops", createdAt: "2026-12-13T12:00:00.000Z" }),
    line("Arneis Quartet\nBoston University presents a recital", { id: "quartet" }),
  ];
  const { kept, hidden } = curateLadder(rows, { now: Date.parse("2026-12-14T18:00:00.000Z") });
  assert.equal(kept[0].line.id, "hoops");
  assert.equal(kept[0].curation.category, "sports");
  assert.match(kept[0].curation.reason, /current five/);
  assert.equal(hidden.some((h) => h.id === "rounds" && h.category === "academic"), true);
  assert.equal(kept.some((k) => k.line.id === "quartet"), true);
});

test("alcohol and odds stay hidden until the viewer is a verified student", () => {
  const rows = [
    line("818 tasting on the yard", { id: "sip", school: "nyu", world: "nyu" }),
    line("Point spread watch party for the rivalry game", { id: "bet", school: "harvard", world: "harvard" }),
  ];
  const closed = curateLadder(rows);
  assert.equal(closed.kept.length, 0);
  assert.equal(closed.hidden.length, 2);
  const open = curateLadder(rows, { viewer: { verified: 1, verified_type: "student" } });
  assert.equal(open.kept.length, 2);
  assert.equal(canSee21({ verified: 1, verified_type: "school" }), false);
  assert.equal(canSee21(null), false);
});

test("southeast campus noise is hidden; east coast arts stay", () => {
  const rows = [
    line("Online Grades due by 4:00 p.m.", { school: "fsu", world: "fsu", id: "grades" }),
    line("Winter WonderLights at the botanical garden", { school: "uga", world: "uga", id: "lights" }),
    line("Jazz Ensemble I\nstudent works", { school: "umass", world: "umass", id: "jazz" }),
  ];
  const { kept, hidden } = curateLadder(rows);
  assert.equal(kept.map((k) => k.line.id).includes("jazz"), true);
  assert.equal(kept.map((k) => k.line.id).includes("grades"), false);
  assert.equal(kept.map((k) => k.line.id).includes("lights"), false);
  assert.equal(hidden.find((h) => h.id === "lights").reason.includes("East Coast"), true);
});

test("swapping the current five is config, not a code change", () => {
  const onlyYale = { ...fiveConfig, current: [{ id: "yale", name: "Yale" }] };
  const rows = [line("Duke vs. Campbell (Men's Basketball)", { school: "duke", world: "duke", id: "duke" })];
  const ranked = curateLadder(rows, { config: onlyYale });
  assert.equal(ranked.kept[0].curation.reason.includes("current five"), false);
  assert.equal(ranked.kept[0].curation.category, "sports");
});

test("a post with no date and no link is hidden", () => {
  const { hidden } = curateLadder([line("Should we talk to chatbots?", { eventId: null, id: "chat", school: "harvard", world: "harvard" })]);
  assert.equal(hidden[0].category, "undated");
});
