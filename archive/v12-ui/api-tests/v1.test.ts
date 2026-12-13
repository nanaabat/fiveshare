import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { formatIso } from "../lib/time";
import { imageUrl } from "../lib/text";
import { rateLimit, resetRateLimits } from "../lib/rate-limit";

const dbFile = path.join(os.tmpdir(), `fiveshare-api-${process.pid}.sqlite`);
process.env.DATABASE_PATH = dbFile;
process.env.FIVESHARE_RATE_LIMIT = "0";
process.env.SESSION_SECRET = "test-secret";
for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(dbFile + suffix, { force: true });

test("formatIso keeps an Eastern offset", () => {
  const iso = formatIso(Date.parse("2026-12-03T18:00:00-05:00"), "America/New_York");
  assert.equal(iso, "2026-12-03T18:00:00-05:00");
});

test("imageUrl drops placeholders and keeps feed photos", () => {
  assert.equal(imageUrl("https://cdn.example.edu/themes/logo.png"), null);
  assert.equal(imageUrl("https://localist-images.example.net/photos/1/huge/a.jpg"), "https://localist-images.example.net/photos/1/huge/a.jpg");
  assert.equal(imageUrl(null), null);
});

test("rate limit blocks the next call after the budget", () => {
  process.env.FIVESHARE_RATE_LIMIT = "1";
  resetRateLimits();
  assert.equal(rateLimit("tester", 2, 60_000).ok, true);
  assert.equal(rateLimit("tester", 2, 60_000).ok, true);
  const blocked = rateLimit("tester", 2, 60_000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  process.env.FIVESHARE_RATE_LIMIT = "0";
});

test("public API lists, filters, and requires a bearer token to save", async () => {
  const { getDb } = await import("../lib/db");
  const db = getDb();
  const start = Date.parse("2026-12-10T15:00:00-05:00");
  const insert = db.prepare(
    `INSERT INTO events (
      school_id, source_id, source_priority, external_id, dedupe_key, title,
      start_ms, end_ms, all_day, time_zone, location, description, url, registration_url, image_url, category, updated_at
    ) VALUES (?, 'test', 1, ?, ?, ?, ?, ?, 0, 'America/New_York', ?, 'A test fixture, not a real listing.', ?, ?, ?, ?, ?)`,
  );
  insert.run("mit", "mit-1", "mit|soccer|1", "Soccer fixture", start, start + 3600000, "Steinbrenner Stadium", "https://calendar.mit.edu/event/soccer", "https://mitathletics.com/tickets", "https://images.example.edu/soccer.jpg", "Athletics", Date.now());
  insert.run("smith", "smith-1", "smith|talk|1", "Talk fixture", start + 7200000, null, null, "https://www.smith.edu/news-events/events/talk", null, null, "Lecture", Date.now());

  const { GET: listEvents } = await import("../app/api/v1/events/route");
  const list = await listEvents(new Request("http://localhost/api/v1/events?from=2026-12-01&to=2026-12-31&school=mit"));
  const listed = await list.json();
  assert.equal(list.status, 200);
  assert.equal(listed.total, 1);
  assert.equal(listed.events[0].title, "Soccer fixture");
  assert.equal(listed.events[0].start, "2026-12-10T15:00:00-05:00");
  assert.equal(listed.events[0].end, "2026-12-10T16:00:00-05:00");
  assert.equal(listed.events[0].school.id, "mit");
  assert.equal(listed.events[0].region, "boston");
  assert.equal(listed.events[0].imageUrl, "https://images.example.edu/soccer.jpg");
  assert.equal(listed.events[0].registrationUrl, "https://mitathletics.com/tickets");
  assert.equal(listed.events[0].url, "https://calendar.mit.edu/event/soccer");
  assert.equal(listed.events[0].saved, undefined);

  const valley = await (await listEvents(new Request("http://localhost/api/v1/events?from=2026-12-01&to=2026-12-31&region=pioneer-valley"))).json();
  assert.deepEqual(valley.events.map((event: { title: string }) => event.title), ["Talk fixture"]);
  assert.equal(valley.events[0].imageUrl, null);
  assert.equal(valley.events[0].registrationUrl, null);

  const searched = await (await listEvents(new Request("http://localhost/api/v1/events?from=2026-12-01&to=2026-12-31&q=Steinbrenner"))).json();
  assert.equal(searched.total, 1);

  const { GET: schools } = await import("../app/api/v1/schools/route");
  const schoolBody = await (await schools(new Request("http://localhost/api/v1/schools"))).json();
  assert.ok(schoolBody.schools.some((school: { id: string }) => school.id === "northeastern"));

  const { GET: categories } = await import("../app/api/v1/categories/route");
  const categoryBody = await (await categories(new Request("http://localhost/api/v1/categories"))).json();
  assert.deepEqual(categoryBody.categories, ["Athletics", "Lecture"]);

  const id = listed.events[0].id as number;
  const { GET: one } = await import("../app/api/v1/events/[id]/route");
  const missing = await one(new Request("http://localhost/api/v1/events/999999"), { params: Promise.resolve({ id: "999999" }) });
  assert.equal(missing.status, 404);
  const found = await (await one(new Request("http://localhost/api/v1/events/" + id), { params: Promise.resolve({ id: String(id) }) })).json();
  assert.equal(found.title, "Soccer fixture");

  const { POST: save } = await import("../app/api/v1/events/[id]/save/route");
  const denied = await save(new Request("http://localhost/api/v1/events/" + id + "/save", { method: "POST" }), { params: Promise.resolve({ id: String(id) }) });
  assert.equal(denied.status, 401);

  const { POST: signup } = await import("../app/api/v1/auth/signup/route");
  const signed = await signup(new Request("http://localhost/api/v1/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "visuad@example.com", password: "test-pass-123", displayName: "Visuad test" }),
  }));
  assert.equal(signed.status, 201);
  const account = await signed.json();
  assert.match(account.token, /^[a-f0-9]{64}$/);
  assert.equal(account.tokenType, "Bearer");
  assert.equal(account.user.email, "visuad@example.com");

  const auth = { authorization: `Bearer ${account.token}` };
  const saved = await save(new Request("http://localhost/api/v1/events/" + id + "/save", { method: "POST", headers: auth }), { params: Promise.resolve({ id: String(id) }) });
  const savedBody = await saved.json();
  assert.equal(saved.status, 200);
  assert.equal(savedBody.saved, true);

  const { POST: rsvp } = await import("../app/api/v1/events/[id]/rsvp/route");
  const going = await (await rsvp(new Request("http://localhost/api/v1/events/" + id + "/rsvp", { method: "POST", headers: auth }), { params: Promise.resolve({ id: String(id) }) })).json();
  assert.equal(going.rsvp, true);
  assert.equal(going.registerUrl, "https://mitathletics.com/tickets");
  assert.match(going.note, /school/);

  const { GET: mine } = await import("../app/api/v1/me/rsvps/route");
  const mineBody = await (await mine(new Request("http://localhost/api/v1/me/rsvps", { headers: auth }))).json();
  assert.equal(mineBody.events.length, 1);
  assert.equal(mineBody.events[0].id, id);

  const { GET: me } = await import("../app/api/v1/auth/me/route");
  const who = await (await me(new Request("http://localhost/api/v1/auth/me", { headers: auth }))).json();
  assert.equal(who.displayName, "Visuad test");
});
