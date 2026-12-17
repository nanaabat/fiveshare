/* Line Worlds pills and the shapes the Worker sends for each world (worker/line-worlds.mjs).
   Jesse, Dec 16 2026: "Line worlds on sports should be keeping up with scores on the tournament and sports going on in the
   world and trending players. Sport trending. Entertainment gossip. Explore should be about the news happening maybe in
   colleges but the world of events (still quality requires). Pills should work." */

export type WorldId = "sports" | "sport-trending" | "gossip" | "explore";
export type WorldsMode = WorldId | "trending" | "pills";
/** The pill bar, in Jesse's order, then the two community pills that already existed (heat-ranked Lines and the pill cloud). */
export const WORLD_MODES: readonly (readonly [WorldsMode, string])[] = [
  ["sports", "Sports"], ["sport-trending", "Sport trending"], ["gossip", "Entertainment gossip"], ["explore", "Explore"], ["trending", "Trending"], ["pills", "Pills"],
] as const;
export const isWorld = (m: WorldsMode): m is WorldId => m === "sports" || m === "sport-trending" || m === "gossip" || m === "explore";
/** The API path for a world pill, or null for the community pills (they read /api/line). */
export const worldPath = (m: WorldsMode) => (isWorld(m) ? "/api/line/worlds/feed?world=" + m : null);

export type Team = { abbr: string; name: string; logo: string | null; score: number | null; winner: boolean; record: string | null };
export type Score = { id: string; league: string; leagueLabel: string; state: "pre" | "in" | "post"; detail: string; startsAt: string | null; home: Team; away: Team; note: string | null; url: string | null };
export type Player = { id: string; name: string; headshot: string | null; league: string; leagueLabel: string; url: string | null; stat?: string; game?: string; team?: string; stories?: number; latest?: { headline: string; url: string } | null };
export type WorldsMeta = { world: WorldId; kind: "story" | "recap"; source: string; sourceUrl: string | null; headline?: string; league?: string | null; tag?: string | null; lines?: string[]; photoScore?: number };
export type WorldFeed<L> = { world: WorldId; live: boolean; fetchedAt: string | null; sources: string[]; scores: Score[]; players: Player[]; lines: L[]; unavailable?: boolean };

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
  explore: "college + world: nyt, harvard, mit",
};
