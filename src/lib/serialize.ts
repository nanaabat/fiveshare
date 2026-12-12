import { regionName, schoolById } from "./config";
import type { EventRow } from "./db";
import { formatIso } from "./time";

export type ApiEvent = {
  id: number;
  title: string;
  start: string;
  end: string | null;
  allDay: boolean;
  timeZone: string;
  location: string | null;
  school: { id: string; name: string; short: string; region: string; regionName: string; town: string };
  region: string;
  category: string | null;
  description: string | null;
  url: string;
  registrationUrl: string | null;
  sourceUrl: string;
  imageUrl: string | null;
  saved?: boolean;
  rsvp?: boolean;
};

export function toApiEvent(row: EventRow & { saved?: boolean; going?: boolean }, includeFlags: boolean): ApiEvent {
  const school = schoolById(row.school_id);
  const region = school?.region ?? "pioneer-valley";
  const event: ApiEvent = {
    id: row.id,
    title: row.title,
    start: formatIso(row.start_ms, row.time_zone),
    end: row.end_ms ? formatIso(row.end_ms, row.time_zone) : null,
    allDay: Boolean(row.all_day),
    timeZone: row.time_zone,
    location: row.location,
    school: {
      id: row.school_id,
      name: school?.name ?? row.school_id,
      short: school?.short ?? row.school_id,
      region,
      regionName: regionName(region),
      town: school?.town ?? "",
    },
    region,
    category: row.category,
    description: row.description,
    url: row.url,
    registrationUrl: row.registration_url,
    sourceUrl: row.source_url || row.url,
    imageUrl: row.image_url,
  };
  if (includeFlags) {
    event.saved = Boolean(row.saved);
    event.rsvp = Boolean(row.going);
  }
  return event;
}

export function registerLink(event: { url: string; registrationUrl: string | null }): string {
  return event.registrationUrl || event.url;
}
