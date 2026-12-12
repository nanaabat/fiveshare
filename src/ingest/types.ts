export type NormalizedEvent = {
  schoolId: string;
  sourceId: string;
  sourcePriority: number;
  externalId: string;
  title: string;
  startMs: number;
  endMs: number | null;
  allDay: boolean;
  timeZone: string;
  location: string | null;
  description: string | null;
  url: string;
  /** Page on the school's own calendar. The public link reads "View on <school> calendar". */
  sourceUrl?: string | null;
  /** Feed status such as cancelled or postponed, when the source provides one. */
  status?: string | null;
  registrationUrl: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  online: boolean;
  category: string | null;
};

export type SourceFetchResult = {
  sourceId: string;
  schoolId: string;
  url: string;
  ok: boolean;
  fetched: number;
  stored: number;
  skipped: number;
  error?: string;
};
