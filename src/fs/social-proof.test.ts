import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { realFaces, isFakeFace, adjacentDistinct, likerKey } from "./social-proof";
import catalog from "./wine-catalog.json";

const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("seeded, example and fake likers never pass", () => {
  assert.equal(isFakeFace({ id: "seed-ama", avatarUrl: "/x.jpg" }), true);
  assert.equal(isFakeFace({ id: "example:jo" }), true);
  assert.equal(isFakeFace({ id: "u1", avatarUrl: "/wine-example/avatar/ama.jpg" }), true);
  assert.equal(isFakeFace({ id: "", avatarUrl: "/a.jpg" }), true);
  assert.equal(isFakeFace(null), true);
  assert.equal(isFakeFace({ id: "u_8f2", avatarUrl: "https://five.omanano.com/media/p/1.jpg" }), false);
  assert.equal(isFakeFace({ id: 42, avatarUrl: null }), false);
});

test("real faces are deduped and keep their order", () => {
  const f = realFaces([{ id: "a" }, { id: "seed-b" }, { id: "a" }, { id: "c", avatarUrl: "/wine-example/avatar/jo.jpg" }, { id: "d" }]);
  assert.deepEqual(f.map((x) => x.id), ["a", "d"]);
  assert.deepEqual(realFaces(undefined), []);
});

test("dine/wine cards: no fabricated liker faces, and no two adjacent cards share a liker set", () => {
  const posts = (catalog as { posts: { engagement?: { faces?: { id?: string; avatarUrl?: string }[] } }[] }).posts;
  assert.ok(posts.length > 10);
  const sets = posts.map((p) => realFaces(p.engagement?.faces).slice(0, 3));
  for (const s of sets) for (const f of s) assert.ok(!/wine-example\/avatar/.test(f.avatarUrl || ""), "example avatar rendered as a liker");
  assert.ok(adjacentDistinct(sets));
});

test("ladder cards: going faces come only from real D1 attendees, never repeated placeholder people", () => {
  const api = [
    { attendees: [{ id: "u1", avatarUrl: "/a.jpg" }, { id: "seed-x", avatarUrl: "/s.jpg" }] },
    { attendees: [{ id: "u2", avatarUrl: "/b.jpg" }] },
    { attendees: [] },
    { attendees: [{ id: "example-ama", avatarUrl: "/wine-example/avatar/ama.jpg" }] },
    { attendees: [] },
  ];
  const sets = api.map((r) => realFaces(r.attendees).slice(-3).reverse());
  assert.deepEqual(sets.map(likerKey), ["u1", "u2", "", "", ""]);
  assert.ok(adjacentDistinct(sets));
  assert.equal(adjacentDistinct([[{ id: "u1" }], [{ id: "u1" }]]), false);
});

test("no hard-coded liker stacks in the feeds", () => {
  for (const f of ["./wine-feed.tsx", "./nana-line.tsx", "./line-groupchain-ui.tsx"]) {
    const s = src(f);
    assert.ok(!/const AVATARS\s*=/.test(s), f + " has a hard-coded AVATARS list");
    assert.ok(!/wf-stack[^\n]*wine-example\/avatar/.test(s), f + " renders example people in a liker stack");
    assert.ok(!/eng-faces[^\n]*wine-example\/avatar/.test(s), f + " renders example people in a going stack");
  }
  assert.match(src("./wine-feed.tsx"), /realFaces\(/);
  assert.match(src("./nana-line.tsx"), /realFaces\(tap\?\.attendees\)/);
});
