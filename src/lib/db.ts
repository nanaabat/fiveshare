import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

let database: Database.Database | null = null;

export function databasePath(): string {
  return path.resolve(process.cwd(), process.env.DATABASE_PATH || "data/fiveshare.sqlite");
}

export function getDb(): Database.Database {
  if (database) return database;
  const file = databasePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      school_id TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_priority INTEGER NOT NULL,
      external_id TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      title TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER,
      all_day INTEGER NOT NULL DEFAULT 0,
      time_zone TEXT NOT NULL,
      location TEXT,
      description TEXT,
      url TEXT NOT NULL,
      category TEXT,
      updated_at INTEGER NOT NULL,
      UNIQUE (source_id, external_id)
    );

    CREATE TABLE IF NOT EXISTS saves (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS rsvps (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS ingest_runs (
      id INTEGER PRIMARY KEY,
      started_at INTEGER NOT NULL,
      finished_at INTEGER,
      ok INTEGER,
      summary_json TEXT
    );

    CREATE TABLE IF NOT EXISTS source_runs (
      id INTEGER PRIMARY KEY,
      run_id INTEGER NOT NULL REFERENCES ingest_runs(id) ON DELETE CASCADE,
      source_id TEXT NOT NULL,
      school_id TEXT NOT NULL,
      url TEXT NOT NULL,
      ok INTEGER NOT NULL,
      fetched INTEGER NOT NULL,
      stored INTEGER NOT NULL,
      skipped INTEGER NOT NULL,
      error TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_ms);
    CREATE INDEX IF NOT EXISTS idx_events_school ON events(school_id, start_ms);
    CREATE INDEX IF NOT EXISTS idx_events_dedupe ON events(dedupe_key);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);
  const columns = db.prepare("PRAGMA table_info(events)").all() as { name: string }[];
  const names = new Set(columns.map((column) => column.name));
  if (!names.has("registration_url")) db.exec("ALTER TABLE events ADD COLUMN registration_url TEXT");
  if (!names.has("image_url")) db.exec("ALTER TABLE events ADD COLUMN image_url TEXT");
  if (!names.has("video_url")) db.exec("ALTER TABLE events ADD COLUMN video_url TEXT");
  if (!names.has("is_online")) db.exec("ALTER TABLE events ADD COLUMN is_online INTEGER NOT NULL DEFAULT 0");
  if (!names.has("source_url")) db.exec("ALTER TABLE events ADD COLUMN source_url TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS image_lookups (
      page_url TEXT PRIMARY KEY,
      image_url TEXT,
      video_url TEXT,
      status TEXT NOT NULL,
      checked_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS image_kinds (
      image_url TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      words INTEGER NOT NULL DEFAULT 0,
      score REAL NOT NULL DEFAULT 0,
      checked_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS school_covers (
      id INTEGER PRIMARY KEY,
      school_id TEXT NOT NULL,
      image_url TEXT NOT NULL,
      page_url TEXT NOT NULL,
      credit TEXT,
      source TEXT NOT NULL,
      category TEXT,
      UNIQUE (school_id, image_url)
    );

    CREATE TABLE IF NOT EXISTS instagram_embeds (
      post_url TEXT PRIMARY KEY,
      school_id TEXT NOT NULL,
      handle TEXT NOT NULL,
      html TEXT,
      status TEXT NOT NULL,
      checked_at INTEGER NOT NULL
    );
  `);
  const coverColumns = new Set((db.prepare("PRAGMA table_info(school_covers)").all() as { name: string }[]).map((column) => column.name));
  if (!coverColumns.has("focal_x")) db.exec("ALTER TABLE school_covers ADD COLUMN focal_x INTEGER");
  if (!coverColumns.has("focal_y")) db.exec("ALTER TABLE school_covers ADD COLUMN focal_y INTEGER");
  if (!coverColumns.has("width_px")) db.exec("ALTER TABLE school_covers ADD COLUMN width_px INTEGER");
  if (!coverColumns.has("luma")) db.exec("ALTER TABLE school_covers ADD COLUMN luma INTEGER");
  if (!coverColumns.has("energy")) db.exec("ALTER TABLE school_covers ADD COLUMN energy REAL");
  const seedPath = path.join(process.cwd(), "config/school-photos.json");
  if (fs.existsSync(seedPath)) {
    const photos = JSON.parse(fs.readFileSync(seedPath, "utf8")) as {
      schoolId: string;
      imageUrl: string;
      pageUrl: string;
      credit: string | null;
      focalX: number | null;
      focalY: number | null;
      widthPx: number | null;
      luma: number | null;
      energy?: number | null;
    }[];
    const insert = db.prepare(
      `INSERT INTO school_covers (school_id, image_url, page_url, credit, source, category, focal_x, focal_y, width_px, luma, energy)
       VALUES (@schoolId, @imageUrl, @pageUrl, @credit, 'page', NULL, @focalX, @focalY, @widthPx, @luma, @energy)
       ON CONFLICT(school_id, image_url) DO UPDATE SET
         focal_x = excluded.focal_x, focal_y = excluded.focal_y, width_px = excluded.width_px,
         luma = excluded.luma, energy = excluded.energy, source = 'page'`,
    );
    const write = db.transaction((items: typeof photos) => {
      for (const item of items) insert.run(item);
    });
    write(photos);
  }
  const fitPath = path.join(process.cwd(), "config/photo-fit.json");
  if (fs.existsSync(fitPath)) {
    const fit = JSON.parse(fs.readFileSync(fitPath, "utf8")) as { images?: { schoolId: string; imageUrl: string; pageUrl: string; credit: string | null; width: number }[] };
    const insertFit = db.prepare(
      `INSERT INTO school_covers (school_id, image_url, page_url, credit, source, category, width_px)
       VALUES (@schoolId, @imageUrl, @pageUrl, @credit, 'page', NULL, @width)
       ON CONFLICT(school_id, image_url) DO NOTHING`,
    );
    const writeFit = db.transaction((items: NonNullable<typeof fit.images>) => {
      for (const item of items) {
        if (!item.imageUrl) continue;
        insertFit.run({ schoolId: item.schoolId, imageUrl: item.imageUrl, pageUrl: item.pageUrl || item.imageUrl, credit: item.credit, width: item.width });
      }
    });
    writeFit(fit.images ?? []);
  }
  database = db;
  return db;
}

export function resetDbForTests(): void {
  if (database) database.close();
  database = null;
}

export type EventRow = {
  id: number;
  school_id: string;
  source_id: string;
  source_priority: number;
  external_id: string;
  dedupe_key: string;
  title: string;
  start_ms: number;
  end_ms: number | null;
  all_day: number;
  time_zone: string;
  location: string | null;
  description: string | null;
  url: string;
  registration_url: string | null;
  image_url: string | null;
  video_url: string | null;
  is_online: number;
  category: string | null;
  source_url: string | null;
  updated_at: number;
};
