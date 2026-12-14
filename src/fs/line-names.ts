import names from "../../config/line-names.json";

type When = { source: string; match: string; name: string };
type NameMap = { sources: Record<string, string>; when?: When[] };

const DROP = new Set(["university", "college", "the", "of", "at", "and", "for", "institute", "school"]);

/** Lowercase a personal name as-is. Shorten an official institution name to initials or its one distinctive word. */
export function autoShortName(name: string): string {
  const words = name.trim().split(/\s+/).map((w) => w.toLowerCase().replace(/[^a-z0-9']/g, "")).filter(Boolean);
  if (!words.length) return "someone";
  const institutional = words.some((w) => DROP.has(w));
  if (!institutional) return words.join(" ");
  const sig = words.filter((w) => !DROP.has(w));
  if (sig.length === 0) return words.join(" ");
  if (sig.length === 1) return sig[0];
  if (sig.length <= 4) return sig.map((w) => w[0]).join("");
  return sig[0];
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
  return autoShortName(line.name || "someone");
}
