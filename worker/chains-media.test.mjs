import test from "node:test";
import assert from "node:assert/strict";
import { handleChainMedia, parseRange, sniffOk, VIDEO_MAX } from "./chains-media.mjs";

function kv() { const m = new Map(); return { m, put: async (k, v, o) => { m.set(k, { v, md: o && o.metadata }); }, getWithMetadata: async (k) => { const x = m.get(k); return x ? { value: x.v, metadata: x.md } : { value: null, metadata: null }; } }; }
const h = (who = { id: "u1" }) => ({ currentUser: async () => who, json: (_r, data, status = 200) => new Response(JSON.stringify(data), { status }), fail: (_r, status, error) => new Response(JSON.stringify({ error }), { status }), limited: () => false });
const mp4 = () => { const b = new Uint8Array(4096); b.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70], 0); for (let i = 8; i < b.length; i++) b[i] = i % 251; return b; };

test("media: sniff and range helpers", () => {
  assert.ok(sniffOk("video/mp4", mp4())); assert.ok(!sniffOk("video/mp4", new Uint8Array(16)));
  assert.ok(sniffOk("image/jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0])));
  assert.deepEqual(parseRange("bytes=0-1", 10), [0, 1]); assert.deepEqual(parseRange("bytes=5-", 10), [5, 9]); assert.deepEqual(parseRange("bytes=-3", 10), [7, 9]);
  assert.equal(parseRange("bytes=20-", 10), "bad"); assert.equal(parseRange(null, 10), null);
  assert.ok(VIDEO_MAX < 25 * 1024 * 1024);
});

test("media: upload a video, play it back with Range, refuse fakes and signed-out uploads", async () => {
  const env = { MEDIA: kv() };
  const up = (body, type, who) => { const url = new URL("https://api.x/api/chains/media?type=" + encodeURIComponent(type)); return handleChainMedia(new Request(url, { method: "POST", body }), env, url.pathname, url, h(who)); };
  let r = await up(mp4(), "video/mp4"); assert.equal(r.status, 201); const j = await r.json(); assert.equal(j.kind, "video"); assert.match(j.url, /^https:\/\/api\.x\/api\/chains\/media\/[0-9a-f-]{36}$/);
  const get = (range) => { const url = new URL(j.url); return handleChainMedia(new Request(url, { headers: range ? { range } : {} }), env, url.pathname, url, h()); };
  r = await get(); assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "video/mp4"); assert.equal((await r.arrayBuffer()).byteLength, 4096);
  r = await get("bytes=0-1"); assert.equal(r.status, 206); assert.equal(r.headers.get("content-range"), "bytes 0-1/4096"); assert.equal((await r.arrayBuffer()).byteLength, 2);
  r = await get("bytes=9999-"); assert.equal(r.status, 416);
  r = await up(new Uint8Array(64), "video/mp4"); assert.equal(r.status, 400, "not really an mp4");
  r = await up(mp4(), "application/zip"); assert.equal(r.status, 400);
  r = await up(mp4(), "video/mp4", null); assert.equal(r.status, 401);
  r = await handleChainMedia(new Request("https://api.x/api/chains/media", { method: "POST", body: mp4() }), {}, "/api/chains/media", new URL("https://api.x/api/chains/media?type=video/mp4"), h()); assert.equal(r.status, 503);
});
