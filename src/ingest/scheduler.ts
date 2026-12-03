import { latestIngest, runIngest } from "./run";

let started = false;

export function startScheduler(): void {
  if (started) return;
  if (process.env.FIVESHARE_DISABLE_SCHEDULER === "1") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.npm_lifecycle_event === "build") return;
  started = true;
  const hours = Number(process.env.INGEST_INTERVAL_HOURS || 6);
  const interval = (Number.isFinite(hours) && hours > 0 ? hours : 6) * 60 * 60 * 1000;

  const tick = () => {
    const last = latestIngest();
    if (last && Date.now() - last.finishedAt < interval) return;
    runIngest().catch((error: unknown) => {
      console.error("Scheduled ingest failed:", error instanceof Error ? error.message : error);
    });
  };

  setTimeout(tick, 4000);
  setInterval(tick, Math.min(interval, 60 * 60 * 1000));
}
