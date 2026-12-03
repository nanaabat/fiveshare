import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";

const COOKIE = "fs_session";
const MONTH = 30 * 24 * 60 * 60 * 1000;

export type User = {
  id: number;
  email: string;
  displayName: string;
  createdAt: number;
};

function sessionSecret(): string {
  return process.env.SESSION_SECRET || "dev-only-session-secret-change-me";
}

function hashToken(token: string): string {
  return crypto.createHmac("sha256", sessionSecret()).update(token).digest("hex");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function checkPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

async function cookieSecure(): Promise<boolean> {
  if (process.env.COOKIE_SECURE === "1") return true;
  if (process.env.COOKIE_SECURE === "0") return false;
  const proto = (await headers()).get("x-forwarded-proto");
  return proto === "https";
}

export function issueToken(userId: number): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + MONTH;
  getDb().prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(hashToken(token), userId, expiresAt);
  return { token, expiresAt };
}

export function userFromToken(token: string | null | undefined): User | null {
  if (!token) return null;
  const row = getDb()
    .prepare(
      `SELECT users.id, users.email, users.display_name, users.created_at
       FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
    )
    .get(hashToken(token), Date.now()) as
    | { id: number; email: string; display_name: string; created_at: number }
    | undefined;
  if (!row) return null;
  return { id: row.id, email: row.email, displayName: row.display_name, createdAt: row.created_at };
}

export function userFromAuthorization(header: string | null): User | null {
  const match = /^Bearer\s+([A-Za-z0-9]+)$/.exec(header || "");
  return userFromToken(match?.[1]);
}

export async function createSession(userId: number): Promise<string> {
  const issued = issueToken(userId);
  const jar = await cookies();
  jar.set(COOKIE, issued.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await cookieSecure(),
    path: "/",
    maxAge: MONTH / 1000,
  });
  return issued.token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }
  jar.set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
}

export async function getCurrentUser(): Promise<User | null> {
  const jar = await cookies();
  return userFromToken(jar.get(COOKIE)?.value);
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/events";
  }
  return value;
}

export async function requireUser(nextPath = "/events"): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(safeNextPath(nextPath))}`);
  return user;
}
