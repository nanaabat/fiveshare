import { withBase } from "@/lib/mode";
import { readReport } from "@/ingest/verify";

const CALENDARS: { name: string; href: string }[] = [
  { name: "Amherst Hub", href: "https://thehub.amherst.edu/" },
  { name: "Mount Holyoke", href: "https://events.mtholyoke.edu/" },
  { name: "Smith", href: "https://www.smith.edu/news-events/events" },
  { name: "Hampshire Engage", href: "https://engage.hampshire.edu/events" },
  { name: "UMass", href: "https://events.umass.edu/" },
  { name: "MIT", href: "https://calendar.mit.edu/" },
  { name: "Harvard College", href: "https://events.college.harvard.edu/" },
  { name: "Boston University", href: "https://www.bu.edu/calendar/" },
  { name: "Northeastern", href: "https://calendar.northeastern.edu/" },
];

export function SiteFooter() {
  const updated = readReport()?.updatedAt ?? null;
  return (
    <footer className="orange-footer">
      <div>
        <h2>How you can organize an event?</h2>
        <p>
          Fiveshare does not take submissions and does not host events. Post the event on your campus calendar. Those public
          feeds are what shows up here.
        </p>
        <ul>
          {CALENDARS.map((calendar) => (
            <li key={calendar.href}>
              <a href={calendar.href} target="_blank" rel="noreferrer">
                {calendar.name}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2>How to use this?</h2>
        <ol>
          <li>Choose Pioneer Valley or Boston.</li>
          <li>Browse a school row, a type, or search.</li>
          <li>Open a photo for the time, place, and description. If the listing has a video, it plays there.</li>
          <li>Sign in only when you want to save an event or RSVP.</li>
          <li>Register on the school&apos;s own page. An RSVP here is a reminder, not a ticket.</li>
        </ol>
      </div>
      <div>
        <h2>More info</h2>
        <p>
          Fiveshare is a community calendar for the Five Colleges and Boston. Listings are copied from each school. Nothing
          here is invented.
        </p>
        <p>Questions about a listing belong with the school that published it. Fiveshare does not have a public inbox yet, and password reset needs an email provider, which is not connected.</p>
        <p>
          <a href={withBase("/")}>Pioneer Valley</a>
          {" · "}
          <a href={withBase(process.env.NEXT_PUBLIC_STATIC === "1" ? "/boston" : "/?region=boston")}>Boston</a>
        </p>
        <p className="footer-mark">@fiveshare</p>
        {updated ? <p>Last updated {updated}</p> : null}
      </div>
    </footer>
  );
}
