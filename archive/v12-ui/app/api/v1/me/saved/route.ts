import { apiError, apiJson, apiOptions, bearerUser } from "@/lib/api";
import { savedEvents } from "@/lib/events";
import { toApiEvent } from "@/lib/serialize";

export function GET(request: Request) {
  const user = bearerUser(request);
  if (!user) return apiError("Sign in with a bearer token.", 401, request);
  const events = savedEvents(user.id).map((event) => toApiEvent({ ...event, saved: true }, true));
  return apiJson({ events }, 200, "no-store", request);
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
