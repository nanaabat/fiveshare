import { apiError, apiJson, apiOptions, readJson } from "@/lib/api";
import { checkPassword, issueToken, normalizeEmail } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formatIso } from "@/lib/time";

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body) return apiError("Send a JSON object with email and password.", 400, request);
  const email = normalizeEmail(String(body.email || ""));
  const password = String(body.password || "");
  const row = getDb()
    .prepare("SELECT id, email, password_hash, display_name FROM users WHERE email = ?")
    .get(email) as { id: number; email: string; password_hash: string; display_name: string } | undefined;
  if (!row || !(await checkPassword(password, row.password_hash))) {
    return apiError("That email and password do not match an account.", 401, request);
  }
  const issued = issueToken(row.id);
  return apiJson(
    {
      token: issued.token,
      tokenType: "Bearer",
      expiresAt: formatIso(issued.expiresAt),
      user: { id: row.id, email: row.email, displayName: row.display_name },
    },
    200,
    "no-store",
    request,
  );
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
