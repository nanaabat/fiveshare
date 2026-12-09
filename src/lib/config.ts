import sources from "../../config/sources.json";

export type RegionId = "pioneer-valley" | "boston";

export type School = {
  id: string;
  name: string;
  short: string;
  region: RegionId;
  town: string;
};

export type SourceType = "localist" | "ical" | "rss-microformat" | "smith-html" | "livewhale" | "engage";

export type CalendarSource = {
  id: string;
  schoolId: string;
  type: SourceType;
  priority: number;
  enabled: boolean;
  label: string;
  url: string;
  notes: string;
};

export const REGIONS: { id: RegionId; name: string; blurb: string }[] = [
  {
    id: "pioneer-valley",
    name: "Pioneer Valley",
    blurb: "Amherst College, Mount Holyoke, Smith, Hampshire, and UMass Amherst.",
  },
  {
    id: "boston",
    name: "Boston",
    blurb: "MIT, Harvard College, Boston University, and Northeastern.",
  },
];

export const schools = sources.schools as School[];
export const calendarSources = sources.sources as CalendarSource[];

export function schoolById(id: string): School | undefined {
  return schools.find((school) => school.id === id);
}

export function regionName(id: string): string {
  return REGIONS.find((region) => region.id === id)?.name ?? id;
}

export function windowDays(): number {
  const fromEnv = Number(process.env.INGEST_WINDOW_DAYS);
  if (Number.isFinite(fromEnv) && fromEnv >= 1 && fromEnv <= 120) return Math.floor(fromEnv);
  return sources.windowDays;
}

export function enabledSources(): CalendarSource[] {
  return calendarSources.filter((source) => source.enabled);
}
