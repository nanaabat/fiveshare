/* Line Worlds pills and the shapes the Worker sends for each world (worker/line-worlds.mjs).
   Jesse, Dec 16 2026: "Line worlds on sports should be keeping up with scores on the tournament and sports going on in the
   world and trending players. Sport trending. Entertainment gossip. Explore should be about the news happening maybe in
   colleges but the world of events (still quality requires). Pills should work."
   Dec 17 2026: "Business should be included where we see job offers for design, architecture, engineering fashion around the
   world and opportunities for tech startups plus news" and "News about campus' around the world" (Explore). */

export type WorldId = "sports" | "sport-trending" | "gossip" | "business" | "explore";
export type WorldsMode = WorldId | "trending" | "pills";
/** The pill bar, in Jesse's order, then the two community pills that already existed (heat-ranked Lines and the pill cloud). */
export const WORLD_MODES: readonly (readonly [WorldsMode, string])[] = [
  ["sports", "Sports"], ["sport-trending", "Sport trending"], ["gossip", "Entertainment gossip"], ["business", "Business"], ["explore", "Explore"], ["trending", "Trending"], ["pills", "Pills"],
] as const;
export const isWorld = (m: WorldsMode): m is WorldId => m === "sports" || m === "sport-trending" || m === "gossip" || m === "business" || m === "explore";
/** The API path for a world pill, or null for the community pills (they read /api/line). */
export const worldPath = (m: WorldsMode) => (isWorld(m) ? "/api/line/worlds/feed?world=" + m : null);

export type Team = { abbr: string; name: string; logo: string | null; score: number | null; winner: boolean; record: string | null };
export type Score = { id: string; league: string; leagueLabel: string; state: "pre" | "in" | "post"; detail: string; startsAt: string | null; home: Team; away: Team; note: string | null; url: string | null };
export type Player = { id: string; name: string; headshot: string | null; league: string; leagueLabel: string; url: string | null; stat?: string; game?: string; team?: string; stories?: number; latest?: { headline: string; url: string } | null };
export type WorldsMeta = { world: WorldId; kind: "story" | "recap"; source: string; sourceUrl: string | null; headline?: string; league?: string | null; tag?: string | null; region?: Region | null; lines?: string[]; photoScore?: number };
/** Business: a real opening on an employer's own board (worker/line-worlds.mjs parseGreenhouse / parseLever / parseCoroflot). */
export type JobCat = "design" | "architecture" | "engineering" | "fashion";
export type Job = { id: string; category: JobCat; title: string; company: string; place: string | null; remote: boolean; url: string; source: string; postedAt: string | null };
/** Business: a startup program whose official page was checked for every fact shown (config/line-worlds-opportunities.json). */
export type Opp = { id: string; org: string; program: string; kind: string; place: string; region: string; deadline?: string | null; closesBy?: string | null; when: string; detail: string; url: string; verifiedAt: string };
export type Region = "world" | "us" | "uk" | "europe" | "asia" | "africa" | "australia" | "canada";
export type WorldFeed<L> = { world: WorldId; live: boolean; fetchedAt: string | null; sources: string[]; scores: Score[]; players: Player[]; lines: L[]; jobs?: Job[]; opps?: Opp[]; unavailable?: boolean };

/** The four fields Jesse named, as filter chips over the jobs strip. */
export const JOB_CHIPS: readonly (readonly ["all" | JobCat, string])[] = [["all", "all"], ["design", "design"], ["architecture", "architecture"], ["engineering", "engineering"], ["fashion", "fashion"]] as const;
/** Explore's campus regions, as filter chips; only regions with stories show. */
export const REGION_CHIPS: readonly (readonly ["all" | Region, string])[] = [["all", "all"], ["world", "world"], ["us", "us"], ["uk", "uk"], ["europe", "europe"], ["asia", "asia"], ["africa", "africa"], ["australia", "australia"], ["canada", "canada"]] as const;
export const regionOfLine = (w: Pick<WorldsMeta, "region" | "tag"> | null | undefined): Region => (w?.region || (w?.tag === "world" ? "world" : "us")) as Region;
/** "2d", "3w": how long ago a job went up, from the board's own date. */
export function postedAgo(iso: string | null, now = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN; if (!Number.isFinite(t)) return "";
  const d = Math.max(0, Math.floor((now - t) / 864e5));
  return d < 1 ? "today" : d < 7 ? d + "d" : d < 60 ? Math.floor(d / 7) + "w" : Math.floor(d / 30) + "mo";
}

/** "final", "live · q3 4:12", "7:30 pm" (ET, like everything else in five). A game that hasn't started never shows a score. */
export function scoreStatus(s: Pick<Score, "state" | "detail" | "startsAt">, now = new Date()): string {
  if (s.state === "post") return (s.detail || "final").toLowerCase();
  if (s.state === "in") return "live · " + (s.detail || "").toLowerCase();
  if (!s.startsAt) return (s.detail || "").toLowerCase();
  const d = new Date(s.startsAt);
  const day = (x: Date) => x.toLocaleDateString("en-US", { timeZone: "America/New_York" });
  const t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).toLowerCase();
  return day(d) === day(now) ? t : d.toLocaleDateString("en-US", { weekday: "short", timeZone: "America/New_York" }).toLowerCase() + " " + t;
}
export const showScore = (s: Pick<Score, "state">, t: Pick<Team, "score">) => s.state !== "pre" && typeof t.score === "number";
/** "updated 4:18 am" for live data, "verified dec 17, 4:18 am" for the snapshot fallback. */
export function freshnessLabel(f: { live: boolean; fetchedAt: string | null }): string {
  if (!f.fetchedAt) return "";
  const d = new Date(f.fetchedAt);
  const t = d.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).toLowerCase();
  if (f.live) return "updated " + t + " et";
  return "verified " + d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }).toLowerCase() + ", " + t + " et";
}
/** Where each world's facts come from, said plainly under the pills. */
export const WORLD_SOURCE: Record<WorldId, string> = {
  sports: "scores from espn",
  "sport-trending": "espn stories and most-covered players",
  gossip: "e! news, page six, us weekly, variety",
  business: "jobs from company boards + coroflot · startup programs checked on their own pages · nyt, dezeen, techcrunch, sifted, techcabal, rest of world",
  explore: "campuses on five continents + world news: nyt, harvard, mit, cambridge, eth, nus, kyoto, cape town, ashesi, melbourne, ubc",
};
