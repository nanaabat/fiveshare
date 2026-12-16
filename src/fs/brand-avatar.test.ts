import test from "node:test";
import assert from "node:assert/strict";
import { fillWhitePadding, isBrandAvatar } from "./brand-avatar";

function disc(w: number, bg: [number, number, number], outer: [number, number, number], r = w * 0.47) {
  const d = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const inside = Math.hypot(x + 0.5 - w / 2, y + 0.5 - w / 2) <= r; const c = inside ? bg : outer; const i = (y * w + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
}
const px = (d: Uint8ClampedArray, w: number, x: number, y: number) => [d[(y * w + x) * 4], d[(y * w + x) * 4 + 1], d[(y * w + x) * 4 + 2]];

test("white corners around a coloured disc are painted with the disc colour", () => {
  const w = 80; const d = disc(w, [1, 119, 253], [255, 255, 255]);
  assert.equal(fillWhitePadding(d, w, w), true);
  assert.deepEqual(px(d, w, 0, 0), [1, 119, 253]);
  assert.deepEqual(px(d, w, w - 1, w - 1), [1, 119, 253]);
  assert.deepEqual(px(d, w, 40, 40), [1, 119, 253]);
});

test("a logo on a white background is left alone", () => {
  const w = 80; const d = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let y = 35; y < 45; y++) for (let x = 20; x < 60; x++) { const i = (y * w + x) * 4; d[i] = 230; d[i + 1] = 0; d[i + 2] = 30; }
  assert.equal(fillWhitePadding(d, w, w), false);
  assert.deepEqual(px(d, w, 0, 0), [255, 255, 255]);
});

test("a photo with no white corners is left alone", () => {
  const w = 40; const d = disc(w, [10, 20, 30], [40, 50, 60], 100);
  assert.equal(fillWhitePadding(d, w, w), false);
});

test("only channel logos count as brand avatars", () => {
  assert.equal(isBrandAvatar("/wine-example/avatar/ch-prime-video.jpg"), true);
  assert.equal(isBrandAvatar("/wine-example/avatar/av-rest-nyc-via-carota.jpg"), false);
  assert.equal(isBrandAvatar(null), false);
});
