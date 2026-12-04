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
