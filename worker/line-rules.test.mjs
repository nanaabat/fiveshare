import test from "node:test";
import assert from "node:assert/strict";
import { LINE_LIMITS, sentences, isOneSentence, mediaCaptionOk, splitIntoLines } from "./line-rules.mjs";
import seed from "../config/line-seed.json" with { type: "json" };

test("limits match X for text and one line for media", () => {
  assert.equal(LINE_LIMITS.text, 280);
  assert.equal(LINE_LIMITS.media, 42);
});

test("sentences split on terminal punctuation and newlines, not abbreviations", () => {
  assert.deepEqual(sentences("land bar opens tuesday. reservations only!"), ["land bar opens tuesday.", "reservations only!"]);
  assert.deepEqual(sentences("knicks vs. spurs on dec. 25"), ["knicks vs. spurs on dec. 25"]);
  assert.deepEqual(sentences("one\ntwo"), ["one", "two"]);
  assert.equal(isOneSentence("This is going to work!"), true);
  assert.equal(isOneSentence("wow. so good"), false);
});

test("media captions are one sentence on one line", () => {
  assert.equal(mediaCaptionOk("land bar opens in tribeca tuesday."), true);
  assert.equal(mediaCaptionOk("land bar opens tuesday. book now."), false);
  assert.equal(mediaCaptionOk("x".repeat(43)), false);
});

test("long drafts become a chain of lines", () => {
  const t = "land bar opens in tribeca tuesday. upstairs, tanaka serves wagyu omakase with two seatings a night. reservations only.";
  const media = splitIntoLines(t, true);
  assert.equal(media[0], "land bar opens in tribeca tuesday.");
  assert.ok(media.slice(1).every((l) => l.length <= 280));
  assert.equal(media.join(" "), t);
  const long = splitIntoLines("word ".repeat(120), false);
  assert.ok(long.length >= 3 && long.every((l) => l.length <= 280));
  const cut = splitIntoLines("a very long single sentence that keeps going well past one line of caption text", true);
  assert.ok(cut[0].length <= 42 && !cut[0].endsWith(" "));
});

test("every live seeded caption obeys the media rule", () => {
  for (const p of seed.posts.filter((x) => !x.hold)) assert.ok(mediaCaptionOk(p.caption), p.id + ": " + p.caption);
});
