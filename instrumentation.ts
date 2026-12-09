export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.STATIC_EXPORT === "1") return;
  const { startScheduler } = await import("./src/ingest/scheduler");
  startScheduler();
}
