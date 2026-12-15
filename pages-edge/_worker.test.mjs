import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "./_worker.js";

const assets = { fetch: async (r) => new Response("asset:" + new URL(r.url).pathname, { status: 200 }) };
const env = { ASSETS: assets };
const call = (url, init = {}, e = env) => worker.fetch(new Request(url, init), e);

test("fiveshare.pages.dev 301s every page to the same path + query on five.omanano.com", async () => {
  for (const [from, to] of [
    ["https://fiveshare.pages.dev/", "https://five.omanano.com/"],
    ["https://fiveshare.pages.dev/l/abc_1?from=jesse", "https://five.omanano.com/l/abc_1?from=jesse"],
    ["https://fiveshare.pages.dev/@jesse.n", "https://five.omanano.com/@jesse.n"],
    ["https://fiveshare.pages.dev/u/jesse", "https://five.omanano.com/u/jesse"],
    ["https://fiveshare.pages.dev/tap/ue-1?from=ama", "https://five.omanano.com/tap/ue-1?from=ama"],
    ["https://fiveshare.pages.dev/?line=x&from=y", "https://five.omanano.com/?line=x&from=y"],
    ["https://fiveshare.pages.dev/og.png", "https://five.omanano.com/og.png"],
    ["https://fiveshare.pages.dev/og/l/abc.png?v=3", "https://five.omanano.com/og/l/abc.png?v=3"],
  ]) {
    const r = await call(from, { headers: { "User-Agent": "Twitterbot/1.0" } });
    assert.equal(r.status, 301, from);
    assert.equal(r.headers.get("Location"), to);
    const h = await call(from, { method: "HEAD" });
    assert.equal(h.status, 301);
  }
});

test("server-read paths, other hosts and non-GET requests never redirect", async () => {
  assert.equal((await call("https://fiveshare.pages.dev/data/v1/feed.json")).status, 200);
  assert.equal((await call("https://fiveshare.pages.dev/media/fs/h/abc.jpg")).status, 200);
  assert.equal((await call("https://fiveshare.pages.dev/x", { method: "POST", body: "a" })).status, 200);
  assert.equal((await call("https://c884f9c3.fiveshare.pages.dev/")).status, 200);
  assert.equal((await call("https://nana-preview.fiveshare.pages.dev/l/abc")).status, 302);
  const r = await call("https://five.omanano.com/");
  assert.equal(r.status, 200);
  assert.equal((await call("https://five.omanano.com/l/abc?from=jesse")).headers.get("Location"), "https://five.omanano.com/?line=abc&from=jesse");
});

test("kill switch: OLD_HOST_REDIRECT=off stops the redirect with no deploy", async () => {
  const r = await call("https://fiveshare.pages.dev/", {}, { ...env, OLD_HOST_REDIRECT: "off" });
  assert.equal(r.status, 200);
  const l = await call("https://fiveshare.pages.dev/l/abc?from=jesse", {}, { ...env, OLD_HOST_REDIRECT: "off" });
  assert.equal(l.headers.get("Location"), "https://fiveshare.pages.dev/?line=abc&from=jesse");
});
