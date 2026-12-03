import { NextResponse } from "next/server";
import { createSession, hashPassword, normalizeEmail, safeNextPath, validEmail } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  const form = await request.formData();
  const email = normalizeEmail(String(form.get("email") || ""));
  const password = String(form.get("password") || "");
  const displayName = String(form.get("displayName") || "").replace(/\s+/g, " ").trim();
  const next = safeNextPath(String(form.get("next") || "/events"));
  const fail = (message: string) => {
    const url = new URL("/signup", request.url);
    url.searchParams.set("error", message);
    url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  };
  if (displayName.length < 1 || displayName.length > 40) return fail("Choose a display name of 1 to 40 characters.");
  if (!validEmail(email)) return fail("Enter a valid email address.");
  if (password.length < 8 || password.length > 200) return fail("Use a password of at least 8 characters.");
  const db = getDb();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return fail("That email already has an account. Log in instead.");
  const created = db
    .prepare("INSERT INTO users (email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)")
    .run(email, await hashPassword(password), displayName, Date.now());
  await createSession(Number(created.lastInsertRowid));
  return NextResponse.redirect(new URL(next, request.url), 303);
}
