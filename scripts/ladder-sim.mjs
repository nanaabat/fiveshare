// Local simulation of GET /api/line paging (no network, no D1): seeds + pool -> curateLadder -> pageOf.
import { seedLines } from "../worker/line-seed.mjs";
import { curateLadder } from "../worker/line-curate.mjs";
import { pageOf, isVideoLine } from "../worker/line-page.mjs";
const seeds = typeof seedLines === "function" ? seedLines() : null;
if (!seeds) { console.log("no seedLines export"); process.exit(0); }
const ranked = curateLadder(seeds, { viewer: null, rank: true });
const seed = Number(process.argv[2] || 0);
for (let c = 0; c < 60; c += 20) {
  const pg = pageOf(ranked.kept, { cursor: c, limit: 20, seed });
  const v = pg.page.filter((it) => isVideoLine(it.line)).length;
  console.log("page", c / 20 + 1, "videos", v + "/20", pg.page.map((it) => (isVideoLine(it.line) ? "V:" : "") + it.line.id.replace("seed-", "")).join(" "));
}
console.log("total", ranked.kept.length, "videos total", ranked.kept.filter((it) => isVideoLine(it.line)).length);
