/**
 * Coarse location for the Line. Cloudflare's request.cf gives an approximate place from the connection;
 * we keep only country, region, city, a coordinate rounded to 0.1 degree (about 7 miles) and the timezone.
 * The IP address is never read, logged or stored by this module.
 */

export const PRIVACY_NOTE = "five uses your approximate location (your city and country, never your IP address or an exact spot) to show what's near you and what a trip to something far away would cost. It's read from your connection when you sign up or sign in. Turn it off any time in settings and you'll just see the world.";

const R_MILES = 3958.8;
const rad = (d) => (d * Math.PI) / 180;

/** Great-circle distance in miles. */
export function haversineMiles(a, b) {
  if (!a || !b) return null;
  const la1 = Number(a.lat), lo1 = Number(a.lng), la2 = Number(b.lat), lo2 = Number(b.lng);
  if (![la1, lo1, la2, lo2].every(Number.isFinite)) return null;
  const dLa = rad(la2 - la1), dLo = rad(lo2 - lo1);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(dLo / 2) ** 2;
  return 2 * R_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Round a coordinate so it can only place someone in a neighbourhood-sized box, not an address. */
export const coarsen = (n, step = 0.1) => (n !== null && n !== undefined && n !== "" && Number.isFinite(Number(n)) ? Number((Math.round(Number(n) / step) * step).toFixed(1)) : null);
const r1 = (n) => (n === null ? null : Math.round(n * 10) / 10);
const text = (v, max = 60) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Build a coarse geo from a request.cf object (or null when Cloudflare gave nothing usable). */
export function geoFromCf(cf) {
  if (!cf || typeof cf !== "object") return null;
  const cc = typeof cf.country === "string" && /^[A-Za-z]{2}$/.test(cf.country) ? cf.country.toUpperCase() : null;
  const lat = r1(coarsen(cf.latitude)), lng = r1(coarsen(cf.longitude));
  if (!cc && (lat === null || lng === null)) return null;
  return { country: cc, region: text(cf.region), regionCode: text(cf.regionCode, 8), city: text(cf.city), lat, lng, tz: text(cf.timezone, 40), source: "request" };
}

export const geoFromRequest = (req) => geoFromCf(req && req.cf);

/** Normalise anything read back from storage or a client into the same coarse shape. Drops everything else. */
export function cleanGeo(g) {
  if (!g || typeof g !== "object") return null;
  const lat = r1(coarsen(g.lat)), lng = r1(coarsen(g.lng));
  const cc = typeof g.country === "string" && /^[A-Za-z]{2}$/.test(g.country) ? g.country.toUpperCase() : null;
  if (!cc && (lat === null || lng === null)) return null;
  return { country: cc, region: text(g.region), regionCode: text(g.regionCode, 8), city: text(g.city), lat, lng, tz: text(g.tz, 40), source: g.source === "profile" ? "profile" : "request" };
}

export function geoLabel(g) {
  if (!g) return "";
  return [g.city, g.region && g.country === "US" ? g.regionCode || g.region : g.country].filter(Boolean).join(", ");
}

/** The viewer's geo: their stored one (unless they turned location off), else this request's. Off means no location at all. */
export function resolveGeo({ stored = null, off = false, request = null } = {}) {
  if (off) return null;
  return cleanGeo(stored) || cleanGeo(request);
}

/* ---- D1 (table user_geo, migration 0001). Never throws: missing table just means no stored geo. ---- */
export async function loadUserGeo(env, userId) {
  if (!env?.DB || !userId) return { geo: null, off: false };
  try {
    const r = await env.DB.prepare("SELECT country, region, region_code AS regionCode, city, lat, lng, tz, off FROM user_geo WHERE user_id = ?1").bind(userId).first();
    if (!r) return { geo: null, off: false };
    return { geo: cleanGeo({ ...r, source: "profile" }), off: Boolean(r.off) };
  } catch { return { geo: null, off: false }; }
}

/** Called on sign-up and sign-in. Stores the coarse place only; does nothing when the person turned location off. */
export async function captureGeo(env, req, userId, now = new Date().toISOString()) {
  const geo = geoFromRequest(req);
  if (!env?.DB || !userId || !geo) return null;
  try {
    const cur = await env.DB.prepare("SELECT off FROM user_geo WHERE user_id = ?1").bind(userId).first();
    if (cur && cur.off) return null;
    await env.DB.prepare("INSERT INTO user_geo (user_id, country, region, region_code, city, lat, lng, tz, off, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,0,?9) ON CONFLICT(user_id) DO UPDATE SET country=?2, region=?3, region_code=?4, city=?5, lat=?6, lng=?7, tz=?8, updated_at=?9")
      .bind(userId, geo.country, geo.region, geo.regionCode, geo.city, geo.lat, geo.lng, geo.tz, now).run();
    return geo;
  } catch { return null; }
}

/** Settings switch. Off clears the stored place. */
export async function setGeoOff(env, userId, off, now = new Date().toISOString()) {
  if (off) await env.DB.prepare("INSERT INTO user_geo (user_id, off, updated_at) VALUES (?1, 1, ?2) ON CONFLICT(user_id) DO UPDATE SET off=1, country=NULL, region=NULL, region_code=NULL, city=NULL, lat=NULL, lng=NULL, tz=NULL, updated_at=?2").bind(userId, now).run();
  else await env.DB.prepare("UPDATE user_geo SET off = 0, updated_at = ?2 WHERE user_id = ?1").bind(userId, now).run();
}
