import { NextResponse } from "next/server";
import { checkPassword, createSession, normalizeEmail, safeNextPath } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  const form = await request.formData();
  const email = normalizeEmail(String(form.get("email") || ""));
  const password = String(form.get("password") || "");
  const next = safeNextPath(String(form.get("next") || "/events"));
  const fail = (message: string) => {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", message);
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  };
  const row = getDb()
    .prepare("SELECT id, password_hash FROM users WHERE email = ?")
    .get(email) as { id: number; password_hash: string } | undefined;
  if (!row || !(await checkPassword(password, row.password_hash))) {
    return fail("That email and password do not match an account.");
  }
  await createSession(row.id);
  return NextResponse.redirect(new URL(next, request.url), 303);
}
