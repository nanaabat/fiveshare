/** One registry for every Line source: schools, companies, students, venues. */
import file from "../config/line-sources.json" with { type: "json" };

const TYPES = new Set(["school", "company", "student/creator", "venue", "other"]);

export function sourceType(type) {
  const t = String(type || "").toLowerCase();
  if (t === "student" || t === "creator") return "student/creator";
  return TYPES.has(t) ? t : "other";
}

export function safeIg(handle) {
  const s = String(handle || "").replace(/^@/, "").trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : null;
}

export function safeX(handle) {
  const s = String(handle || "").replace(/^@/, "").trim();
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
}

/** Match a Line to a source by school, world, or username. Account data is not rewritten. */
export function sourceFor(line, config = file) {
  const keys = [line?.school, line?.world, line?.username, line?.userId].map((k) => String(k || "").toLowerCase()).filter(Boolean);
  const list = config.sources || [];
  for (const key of keys) {
    const hit = list.find((s) => String(s.id || "").toLowerCase() === key);
    if (!hit) continue;
    return {
      id: String(hit.id).toLowerCase(),
      type: sourceType(hit.type),
      name: String(hit.name || hit.id).toLowerCase(),
      ig: safeIg(hit.ig),
      x: safeX(hit.x),
    };
  }
  return null;
}
