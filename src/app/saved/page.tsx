import { EventCard } from "@/components/EventCard";
import { LocalSaved } from "@/components/LocalSaved";
import { requireUser } from "@/lib/auth";
import { rsvpEvents, savedEvents } from "@/lib/events";

export const metadata = { title: "Saved" };
export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function SavedPage() {
  if (process.env.STATIC_EXPORT === "1") return <LocalSaved />;
  const user = await requireUser("/saved");
  const saved = savedEvents(user.id).map((event) => ({ ...event, saved: true }));
  const going = rsvpEvents(user.id).map((event) => ({ ...event, going: true }));
  return (
    <div className="page">
      <h1>Saved and RSVPs</h1>
      <p className="quiet">These belong to {user.displayName}. An RSVP here is not a ticket and not a school registration.</p>
      <h2>Going</h2>
      {going.length === 0 ? <p className="notice">You have not RSVPed to an event yet.</p> : (
        <div className="card-grid">
          {going.map((event) => <EventCard key={event.id} event={event} />)}
        </div>
      )}
      <h2>Saved</h2>
      {saved.length === 0 ? <p className="notice">You have not saved an event yet.</p> : (
        <div className="card-grid">
          {saved.map((event) => <EventCard key={event.id} event={event} />)}
        </div>
      )}
    </div>
  );
}
