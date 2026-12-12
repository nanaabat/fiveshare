/** True while `next build` is producing the GitHub Pages export. */
export function isStaticExport(): boolean {
  return process.env.STATIC_EXPORT === "1" || process.env.NEXT_PUBLIC_STATIC === "1";
}

/** Prefix for a project page such as /fiveshare. Empty when the site is served from the domain root. */
export function withBase(path: string): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  if (!path.startsWith("/")) return path;
  return `${base}${path}`;
}
