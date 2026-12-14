import names from "../../config/line-names.json";
import sourcesFile from "../../config/line-sources.json";

type When = { source: string; match: string; name: string };
type NameMap = { sources: Record<string, string>; when?: When[] };
type SourceRow = { id: string; name?: string };

function sourceDisplayName(keys: string[]): string | null {
  const list = (sourcesFile as { sources?: SourceRow[] }).sources || [];
  for (const key of keys) {
    const hit = list.find((s) => String(s.id || "").toLowerCase() === key);
    if (hit?.name) return hit.name.toLowerCase();
  }
  return null;
}

const FILLER = new Set(["the", "of", "at", "and", "for"]);
/** Long institutional words: university becomes uni. College and institute keep a single letter. */
const SHORT_WORD: Record<string, string> = {
  university: "uni",
  college: "c",
  institute: "i",
  institution: "i",
  school: "s",
};

/** Lowercase. Personal names stay whole. Official names keep their words, with university/college/institute shortened to one letter. */
export function autoShortName(name: string): string {
  const words = name.trim().split(/\s+/).map((w) => w.toLowerCase().replace(/[^a-z0-9']/g, "")).filter(Boolean);
  if (!words.length) return "someone";
  const full: string[] = [];
  const short: string[] = [];
  for (const w of words) {
    if (FILLER.has(w)) continue;
    if (SHORT_WORD[w]) short.push(SHORT_WORD[w]);
    else full.push(w);
  }
  return [...full, ...short].join(" ") || "someone";
}

/** Cute lowercase display name. The map wins; account records are never written. */
export function cuteLineName(line: {
  school?: string | null;
  world?: string | null;
  userId?: string | null;
  username?: string | null;
  name?: string | null;
  body?: string | null;
}): string {
  const cfg = names as NameMap;
  const keys = [line.school, line.world, line.username, line.userId].map((k) => (k || "").toLowerCase()).filter(Boolean);
  const body = line.body || "";
  for (const rule of cfg.when || []) {
    if (keys.includes(rule.source.toLowerCase()) && body.toLowerCase().includes(rule.match.toLowerCase())) return rule.name.toLowerCase();
  }
  for (const key of keys) {
    const hit = cfg.sources?.[key];
    if (hit) return hit.toLowerCase();
  }
  return sourceDisplayName(keys) || autoShortName(line.name || "someone");
}
