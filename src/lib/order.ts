/** The cap decides which items lead the row. Everything else still follows. Nothing is dropped. */
export function reorderByCap<T>(items: T[], category: (item: T) => string, cap: number): T[] {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = category(item) || "other";
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }
  const early: T[] = [];
  const counts = new Map<string, number>();
  let moved = true;
  while (moved) {
    moved = false;
    for (const [key, list] of buckets) {
      if (list.length === 0) continue;
      if ((counts.get(key) ?? 0) >= cap) continue;
      early.push(list.shift() as T);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      moved = true;
    }
  }
  const rest: T[] = [];
  for (const list of buckets.values()) rest.push(...list);
  return [...early, ...rest];
}
