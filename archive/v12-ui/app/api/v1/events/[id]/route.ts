import { apiError, apiJson, apiOptions, bearerUser } from "@/lib/api";
import { getEvent, interestFor } from "@/lib/events";
import { toApiEvent } from "@/lib/serialize";

export function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => {
    const eventId = Number(id);
    const event = Number.isFinite(eventId) ? getEvent(eventId) : undefined;
    if (!event) return apiError("Event not found.", 404, request);
    const user = bearerUser(request);
    const flags = user ? interestFor(user.id, event.id) : undefined;
    return apiJson(toApiEvent({ ...event, saved: flags?.saved, going: flags?.going }, Boolean(user)), 200, "public, max-age=60", request);
  });
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
