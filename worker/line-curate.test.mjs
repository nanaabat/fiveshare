import assert from "node:assert/strict";
import test from "node:test";
import { canSee21, curateLadder } from "./line-curate.mjs";

const img = "https://fiveshare.pages.dev/media/fs/h/abc.jpg";
const line = (body, extra = {}) => ({ id: body.slice(0, 12), userId: "src-feed", body, school: "bu", world: "bu", createdAt: "2026-12-14T12:00:00.000Z", eventId: "bu-1", image_url: img, ...extra });

test("sports and arts stay; a dry panel is hidden, with no school boost", () => {
  const rows = [
    line("Infectious Diseases Grand Rounds: evidence-based vaccination", { school: "duke", world: "duke", id: "rounds" }),
    line("Duke vs. Campbell (Men's Basketball)\nMen's Basketball at Duke", { school: "duke", world: "duke", id: "hoops", createdAt: "2026-12-13T12:00:00.000Z" }),
    line("Mindful Moment\nEvery Tuesday", { school: "duke", world: "duke", id: "mind" }),
    line("Arneis Quartet\nBoston University presents a recital", { id: "quartet" }),
  ];
  const { kept, hidden } = curateLadder(rows);
  assert.equal(kept[0].line.id, "hoops");
  assert.equal(kept[0].curation.category, "sports");
  assert.equal(kept[0].curation.reason.includes("current five"), false);
  assert.equal(hidden.some((h) => h.id === "mind"), true);
  assert.equal(hidden.some((h) => h.id === "rounds" && h.category === "academic"), true);
  assert.equal(kept.some((k) => k.line.id === "quartet"), true);
});

test("a logo or flyer image is hidden; an editorial photo ranks above text only", () => {
  const rows = [
    line("Jazz Ensemble I", { id: "text", image_url: null }),
    line("Jazz Ensemble II", { id: "logo", image_url: "https://fiveshare.pages.dev/media/ig/logo.jpg" }),
    line("Jazz Ensemble III", { id: "flyer", image_url: "https://example.com/spring-flyer.png" }),
    line("Shared Student Recital", { id: "photo" }),
  ];
  const { kept, hidden } = curateLadder(rows);
  assert.equal(hidden.some((h) => h.id === "logo" && /logo/.test(h.reason)), true);
  assert.equal(hidden.some((h) => h.id === "flyer"), true);
  assert.ok(kept.findIndex((k) => k.line.id === "photo") < kept.findIndex((k) => k.line.id === "text"));
  assert.match(kept.find((k) => k.line.id === "photo").curation.reason, /editorial/);
});

test("alcohol and odds stay hidden until the viewer is a verified student", () => {
  const rows = [
    line("818 tasting on the yard", { id: "sip", school: "nyu", world: "nyu" }),
    line("Point spread watch party for the rivalry game", { id: "bet", school: "harvard", world: "harvard" }),
  ];
  const closed = curateLadder(rows);
  assert.equal(closed.kept.length, 0);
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
  assert.equal(kept.some((k) => k.line.id === "jazz"), true);
  assert.equal(kept.some((k) => k.line.id === "grades"), false);
  assert.equal(kept.some((k) => k.line.id === "lights"), false);
  assert.match(hidden.find((h) => h.id === "lights").reason, /East Coast/);
});

test("a company source ranks with the same rules as a school", () => {
  const { kept, hidden } = curateLadder([
    line("Rhode pop-up on Newbury\nSaturday 2pm https://rhode.example", { id: "popup", school: "rhode", world: "rhode", eventId: null }),
    line("Departmental Ledger Review\nhttps://example.edu", { id: "ledger", school: "rhode", world: "rhode", eventId: null }),
  ]);
  assert.equal(kept.some((k) => k.line.id === "popup" && k.curation.category === "brand"), true);
  assert.equal(hidden.some((h) => h.id === "ledger"), true);
});

test("a post with no date and no link is hidden", () => {
  const { hidden } = curateLadder([line("Should we talk to chatbots?", { eventId: null, id: "chat", school: "harvard", world: "harvard" })]);
  assert.equal(hidden[0].category, "undated");
});

test("a person's own Line is never hidden for having no event, date or link", () => {
  const { kept, hidden } = curateLadder([line("Becoming obsessed", { eventId: null, id: "me1", userId: "u-123", school: "local", world: "all" })]);
  assert.equal(hidden.length, 0);
  assert.equal(kept[0].line.id, "me1");
});
