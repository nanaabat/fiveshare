import { schoolById } from "./config";
import { decodeEntities } from "./text";
import type { EventRow } from "./db";
import type { Poster } from "./poster";
import { formatWhen } from "./time";

export function present(row: EventRow & { saved?: boolean; going?: boolean }): Poster {
  const school = schoolById(row.school_id);
  return {
    id: row.id,
    title: row.title,
    imageUrl: row.image_url,
    videoUrl: row.video_url,
    schoolId: row.school_id,
    schoolName: school?.name ?? row.school_id,
    schoolShort: school?.short ?? row.school_id,
    region: school?.region ?? "pioneer-valley",
    when: formatWhen(row.start_ms, row.end_ms, Boolean(row.all_day), row.time_zone),
    startMs: row.start_ms,
    location: row.location,
    description: row.description,
    category: row.category ? decodeEntities(row.category) : null,
    url: row.url,
    registrationUrl: row.registration_url,
    online: Boolean(row.is_online),
    saved: row.saved,
    going: row.going,
  };
}
