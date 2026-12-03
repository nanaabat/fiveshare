import { apiError, apiJson, apiOptions, readJson } from "@/lib/api";
import { formatIso } from "@/lib/time";
import { getDb } from "@/lib/db";
import { hashPassword, issueToken, normalizeEmail, validEmail } from "@/lib/auth";

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body) return apiError("Send a JSON object with email, password, and displayName.", 400, request);
  const email = normalizeEmail(String(body.email || ""));
  const password = String(body.password || "");
  const displayName = String(body.displayName || "").replace(/\s+/g, " ").trim();
  if (displayName.length < 1 || displayName.length > 40) return apiError("Choose a display name of 1 to 40 characters.", 400, request);
  if (!validEmail(email)) return apiError("Enter a valid email address.", 400, request);
  if (password.length < 8 || password.length > 200) return apiError("Use a password of at least 8 characters.", 400, request);
  const existing = getDb().prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return apiError("That email already has an account.", 409, request);
  const created = getDb()
    .prepare("INSERT INTO users (email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)")
    .run(email, await hashPassword(password), displayName, Date.now());
  const issued = issueToken(Number(created.lastInsertRowid));
  return apiJson(
    {
      token: issued.token,
      tokenType: "Bearer",
      expiresAt: formatIso(issued.expiresAt),
      user: { id: Number(created.lastInsertRowid), email, displayName },
    },
    201,
    "no-store",
    request,
  );
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
