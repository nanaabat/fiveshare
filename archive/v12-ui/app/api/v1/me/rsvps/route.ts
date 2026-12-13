import { apiError, apiJson, apiOptions, bearerUser } from "@/lib/api";
import { rsvpEvents } from "@/lib/events";
import { registerLink, toApiEvent } from "@/lib/serialize";

export function GET(request: Request) {
  const user = bearerUser(request);
  if (!user) return apiError("Sign in with a bearer token.", 401, request);
  const events = rsvpEvents(user.id).map((event) => {
    const body = toApiEvent({ ...event, going: true }, true);
    return { ...body, registerUrl: registerLink(body) };
  });
  return apiJson({ events }, 200, "no-store", request);
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}