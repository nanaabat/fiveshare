import Link from "next/link";
import { EventCard } from "@/components/EventCard";
import { REGIONS, schools } from "@/lib/config";
import { requireUser } from "@/lib/auth";
import { categories, listEvents } from "@/lib/events";
import { nyYmd } from "@/lib/time";

export const metadata = { title: "Events" };

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser("/events");
  const query = await searchParams;
  const one = (key: string) => {
    const value = query[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const filters = {
    region: one("region") || "",
    school: one("school") || "",
    category: one("category") || "",
    q: one("q") || "",
    from: one("from") || nyYmd(0),
    to: one("to") || "",
    page: Number(one("page") || 1),
  };
  const result = listEvents(filters, user.id);
  const cats = categories();
  const href = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (key === "page" || value === "" || value == null) continue;
      params.set(key, String(value));
    }
    params.set("page", String(page));
    return `/events?${params.toString()}`;
  };

  return (
    <div className="wrap">
      <section className="section">
        <p className="kicker">Signed in as {user.displayName}</p>
        <h1>Events</h1>
        <p className="quiet">
          Filter by school, region, date, or category. Full descriptions are on each event. These are the schools&apos;
          public listings, not events written by Fiveshare.
        </p>
        <form className="filters" method="get">
          <label>
            Region
            <select name="region" defaultValue={filters.region}>
              <option value="">All regions</option>
              {REGIONS.map((region) => (
                <option key={region.id} value={region.id}>
                  {region.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            School
            <select name="school" defaultValue={filters.school}>
              <option value="">All schools</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Category
            <select name="category" defaultValue={filters.category}>
              <option value="">All categories</option>
              {cats.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input name="from" type="date" defaultValue={filters.from} />
          </label>
          <label>
            To
            <input name="to" type="date" defaultValue={filters.to} />
          </label>
          <label>
            Search
            <input name="q" type="search" defaultValue={filters.q} placeholder="Title or place" />
          </label>
          <button className="button primary" type="submit">
            Apply
          </button>
        </form>
        <p className="quiet">
          {result.total} {result.total === 1 ? "event" : "events"}
        </p>
        {result.events.length === 0 ? (
          <p className="notice">No events match these filters. Try a wider date range or another school.</p>
        ) : (
          <div className="card-grid">
            {result.events.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
        <nav className="pager" aria-label="Pages">
          {result.page > 1 ? <Link href={href(result.page - 1)}>Previous</Link> : <span className="quiet">Previous</span>}
          <span>
            Page {result.page} of {result.pages}
          </span>
          {result.page < result.pages ? <Link href={href(result.page + 1)}>Next</Link> : <span className="quiet">Next</span>}
        </nav>
      </section>
    </div>
  );
}
