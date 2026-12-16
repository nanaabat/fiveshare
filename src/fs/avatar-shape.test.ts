import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

/* Jesse, Dec 16 2026: every profile picture is a perfect circle, whatever the source image. One shared style owns the shape
   (src/app/avatar.css). This test fails when a profile-picture class in the Line, Dine/Wine, chains, requests, composer or invite
   code is not covered by it. */
const css = readFileSync(new URL("../app/avatar.css", import.meta.url), "utf8");
const FILES = ["nana-line.tsx", "line-groupchain-ui.tsx", "invite-landing.tsx", ...readdirSync(new URL("./", import.meta.url)).filter((f) => /^wine-.*\.tsx$/.test(f))];
/* Not profile pictures, or outside this rule on purpose (reported to Jesse): */
const NOT_AVATARS = new Set(["ii1-msgs__avatar-fallback", "ii1-line-yours__profile-link", "ii1-line-dock__avatar--init"]);

test("shared avatar rule is a circle that clips and covers", () => {
  assert.match(css, /border-radius:\s*50% !important/);
  assert.match(css, /overflow:\s*hidden !important/);
  assert.match(css, /object-fit:\s*cover !important/);
  assert.match(css, /aspect-ratio:\s*1 \/ 1/);
  assert.match(css, /#EAEAEC/);
});

test("every avatar class in the feeds uses the shared circle", () => {
  const missing: string[] = [];
  for (const f of FILES) {
    const s = readFileSync(new URL("./" + f, import.meta.url), "utf8");
    for (const m of s.matchAll(/className=\{?"([^"]+)"/g)) for (const c of m[1].split(/\s+/)) {
      if (!/(avatar|__av$|-av$|faces__av)/.test(c) || NOT_AVATARS.has(c)) continue;
      if (!new RegExp("\\." + c.replace(/[-_]/g, (x) => x) + "\\b").test(css)) missing.push(f + ": " + c);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("Line never uses the old black-person placeholder", () => {
  for (const f of ["nana-line.tsx", "line-groupchain-ui.tsx", "wine-feed.tsx"]) assert.ok(!/liveLineFallbackAv\(/.test(readFileSync(new URL("./" + f, import.meta.url), "utf8")), f);
  assert.ok(readdirSync(new URL("../app/", import.meta.url)).includes("avatar.css"));
});

/* Exception (Jesse, Dec 16 evening): "Don't change it to circle for prime … Filleted square". Dine/Wine brand-account logos keep the
   filleted square from before (0.65rem radius, 2.15rem size). Everything else stays a circle. */
test("brand logos on Dine/Wine are the one explicit filleted-square exception", () => {
  assert.match(css, /\.wf-av\.wf-av--brand, \.wf-av\.wf-av--brand > img \{ border-radius: 0\.65rem !important; \}/);
  const wine = readFileSync(new URL("../app/wine-feed.css", import.meta.url), "utf8");
  assert.match(wine, /\.wf-av \{ width: 2\.15rem; height: 2\.15rem; border-radius: 0\.65rem;/);
  const others = css.replace(/\.wf-av\.wf-av--brand[^}]*\}/g, "");
  assert.ok(!/border-radius:\s*(?!50%)/.test(others.replace(/border-radius:\s*50% !important/g, "")), "another non-circle radius in avatar.css");
  const feed = readFileSync(new URL("./wine-feed.tsx", import.meta.url), "utf8");
  assert.match(feed, /isBrandAvatar\(src\) \? " wf-av--brand" : ""/);
});
