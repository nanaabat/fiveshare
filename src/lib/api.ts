import { NextResponse } from "next/server";
import { userFromAuthorization, type User } from "./auth";
import { corsHeaders } from "./cors";

export { corsHeaders };

export function apiOptions(request?: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export function apiJson(body: unknown, status = 200, cache = "no-store", request?: Request): NextResponse {
  return NextResponse.json(body, { status, headers: { ...corsHeaders(request), "Cache-Control": cache } });
}

export function apiError(message: string, status: number, request?: Request): NextResponse {
  return apiJson({ error: message }, status, "no-store", request);
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function bearerUser(request: Request): User | null {
  return userFromAuthorization(request.headers.get("authorization"));
}

export function requireBearer(request: Request): User | NextResponse {
  const user = bearerUser(request);
  if (!user) return apiError("Sign in with a bearer token.", 401);
  return user;
}

export function isUser(value: User | NextResponse): value is User {
  return "email" in value;
}
