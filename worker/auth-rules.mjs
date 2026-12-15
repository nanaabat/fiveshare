// Sign-up / sign-in rules shared by the worker (worker/index.js) and the app (src/fs/App.tsx). Pure: no I/O, so it is unit-tested.
// Birthday and sex are collected once at sign-up. They belong to the owner only: profile() in index.js returns them for the signed-in
// user's own responses (login, signup, /api/auth/me, profile PATCH) and nothing else ever selects them.

export const MIN_AGE = 13;
export const MAX_AGE = 120;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;
export const SEX_VALUES = ["female", "male", "prefer_not", "other"];
export const SEX_LABELS = { female: "Female", male: "Male", prefer_not: "Prefer not to say", other: "Other" };
export const SEX_OTHER_MAX = 30;

const COMMON = new Set([
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "12345678", "123456789", "1234567890", "11111111", "00000000", "87654321",
  "qwertyui", "qwerty123", "qwertyuiop", "1q2w3e4r", "1qaz2wsx", "iloveyou", "iloveyou1", "letmein1", "welcome1", "welcome123", "admin123", "abc12345", "abcd1234",
  "monkey123", "dragon123", "football1", "baseball1", "superman1", "trustno1", "sunshine1", "princess1", "changeme", "changeme1", "fiveshare", "fiveapp12", "five1234", "fivefive",
]);

/** Each rule the password is held to, in the order the sign-up sheet lists them. ok === true for every rule means the password is accepted. */
export function passwordChecks(pw, ctx = {}) {
  const p = typeof pw === "string" ? pw : "";
  const lower = p.toLowerCase();
  const bits = [];
  const local = String(ctx.email || "").split("@")[0].toLowerCase();
  const handle = String(ctx.username || "").replace(/^@/, "").toLowerCase();
  if (local.length >= 4) bits.push(local);
  if (handle.length >= 4) bits.push(handle);
  return [
    { id: "length", label: PASSWORD_MIN + " or more characters", ok: p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX },
    { id: "common", label: "Not a common password", ok: p.length > 0 && !COMMON.has(lower) && !/^(.)\1+$/.test(p) && !/^(0123456789|abcdefgh|12345678)/.test(lower) },
    { id: "personal", label: "Not your email or @username", ok: p.length > 0 && !bits.some((b) => lower.includes(b)) },
  ];
}

/** null when the password is fine, otherwise a friendly sentence for the first failing rule. */
export function passwordProblem(pw, ctx = {}) {
  const p = typeof pw === "string" ? pw : "";
  if (!p) return "Choose a password";
  if (p.length > PASSWORD_MAX) return "That password is too long (" + PASSWORD_MAX + " characters max)";
  const bad = passwordChecks(p, ctx).find((c) => !c.ok);
  if (!bad) return null;
  if (bad.id === "length") return "Use at least " + PASSWORD_MIN + " characters";
  if (bad.id === "common") return "That password is too easy to guess. Try a few unrelated words.";
  return "Your password can't contain your email or @username";
}

/**
 * Birthday: a calendar date, YYYY-MM-DD, nothing else is ever stored. Age is whole years completed as of `today` (UTC).
 * Returns { ok: true, date, age } or { ok: false, code: "required" | "invalid" | "future" | "too_old" | "under_13", message }.
 */
export function validateBirthday(v, today = new Date()) {
  if (v === undefined || v === null || v === "") return { ok: false, code: "required", message: "Add your birthday" };
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim()) : null;
  if (!m) return { ok: false, code: "invalid", message: "Enter your birthday as a real date" };
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1900 || t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return { ok: false, code: "invalid", message: "That date doesn't exist" };
  const ty = today.getUTCFullYear(), tm = today.getUTCMonth() + 1, td = today.getUTCDate();
  if (y > ty || (y === ty && (mo > tm || (mo === tm && d > td)))) return { ok: false, code: "future", message: "That date is in the future" };
  const age = ty - y - (tm < mo || (tm === mo && td < d) ? 1 : 0);
  if (age > MAX_AGE) return { ok: false, code: "too_old", message: "Check the year. That would make you over " + MAX_AGE };
  if (age < MIN_AGE) return { ok: false, code: "under_13", message: "five is for people " + MIN_AGE + " and up" };
  return { ok: true, date: m[1] + "-" + m[2] + "-" + m[3], age };
}

const cleanOther = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, SEX_OTHER_MAX) : "");

/** Sex: one of Female / Male / Prefer not to say / Other (+ optional free text, only kept with "other"). */
export function validateSex(sex, other) {
  if (sex === undefined || sex === null || sex === "") return { ok: false, code: "required", message: "Pick one" };
  if (typeof sex !== "string" || !SEX_VALUES.includes(sex)) return { ok: false, code: "invalid", message: "Pick one of the options" };
  return { ok: true, sex, sexOther: sex === "other" ? cleanOther(other) || null : null };
}

/** True when an account still owes the one-time "finish your profile" step. */
export const needsProfile = (u) => !u || !u.birthday || !u.sex;
