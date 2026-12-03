import Link from "next/link";
import { calendarSources, regionName, REGIONS, schoolById } from "@/lib/config";
import { latestIngest, schoolsVisible } from "@/ingest/run";
import { formatStamp } from "@/lib/time";

export default function HomePage() {
  const counts = schoolsVisible();
  const total = counts.reduce((sum, row) => sum + row.count, 0);
  const latest = latestIngest();
  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <p className="kicker">Pioneer Valley and Boston</p>
          <h1>What&apos;s happening on campus.</h1>
          <p className="lede">
            Fiveshare is a community calendar for Amherst College, Mount Holyoke, Smith, UMass Amherst, MIT, Harvard
            College, Boston University, and Northeastern. Listings come from each school&apos;s public calendar. Nothing
            here is invented.
          </p>
          <div className="actions">
            <Link className="button primary" href="/signup">
              Create an account
            </Link>
            <Link className="button ghost" href="/events">
              Browse events
            </Link>
          </div>
        </div>
        <figure className="hero-photo">
          <img src="/collection/dance.png" alt="A dancer in dark clothing reaches across a stage under a hanging light." />
          <figcaption>Photograph from the original Fiveshare collection. It is not a picture of a listed event.</figcaption>
        </figure>
      </section>

      <section className="section">
        <h2>{total === 0 ? "No events loaded yet" : `${total} upcoming events`}</h2>
        <p className="quiet">
          {latest
            ? `Last refresh ${formatStamp(latest.finishedAt)}. The window is the next ${latest.windowDays} days.`
            : "Run the ingestion command to pull the calendars. Until then this page stays empty on purpose."}
        </p>
        <div className="school-grid" style={{ marginTop: "1rem" }}>
          {counts.map((row) => {
            const school = schoolById(row.schoolId);
            return (
              <Link key={row.schoolId} className="school-card" href={`/events?school=${row.schoolId}`}>
                <span className={`chip ${row.schoolId}`}>{school?.short}</span>
                <strong>{school?.name}</strong>
                <p>{school ? regionName(school.region) : ""}</p>
                <p className="count">{row.count}</p>
                <p>{row.count === 1 ? "event" : "events"} in the window</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="grid-2">
        {REGIONS.map((region) => (
          <article key={region.id} className="panel">
            <h2>{region.name}</h2>
            <p>{region.blurb}</p>
            <p>
              <Link href={`/events?region=${region.id}`}>Filter {region.name} events</Link>
            </p>
          </article>
        ))}
      </section>

      <section className="section">
        <h2>Where the listings come from</h2>
        <p className="quiet">
          Each source URL lives in <code>config/sources.json</code>. A failed source keeps its previous listings and is
          marked here. Accounts, saves, and RSVPs stay in this site&apos;s database.
        </p>
        <div className="panel" style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>School</th>
                <th>Status</th>
                <th>Stored</th>
              </tr>
            </thead>
            <tbody>
              {calendarSources.map((source) => {
                const result = latest?.sources.find((item) => item.sourceId === source.id);
                return (
                  <tr key={source.id}>
                    <td>
                      {source.label}
                      {!source.enabled ? " (off)" : ""}
                      <div className="quiet">{source.notes}</div>
                    </td>
                    <td>{schoolById(source.schoolId)?.short}</td>
                    <td>
                      {!source.enabled ? "Not scheduled" : result ? (result.ok ? <span className="ok">Loaded</span> : <span className="bad">Failed</span>) : "Not run"}
                      {result?.error ? <div className="quiet">{result.error}</div> : null}
                    </td>
                    <td>{result ? result.stored : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
