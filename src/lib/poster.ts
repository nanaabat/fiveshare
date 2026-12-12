export type Poster = {
  id: number;
  title: string;
  imageUrl: string | null;
  videoUrl: string | null;
  schoolId: string;
  schoolName: string;
  schoolShort: string;
  region: string;
  when: string;
  startMs: number;
  location: string | null;
  description: string | null;
  category: string | null;
  url: string;
  registrationUrl: string | null;
  online: boolean;
  saved?: boolean;
  going?: boolean;
  imageKind?: "photo" | "flyer" | "excluded";
  credit?: string | null;
  creditUrl?: string | null;
  embedHtml?: string | null;
  objectPosition?: string | null;
  /** Normalized source window. The photo is positioned so this rectangle fills the tile. */
  crop?: { x: number; y: number; w: number; h: number } | null;
};

export const EVENT_TYPES: { id: string; label: string; pattern: RegExp }[] = [
  { id: "dance", label: "Dance", pattern: /\b(dances?|ballet|choreograph\w*)\b/i },
  { id: "music", label: "Music", pattern: /\b(music|musical|concerts?|recitals?|jazz|orchestra|choirs?|symphony|singing)\b/i },
  { id: "fashion", label: "Fashion", pattern: /\b(fashion|runway|couture)\b/i },
  { id: "party", label: "Party", pattern: /\b(part(?:y|ies)|galas?|festivals?|mixers?)\b/i },
  { id: "networking", label: "Networking", pattern: /\b(networking|network|career fair|job fair|recruiting|employers?)\b/i },
  { id: "chill", label: "Chill", pattern: /\b(wellness|yoga|meditation|mindfulness|chill|de-?stress|coffee hour)\b/i },
  { id: "art", label: "Art", pattern: /\b(arts?|exhibits?|exhibitions?|galleries|gallery|museums?|theatres?|theaters?|films?|cinema)\b/i },
  { id: "food", label: "Food", pattern: /\b(food|dinners?|lunches?|brunches?|breakfasts?|culinary|tastings?|baking|supper)\b/i },
  { id: "academics", label: "Academics", pattern: /\b(lectures?|seminars?|colloqui\w*|symposi\w*|workshops?|conferences?|theses|thesis|dissertations?|panels?|readings?)\b/i },
];

export function eventTypeId(event: { title: string; category?: string | null; description?: string | null }): string | null {
  const hay = `${event.title} ${event.category ?? ""} ${event.description ?? ""}`;
  return EVENT_TYPES.find((type) => type.pattern.test(hay))?.id ?? null;
}

export type Channel = "webinar" | "stream" | "online";

export function channelOf(event: {
  title: string;
  category?: string | null;
  description?: string | null;
  location?: string | null;
  online?: boolean;
}): Channel | null {
  const hay = `${event.title} ${event.category ?? ""} ${event.location ?? ""} ${(event.description ?? "").slice(0, 500)}`;
  if (/\bwebinars?\b/i.test(hay)) return "webinar";
  if (/\blive[\s-]?streams?\b|\blivestream\b|\bwatch live\b/i.test(hay)) return "stream";
  if (event.online || /\bonline\b|\bvirtual\b|\bzoom\b|\bgoogle meet\b|\bteams meeting\b/i.test(hay)) return "online";
  return null;
}

const WIDTHS = [360, 480, 640, 800, 960, 1200, 1600, 2000] as const;

export function mediaWidth(width: number): number {
  return WIDTHS.find((allowed) => allowed >= width) ?? 1600;
}

export function mediaSrc(url: string, width: number): string {
  if (url.startsWith("/")) {
    const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
    return `${base}${url}`;
  }
  if (process.env.NEXT_PUBLIC_STATIC === "1") return url;
  const params = new URLSearchParams({ url, w: String(mediaWidth(width)) });
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  return `${base}/api/media?${params.toString()}`;
}

export function videoEmbed(url: string): { kind: "iframe" | "file"; src: string } | null {
  const youtube = /(?:youtube\.com\/watch\?[^\s]*v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/i.exec(url);
  if (youtube) {
    return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${youtube[1]}?rel=0&modestbranding=1` };
  }
  const vimeo = /vimeo\.com\/(?:video\/)?(\d{5,})/i.exec(url);
  if (vimeo) return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo[1]}` };
  if (/\.(mp4|webm)(\?|$)/i.test(url)) return { kind: "file", src: url };
  return null;
}

const PALETTES: [string, string][] = [
  ["#1c140c", "#e39b2b"],
  ["#12151c", "#f2efe8"],
  ["#1a1014", "#e07a5f"],
  ["#101816", "#9dccb6"],
  ["#16131c", "#d4c4a8"],
  ["#1a1208", "#f0a01a"],
];

export function palette(title: string): { wash: string; ink: string } {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) hash = (hash * 33 + title.charCodeAt(i)) >>> 0;
  const [wash, ink] = PALETTES[hash % PALETTES.length];
  return { wash, ink };
}
