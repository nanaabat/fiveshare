import { NextResponse } from "next/server";
import { getCurrentUser, safeNextPath } from "@/lib/auth";
import { getEvent, setInterest } from "@/lib/events";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const { id } = await context.params;
  const eventId = Number(id);
  if (!user) {
    const next = safeNextPath(String((await request.clone().formData()).get("next") || `/events/${eventId}`));
    const url = new URL("/login", request.url);
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  }
  if (!Number.isFinite(eventId) || !getEvent(eventId)) {
    return NextResponse.redirect(new URL("/events", request.url), 303);
  }
  const form = await request.formData();
  const intent = String(form.get("intent") || "");
  if (intent === "save") setInterest(user.id, eventId, "save", true);
  if (intent === "unsave") setInterest(user.id, eventId, "save", false);
  if (intent === "rsvp") setInterest(user.id, eventId, "rsvp", true);
  if (intent === "unrsvp") setInterest(user.id, eventId, "rsvp", false);
  const next = safeNextPath(String(form.get("next") || `/events/${eventId}`));
  return NextResponse.redirect(new URL(next, request.url), 303);
}
