import test from "node:test";
import assert from "node:assert/strict";
import { reminderPlan, dineEventEnd, dineItem } from "./dine-plans.mjs";
import { pushEndpointOk, encryptPayload, b64u } from "./webpush.mjs";

test("dine items come from items.json", () => {
  assert.equal(dineItem("prem-dune-3").mode, "go");
  assert.equal(dineItem("nfl-xmas-netflix").mode, "watch");
  assert.equal(dineItem("nope"), null);
});
test("date-only reminders fire at 11 AM ET that day; timed ones 1h before", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  const a = reminderPlan(dineItem("prem-dune-3"), null, now);
  assert.equal(new Date(a.fire).toISOString(), "2026-12-18T16:00:00.000Z");
  const b = reminderPlan(dineItem("line-knicks-spurs"), null, now);
  assert.equal(new Date(b.fire).toISOString(), "2026-12-25T16:00:00.000Z");
  const c = reminderPlan(dineItem("prem-dune-3"), { slot_at: "2026-12-19T05:00:00.000Z", venue: "AMC" }, now);
  assert.equal(new Date(c.fire).toISOString(), "2026-12-19T16:00:00.000Z");
  assert.match(c.body, /AMC/);
  assert.doesNotMatch(a.body + a.text, /seat/i);
});
test("no reminder for something already over", () => {
  assert.ok(reminderPlan(dineItem("prem-dune-3"), null, Date.parse("2027-02-01T00:00:00Z")).error);
});
test("event chains on dine:<item> get an end time", () => {
  assert.equal(dineEventEnd("dine:line-knicks-spurs"), "2026-12-25T20:00:00.000Z");
  assert.equal(dineEventEnd("evt-123"), null);
});
test("push endpoints: real push services only", () => {
  assert.ok(pushEndpointOk("https://fcm.googleapis.com/fcm/send/abc", {}));
  assert.ok(pushEndpointOk("https://web.push.apple.com/QK", {}));
  assert.ok(!pushEndpointOk("https://evil.example/x", {}));
  assert.ok(!pushEndpointOk("http://127.0.0.1:1/x", {}));
  assert.ok(pushEndpointOk("http://127.0.0.1:1/x", { PUSH_ALLOW_LOCAL: "1" }));
});
test("aes128gcm body has the RFC 8188 header", async () => {
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const body = await encryptPayload({ p256dh: b64u(pub), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) }, "{}");
  assert.equal(body[20], 65);
  assert.equal((body[16] << 24) | (body[17] << 16) | (body[18] << 8) | body[19], 4096);
});
