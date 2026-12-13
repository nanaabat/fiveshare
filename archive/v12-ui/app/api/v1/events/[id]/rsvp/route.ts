import { apiError, apiJson, apiOptions, isUser, requireBearer } from "@/lib/api";
import { getEvent, interestFor, setInterest } from "@/lib/events";
import { registerLink, toApiEvent } from "@/lib/serialize";

async function eventResponse(request: Request, id: string, on: boolean) {
  const user = requireBearer(request);
  if (!isUser(user)) return user;
  const eventId = Number(id);
  const event = Number.isFinite(eventId) ? getEvent(eventId) : undefined;
  if (!event) return apiError("Event not found.", 404, request);
  setInterest(user.id, event.id, "rsvp", on);
  const flags = interestFor(user.id, event.id);
  const body = toApiEvent({ ...event, saved: flags.saved, going: flags.going }, true);
  return apiJson(
    {
      ...body,
      registerUrl: registerLink(body),
      note: "This RSVP is stored on the Fiveshare account. Registration with the school happens at registerUrl.",
    },
    200,
    "no-store",
    request,
  );
}

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => eventResponse(request, id, true));
}

export function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => eventResponse(request, id, false));
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
