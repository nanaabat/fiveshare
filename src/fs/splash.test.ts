import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { splashLayout, splashSvg, SPLASH_COLORS, FIVE5_W, GLOW, WM_SCALE } from "./splash-art";
import { SPLASH_BOOT } from "./splash-boot";
import devices from "./splash-devices.json";

type Env = { ua?: string; standalone?: boolean; url?: string; seen?: boolean; reduced?: boolean; nav?: string };
function run(env: Env) {
  const u = new URL(env.url || "https://five.omanano.com/");
  const store: Record<string, string> = env.seen ? { fs_splash: "1" } : {};
  const classes = new Set<string>(); const attrs: Record<string, string> = {};
  const ctx = {
    document: { documentElement: { classList: { add: (c: string) => classes.add(c) }, setAttribute: (k: string, v: string) => { attrs[k] = v; } } },
    location: u, URLSearchParams,
    navigator: { userAgent: env.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", standalone: env.standalone },
    matchMedia: (q: string) => ({ matches: /reduce/.test(q) ? !!env.reduced : /standalone/.test(q) ? false : false }),
    window: {} as Record<string, unknown>,
    performance: { getEntriesByType: () => [{ type: env.nav || "navigate" }] },
    sessionStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
  };
  ctx.window = ctx; vm.runInNewContext(SPLASH_BOOT, ctx);
  return { shown: classes.has("fs-splash-pending"), attrs, store };
}

test("boot: browser shows once per session", () => {
  const a = run({}); assert.equal(a.shown, true); assert.equal(a.store.fs_splash, "1");
  assert.equal(run({ seen: true }).shown, false);
});
test("boot: standalone shows on every cold launch, not on reload or back/forward", () => {
  assert.equal(run({ standalone: true, seen: true }).shown, true);
  assert.equal(run({ standalone: true, nav: "reload" }).shown, false);
  assert.equal(run({ standalone: true, nav: "back_forward" }).shown, false);
});
test("boot: never for bots, deep links, share landings or ?splash=off", () => {
  for (const ua of ["Twitterbot/1.0", "facebookexternalhit/1.1", "Slackbot-LinkExpanding 1.0", "WhatsApp/2.23", "Googlebot/2.1", "Mozilla/5.0 (compatible; Applebot/0.1)", "Discordbot/2.0", "Mozilla/5.0 Chrome-Lighthouse"]) assert.equal(run({ ua }).shown, false, ua);
  for (const url of ["https://five.omanano.com/?line=abc", "https://five.omanano.com/?u=nana&from=x", "https://five.omanano.com/?tap=e1", "https://five.omanano.com/tap/e1", "https://five.omanano.com/?splash=off"]) assert.equal(run({ url, standalone: true }).shown, false, url);
  assert.equal(run({ url: "https://five.omanano.com/?standalone=1" }).shown, true);
});
test("boot: force/red and reduced motion flags", () => {
  const r = run({ url: "https://five.omanano.com/?splash=red", seen: true, url2: undefined } as Env); assert.equal(r.shown, true); assert.equal(r.attrs["data-fs-splash"], "red");
  assert.equal(run({}).attrs["data-fs-splash"], "red");
  assert.equal(run({ url: "https://five.omanano.com/?splash=orange" }).attrs["data-fs-splash"], "orange");
  assert.equal(run({ url: "https://five.omanano.com/?splash=force" }).attrs["data-fs-splash"], "red");
  assert.equal(run({ reduced: true }).attrs["data-fs-splash-motion"], "reduced");
  assert.equal(run({}).attrs["data-fs-splash-motion"], undefined);
});
test("art: layout follows the reference proportions and svg has no blur/filter", () => {
  const L = splashLayout(1179, 2556);
  assert.ok(Math.abs(L.gh - Math.min(0.215 * 2556, 0.4404 * 1179)) < 0.01); assert.ok(Math.abs(splashLayout(1000, 1000).gh - 215) < 0.01); assert.ok(Math.abs(L.gy + L.gh / 2 - 0.507 * 2556) < 1);
  assert.ok(splashLayout(2752, 2064).gh <= 0.4404 * 2752 + 1); // landscape iPad: capped
  for (const c of ["orange", "red"] as const) { const s = splashSvg(390, 844, c); assert.ok(!/blur|filter|feGaussian/i.test(s)); assert.ok(s.includes(SPLASH_COLORS[c].main)); }
  assert.equal(SPLASH_COLORS.orange.main, "#FF5A00"); assert.equal(SPLASH_COLORS.red.main, "#E50914");
  assert.ok(FIVE5_W > 0 && GLOW.length > 8 && WM_SCALE > 0);
  assert.ok(GLOW.every(([, o]) => o >= 0 && o < 1));
});
test("devices: unique sizes; manifest is dark standalone; head files exist", () => {
  const keys = new Set(devices.devices.map((d) => d.w + "x" + d.h + "@" + d.dpr)); assert.equal(keys.size, devices.devices.length);
  assert.ok(devices.devices.some((d) => d.w === 393 && d.h === 852 && d.dpr === 3), "iPhone 15");
  const m = JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8"));
  assert.equal(m.display, "standalone"); assert.equal(m.background_color, "#141414"); assert.equal(m.theme_color, "#141414");
  assert.ok(m.icons.some((i: { purpose?: string; sizes: string }) => i.sizes === "512x512" && i.purpose === "any"));
});
