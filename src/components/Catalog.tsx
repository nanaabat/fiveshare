import Link from "next/link";
import { Photo } from "@/components/Photo";
import { schools, REGIONS } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import { listEvents } from "@/lib/events";
import { channelOf, EVENT_TYPES, eventTypeId } from "@/lib/poster";
import { present } from "@/lib/present";
import { nyYmd } from "@/lib/time";

function one(query: Record<string, string | string[] | undefined>, key: string): string {
  const value = query[key];
  return Array.isArray(value) ? value[0] || "" : value || "";
}

export async function Catalog({
  searchParams,
  path,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  path: "/search" | "/events";
}) {
  const query = await searchParams;
  const user = await getCurrentUser();
  const filters = {
    region: one(query, "region"),
    school: one(query, "school"),
    category: one(query, "category"),
    q: one(query, "q"),
    from: one(query, "from") || nyYmd(0),
    to: one(query, "to"),
    page: Number(one(query, "page") || 1),
  };
  const type = one(query, "type");
  const channel = one(query, "channel");
  const typed = Boolean(type || channel);
  const result = listEvents(filters, user?.id, typed ? 2000 : undefined);
  const matched = result.events.filter((event) => {
    if (type && eventTypeId(event) !== type) return false;
    if (channel && channelOf({ ...event, title: event.title, category: event.category, description: event.description, location: event.location, online: Boolean(event.is_online) }) !== channel) {
      return false;
    }
    return true;
  });
  const pageSize = 24;
  const page = typed ? Math.max(1, filters.page) : result.page;
  const total = typed ? matched.length : result.total;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const visible = typed ? matched.slice((page - 1) * pageSize, page * pageSize) : result.events;
  const href = (nextPage: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, type, channel })) {
      if (!value || key === "page") continue;
      params.set(key, String(value));
    }
    params.set("page", String(nextPage));
    return `${path}?${params.toString()}`;
  };

  return (
    <div className="page">
      <h1>{path === "/search" ? "Search" : "Events"}</h1>
      <p className="quiet">
        {total === 0 ? "No listings match." : `${total} listings.`} Browsing is open. Sign in only to save or RSVP. These are the schools&apos; public calendars.
      </p>
      <form className="filters" method="get" action={path}>
        <label>
          Search
          <input name="q" type="search" defaultValue={filters.q} placeholder="Title, place, or description" />
        </label>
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
          Type
          <select name="type" defaultValue={type}>
            <option value="">All types</option>
            {EVENT_TYPES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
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
        {channel ? <input type="hidden" name="channel" value={channel} /> : null}
        <label>
          &nbsp;
          <button className="button primary" type="submit">
            Search
          </button>
        </label>
      </form>
      <div className="catalog-grid">
        {visible.map((event) => {
          const poster = present(event);
          return (
            <Link key={poster.id} href={`/events/${poster.id}`} className="poster">
              <Photo url={poster.imageUrl} title={poster.title} kicker={poster.schoolShort} sizes="(max-width: 700px) 90vw, 280px" />
              <span className="poster-meta">
                <strong>{poster.title}</strong>
                <em>
                  {poster.schoolShort} · {poster.when}
                </em>
              </span>
            </Link>
          );
        })}
      </div>
      <div className="pager">
        {page > 1 ? <Link href={href(page - 1)}>Previous</Link> : <span />}
        <span className="quiet">
          Page {page} of {pages}
        </span>
        {page < pages ? <Link href={href(page + 1)}>Next</Link> : null}
      </div>
    </div>
  );
}
