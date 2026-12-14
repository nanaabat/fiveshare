import assert from "node:assert/strict";
import test from "node:test";
import { autoShortName, cuteLineName } from "./line-names";

test("official names shorten, and the map can override them", () => {
  assert.equal(autoShortName("George Washington University"), "george washington uni");
  assert.equal(autoShortName("Mount Holyoke College"), "mount holyoke c");
  assert.equal(autoShortName("University of Georgia"), "georgia uni");
  assert.equal(autoShortName("Massachusetts Institute of Technology"), "massachusetts technology i");
  assert.equal(autoShortName("turkson"), "turkson");
  assert.equal(autoShortName("Nana Aba"), "nana aba");
  assert.equal(cuteLineName({ school: "gwu", name: "George Washington University" }), "gw");
  assert.equal(cuteLineName({ school: "harvard", name: "Harvard University", body: "Harvard vs. Yale (Men's Basketball)" }), "harvard hoops");
  assert.equal(cuteLineName({ school: "harvard", name: "Harvard University", body: "Oh Yoko!" }), "harvard");
});
