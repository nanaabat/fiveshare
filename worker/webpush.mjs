// Web Push from a Cloudflare Worker with WebCrypto only (no npm deps).
// VAPID (RFC 8292): ES256 JWT signed with VAPID_PRIVATE_KEY, sent with VAPID_PUBLIC_KEY.
// Payload encryption (RFC 8291 / RFC 8188 "aes128gcm"): ECDH with the subscription's p256dh key + its auth secret.
// Secrets: VAPID_PUBLIC_KEY (base64url, 65-byte uncompressed P-256 point), VAPID_PRIVATE_KEY (base64url, 32-byte d), VAPID_SUBJECT (mailto: or https: URL).

const enc = new TextEncoder();
export const b64u = (buf) => { const a = new Uint8Array(buf); let s = ""; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
export const ub64u = (s) => { const t = String(s).replace(/-/g, "+").replace(/_/g, "/"); const p = t + "===".slice((t.length + 3) % 4); const b = atob(p); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const cat = (...parts) => { const n = parts.reduce((s, p) => s + p.length, 0); const o = new Uint8Array(n); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };

/** Which push endpoints we will POST to: the browsers' real push services only (no SSRF). Local testing can allow 127.0.0.1 with PUSH_ALLOW_LOCAL=1. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function pushEndpointOk(endpoint, env) {
  let u; try { u = new URL(endpoint); } catch { return false; }
  if (String(endpoint).length > 1000) return false;
  if (u.protocol === "https:" && PUSH_HOSTS.some((r) => r.test(u.hostname))) return true;
  return Boolean(env && env.PUSH_ALLOW_LOCAL === "1" && u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost"));
}
export const pushConfigured = (env) => Boolean(env && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

async function vapidKey(env) {
  const pub = ub64u(env.VAPID_PUBLIC_KEY);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("bad VAPID_PUBLIC_KEY");
  return crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE_KEY, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}
export async function vapidAuth(env, endpoint) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || "mailto:hello@omanano.com" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await vapidKey(env), enc.encode(head + "." + claims));
  return "vapid t=" + head + "." + claims + "." + b64u(sig) + ", k=" + env.VAPID_PUBLIC_KEY;
}
const hkdf = async (salt, ikm, info, bits) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), bits));

/** RFC 8291 aes128gcm body for one subscription. */
export async function encryptPayload(sub, payload) {
  const ua = ub64u(sub.p256dh), auth = ub64u(sub.auth);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(enc.encode("WebPush: info\0"), ua, asPub), 256);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 128);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 96);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

/** Send one push. Returns { ok, status, gone } (gone = 404/410: drop the subscription). */
export async function sendPush(env, sub, data, { ttl = 3600, urgency = "high", topic } = {}) {
  if (!pushEndpointOk(sub.endpoint, env)) return { ok: false, status: 0, gone: true };
  const bodyBytes = await encryptPayload(sub, JSON.stringify(data));
  const headers = { Authorization: await vapidAuth(env, sub.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttl), Urgency: urgency };
  if (topic) headers.Topic = String(topic).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  let res;
  try { res = await fetch(sub.endpoint, { method: "POST", headers, body: bodyBytes }); } catch { return { ok: false, status: 0, gone: false }; }
  return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
}
