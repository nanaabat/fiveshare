import { apiError, apiJson, apiOptions, bearerUser } from "@/lib/api";

export function GET(request: Request) {
  const user = bearerUser(request);
  if (!user) return apiError("Sign in with a bearer token.", 401, request);
  return apiJson({ id: user.id, email: user.email, displayName: user.displayName }, 200, "no-store", request);
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
