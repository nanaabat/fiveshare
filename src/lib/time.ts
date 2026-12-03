export const CAMPUS_ZONE = "America/New_York";

type Wall = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function wallParts(date: Date, timeZone: string): Wall {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: Number(bag.hour) % 24,
    minute: Number(bag.minute),
    second: Number(bag.second),
  };
}

/** UTC millis for a clock time in an IANA zone. */
export function zonedToMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0);
  let utc = desired;
  for (let pass = 0; pass < 3; pass += 1) {
    const wall = wallParts(new Date(utc), timeZone);
    const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
    utc = desired - (wallAsUtc - utc);
  }
  return utc;
}

export function nyYmd(offsetDays = 0): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: CAMPUS_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000));
}

export function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function startOfNyDay(offsetDays = 0): number {
  const ymd = nyYmd(offsetDays);
  const parts = parseYmd(ymd);
  if (!parts) return Date.now();
  return zonedToMs(parts.year, parts.month, parts.day, 0, 0, CAMPUS_ZONE);
}

export function formatWhen(startMs: number, endMs: number | null, allDay: boolean, timeZone = CAMPUS_ZONE): string {
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(startMs));
  if (allDay) return `${date} · All day`;
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(startMs));
  if (endMs && endMs > startMs) {
    const endDay = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(new Date(endMs));
    const end = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(endMs));
    return endDay === date ? `${date} · ${time} – ${end}` : `${date} · ${time} – ${endDay} · ${end}`;
  }
  return `${date} · ${time}`;
}

/** ISO-8601 with the numeric offset of `timeZone`, not a Zulu conversion. */
export function formatIso(ms: number, timeZone = CAMPUS_ZONE): string {
  const wall = wallParts(new Date(ms), timeZone);
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const offsetMin = Math.round((wallAsUtc - ms) / 60000);
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${wall.year}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export function formatStamp(ms: number): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CAMPUS_ZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ms));
}

const TZ_ALIASES: Record<string, string> = {
  "america/new_york": CAMPUS_ZONE,
  "us/eastern": CAMPUS_ZONE,
  "eastern time (us & canada)": CAMPUS_ZONE,
  est: CAMPUS_ZONE,
  edt: CAMPUS_ZONE,
};

/** Keep a listing whose clock time falls in the window and is one occurrence, not a months-long series. */
export function acceptableSpan(
  startMs: number,
  endMs: number | null,
  allDay: boolean,
  windowStart: number,
  windowEnd: number,
): boolean {
  const end = endMs ?? startMs + (allDay ? 24 * 60 * 60 * 1000 : 0);
  if (end < windowStart || startMs >= windowEnd) return false;
  const duration = Math.max(0, end - startMs);
  const limit = allDay ? 31 * 24 * 60 * 60 * 1000 : 72 * 60 * 60 * 1000;
  return duration <= limit;
}

export function canonicalZone(raw: string | null | undefined): string {
  if (!raw) return CAMPUS_ZONE;
  const key = raw.trim().toLowerCase();
  return TZ_ALIASES[key] || raw.trim() || CAMPUS_ZONE;
}
