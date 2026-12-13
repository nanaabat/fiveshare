// Location on signup + curation helpers (Fiveshare nana preview).
// A location id is a campus id ("mit") or a metro id ("metro:boston"). GPS is never stored: only the nearest id.
export type LatLng = [number, number];
export const CAMPUS: Record<string, LatLng> = {
  amherst: [42.3709, -72.517], mtholyoke: [42.255, -72.5754], smith: [42.3181, -72.6383], umass: [42.3868, -72.5301],
  mit: [42.3601, -71.0942], harvard: [42.377, -71.1167], bu: [42.3505, -71.1054], northeastern: [42.3398, -71.0892], bc: [42.3355, -71.1685],
  tufts: [42.4075, -71.119], brandeis: [42.3657, -71.2586], yale: [41.3163, -72.9223], brown: [41.8268, -71.4025], uconn: [41.8077, -72.254],
  wesleyan: [41.5566, -72.6569], uri: [41.4807, -71.5258], uvm: [44.4779, -73.1965], columbia: [40.8075, -73.9626], nyu: [40.7295, -73.9965],
  fordham: [40.8616, -73.8854], cornell: [42.4534, -76.4735], syracuse: [43.0392, -76.1351], cmu: [40.4433, -79.9436], pitt: [40.4444, -79.9608],
  villanova: [40.037, -75.3456], georgetown: [38.9076, -77.0723], gwu: [38.8997, -77.0486], duke: [36.0014, -78.9382], ncsu: [35.7847, -78.6821],
  wfu: [36.1335, -80.2774], emory: [33.7925, -84.324], uga: [33.948, -83.3773], fsu: [30.4419, -84.2985],
  "nyc-city": [40.758, -73.9855], "boston-city": [42.3555, -71.0605],
};
export type Metro = { id: string; name: string; short: string; center: LatLng; schools: string[]; room?: string };
export const METROS: Metro[] = [
  { id: "metro:valley", name: "Five Colleges · Pioneer Valley", short: "Five Colleges", center: [42.34, -72.57], schools: ["amherst", "umass", "smith", "mtholyoke"] },
  { id: "metro:boston", name: "Boston & Cambridge", short: "Boston", center: [42.3601, -71.0589], schools: ["boston-city", "mit", "harvard", "bu", "northeastern", "bc", "tufts", "brandeis"], room: "room:city:boston" },
  { id: "metro:nyc", name: "New York City", short: "New York", center: [40.7484, -73.9857], schools: ["nyc-city", "columbia", "nyu", "fordham"], room: "room:city:nyc" },
  { id: "metro:ct", name: "Connecticut", short: "Connecticut", center: [41.56, -72.65], schools: ["yale", "wesleyan", "uconn"] },
  { id: "metro:ri", name: "Providence & Rhode Island", short: "Providence", center: [41.824, -71.4128], schools: ["providence-city", "brown", "uri"] },
  { id: "metro:vt", name: "Burlington, VT", short: "Burlington", center: [44.4759, -73.2121], schools: ["uvm"] },
  { id: "metro:upstate", name: "Upstate New York", short: "Upstate NY", center: [42.75, -76.3], schools: ["cornell", "syracuse"] },
  { id: "metro:pgh", name: "Pittsburgh", short: "Pittsburgh", center: [40.4406, -79.9959], schools: ["cmu", "pitt"] },
  { id: "metro:philly", name: "Philadelphia", short: "Philadelphia", center: [39.9526, -75.1652], schools: ["villanova"] },
  { id: "metro:dc", name: "Washington, DC", short: "DC", center: [38.9072, -77.0369], schools: ["dc-city", "georgetown", "gwu"] },
  { id: "metro:nc", name: "North Carolina", short: "North Carolina", center: [35.9, -79.2], schools: ["duke", "ncsu", "wfu"] },
  { id: "metro:atl", name: "Atlanta & Athens", short: "Atlanta", center: [33.85, -84.0], schools: ["emory", "uga"] },
  { id: "metro:fl", name: "Tallahassee", short: "Tallahassee", center: [30.4383, -84.2807], schools: ["fsu"] },
];
export const metroOf = (school: string): Metro | undefined => METROS.find((m) => m.schools.includes(school));
export const metroById = (id: string): Metro | undefined => METROS.find((m) => m.id === id);
export function km(a: LatLng, b: LatLng): number {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const centerOf = (loc: string | null | undefined): LatLng | null => {
  if (!loc) return null;
  const m = metroById(loc); if (m) return m.center;
  return CAMPUS[loc] ?? null;
};
/** Nearest campus (and its metro) to a GPS fix. */
export function nearest(p: LatLng): { campus: string; metro: Metro | undefined; distanceKm: number } {
  let best = "", d = Infinity;
  for (const [id, c] of Object.entries(CAMPUS)) { if (id.endsWith("-city")) continue; const x = km(p, c); if (x < d) { d = x; best = id; } }
  return { campus: best, metro: metroOf(best), distanceKm: d };
}
/** Nearest supported city / area (metro) to a coordinate, by metro center. */
export function nearestMetro(p: LatLng): { metro: Metro; distanceKm: number } {
  let best = METROS[0], d = Infinity;
  for (const m of METROS) { const x = km(p, m.center); if (x < d) { d = x; best = m; } }
  return { metro: best, distanceKm: d };
}
/** Schools that count as "local" for a location: the campus, its metro, and anything within ~radius km. Ordered: campus first. */
export function localSchools(loc: string | null | undefined, radiusKm = 70): string[] {
  if (!loc) return [];
  const m = metroById(loc) ?? metroOf(loc);
  const c = centerOf(loc);
  const out = new Set<string>();
  if (!metroById(loc)) out.add(loc);
  for (const s of m?.schools ?? []) out.add(s);
  if (c) for (const [id, p] of Object.entries(CAMPUS)) if (km(c, p) <= radiusKm) out.add(id);
  return [...out];
}
export function locLabel(loc: string | null | undefined, schoolName: (id: string) => string | undefined, short = false): string {
  if (!loc) return "";
  const m = metroById(loc); if (m) return short ? m.short : m.name;
  return schoolName(loc) ?? loc;
}
/** The campus a location points at (for "Your campus" Room / World), if any. */
export const campusOf = (loc: string | null | undefined): string | null => (loc && !loc.startsWith("metro:") && !loc.endsWith("-city") ? loc : null);
