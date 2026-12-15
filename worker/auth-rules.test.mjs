import { test } from "node:test";
import assert from "node:assert/strict";
import { validateBirthday, validateSex, passwordChecks, passwordProblem, needsProfile, MIN_AGE } from "./auth-rules.mjs";

const TODAY = new Date("2026-12-15T12:00:00Z");

test("birthday: accepts a real date and returns whole years", () => {
  const r = validateBirthday("2000-02-29", TODAY);
  assert.deepEqual(r, { ok: true, date: "2000-02-29", age: 26 });
});
test("birthday: 13 today is allowed, 13 tomorrow is not", () => {
  assert.equal(validateBirthday("2013-12-15", TODAY).ok, true);
  const r = validateBirthday("2013-12-16", TODAY);
  assert.equal(r.ok, false); assert.equal(r.code, "under_13");
});
test("birthday: age gate edges", () => {
  assert.equal(validateBirthday("2013-12-14", TODAY).ok, true);
  assert.equal(validateBirthday("2020-01-01", TODAY).code, "under_13");
  assert.equal(validateBirthday("2026-12-15", TODAY).code, "under_13");
  assert.equal(MIN_AGE, 13);
});
test("birthday: rejects junk, impossible and future dates", () => {
  assert.equal(validateBirthday("", TODAY).code, "required");
  assert.equal(validateBirthday(undefined, TODAY).code, "required");
  assert.equal(validateBirthday("12/15/2000", TODAY).code, "invalid");
  assert.equal(validateBirthday("2001-02-29", TODAY).code, "invalid");
  assert.equal(validateBirthday("2001-13-01", TODAY).code, "invalid");
  assert.equal(validateBirthday("1850-01-01", TODAY).code, "invalid");
  assert.equal(validateBirthday("2027-01-01", TODAY).code, "future");
  assert.equal(validateBirthday("1900-01-01", TODAY).code, "too_old");
  assert.equal(validateBirthday({ y: 2000 }, TODAY).ok, false);
});
test("birthday: only the date is returned, trimmed", () => {
  assert.equal(validateBirthday(" 1999-07-04 ", TODAY).date, "1999-07-04");
});

test("sex: four options, free text only with other", () => {
  assert.deepEqual(validateSex("female"), { ok: true, sex: "female", sexOther: null });
  assert.deepEqual(validateSex("male", "ignored"), { ok: true, sex: "male", sexOther: null });
  assert.deepEqual(validateSex("prefer_not"), { ok: true, sex: "prefer_not", sexOther: null });
  assert.deepEqual(validateSex("other", "  non-binary  "), { ok: true, sex: "other", sexOther: "non-binary" });
  assert.deepEqual(validateSex("other", ""), { ok: true, sex: "other", sexOther: null });
});
test("sex: required, known values only, free text cleaned and capped", () => {
  assert.equal(validateSex("").code, "required");
  assert.equal(validateSex(undefined).code, "required");
  assert.equal(validateSex("robot").code, "invalid");
  assert.equal(validateSex(5).code, "invalid");
  const r = validateSex("other", "<b>x</b>" + "y".repeat(60));
  assert.equal(r.ok, true); assert.ok(!r.sexOther.includes("<")); assert.ok(r.sexOther.length <= 30);
});

test("password: length, common and personal rules", () => {
  assert.equal(passwordProblem("Tr1cky-Maple-Door"), null);
  assert.match(passwordProblem("short1"), /at least 8/);
  assert.match(passwordProblem("password123"), /easy to guess/);
  assert.match(passwordProblem("aaaaaaaaaa"), /easy to guess/);
  assert.match(passwordProblem("jesse.nyamson-2026!", { email: "jesse.nyamson@x.com" }), /email or @username/);
  assert.match(passwordProblem("xx-superfan99-xx", { username: "superfan99" }), /email or @username/);
  assert.equal(passwordProblem("jes-ok-2026", { email: "jes@x.com" }), null, "short local parts are not matched");
  assert.match(passwordProblem(""), /Choose/);
  assert.match(passwordProblem("x".repeat(201)), /too long/);
  assert.deepEqual(passwordChecks("abc").map((c) => c.ok), [false, true, true]);
});

test("needsProfile: needs both birthday and sex", () => {
  assert.equal(needsProfile({ birthday: "2000-01-01", sex: "female" }), false);
  assert.equal(needsProfile({ birthday: "2000-01-01", sex: null }), true);
  assert.equal(needsProfile({ birthday: null, sex: "male" }), true);
  assert.equal(needsProfile({}), true);
});
