/**
 * Claim and takedown requests for unclaimed profiles.
 * Domain email or a DM code is a placeholder check. An admin still approves.
 */
import { profileSources, sourceById } from "./line-sources.mjs";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function buildClaim(source, body, opts = {}) {
  if (!source?.profile || source.claimed !== false) return { error: "That profile can't be claimed" };
  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { error: "Enter a valid email" };
  const method = body?.method === "dm" ? "dm" : body?.method === "domain" ? "domain" : null;
  if (!method) return { error: "Choose an official-domain email or a DM code" };
  if (method === "domain") {
    if (!source.officialDomain || !email.endsWith("@" + source.officialDomain)) {
      return { error: "Use an email at @" + (source.officialDomain || "the official domain") };
    }
  }
  const code = method === "dm" ? (opts.code || "five-" + Math.random().toString(36).slice(2, 8)) : null;
  return {
    row: {
      id: opts.id || crypto.randomUUID(),
      source_id: source.id,
      kind: "claim",
      email,
      method,
      code,
      note: String(body?.note || "").slice(0, 280),
      status: "pending",
      owner_user_id: null,
      created_at: opts.now || new Date().toISOString(),
    },
  };
}

export function buildTakedown(source, body, opts = {}) {
  if (!source?.profile) return { error: "No such profile" };
  const email = String(body?.email || "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { error: "Enter a valid email" };
  const note = String(body?.note || "").trim().slice(0, 500);
  if (note.length < 4) return { error: "Say briefly why this profile should come down" };
  return {
    row: {
      id: opts.id || crypto.randomUUID(),
      source_id: source.id,
      kind: "takedown",
      email,
      method: null,
      code: null,
      note,
      status: "pending",
      owner_user_id: null,
      created_at: opts.now || new Date().toISOString(),
    },
  };
}

async function ensure(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS source_claims (id TEXT PRIMARY KEY, source_id TEXT NOT NULL, kind TEXT NOT NULL, email TEXT, method TEXT, code TEXT, note TEXT, status TEXT NOT NULL, owner_user_id TEXT, created_at TEXT NOT NULL)"
  ).run();
}

export async function approvedClaim(env, sourceId) {
  if (!env?.DB) return null;
  try {
    await ensure(env);
    return await env.DB.prepare("SELECT id, email, owner_user_id FROM source_claims WHERE source_id = ?1 AND kind = 'claim' AND status = 'approved' LIMIT 1").bind(sourceId).first();
  } catch {
    return null;
  }
}

export async function saveRequest(env, row) {
  await ensure(env);
  await env.DB.prepare(
    "INSERT INTO source_claims (id, source_id, kind, email, method, code, note, status, owner_user_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)"
  ).bind(row.id, row.source_id, row.kind, row.email, row.method, row.code, row.note, row.status, row.owner_user_id, row.created_at).run();
}

export async function reviewRequest(env, claimId, approve, ownerUserId) {
  await ensure(env);
  const row = await env.DB.prepare("SELECT id, source_id, kind, email FROM source_claims WHERE id = ?1").bind(claimId).first();
  if (!row) return null;
  const status = approve ? "approved" : "rejected";
  await env.DB.prepare("UPDATE source_claims SET status = ?2, owner_user_id = ?3 WHERE id = ?1").bind(claimId, status, approve ? ownerUserId || null : null).run();
  return { ...row, status };
}

export function sourceForRoute(id) {
  return sourceById(id);
}

/** Admin records a claim after outreach. Not shown in the public UI. */
export function buildOutreachClaim(source, email, opts = {}) {
  if (!source?.profile) return { error: "No such profile" };
  const addr = String(email || "").trim().toLowerCase();
  if (!EMAIL.test(addr) || addr.length > 254) return { error: "Enter a valid email" };
  return {
    row: {
      id: opts.id || crypto.randomUUID(),
      source_id: source.id,
      kind: "claim",
      email: addr,
      method: "outreach",
      code: null,
      note: "outreach",
      status: "approved",
      owner_user_id: opts.ownerUserId || null,
      created_at: opts.now || new Date().toISOString(),
    },
  };
}

export async function adminSourceBoard(env) {
  await ensure(env);
  const rows = await env.DB.prepare("SELECT id, source_id, kind, email, method, status, note, created_at FROM source_claims ORDER BY created_at DESC LIMIT 80").all();
  const approved = new Set((rows.results || []).filter((r) => r.kind === "claim" && r.status === "approved").map((r) => r.source_id));
  const profiles = profileSources().map((s) => ({
    id: s.id,
    name: s.name,
    type: s.type,
    claimed: s.claimed !== false || approved.has(s.id),
  }));
  return { profiles, requests: rows.results || [] };
}
