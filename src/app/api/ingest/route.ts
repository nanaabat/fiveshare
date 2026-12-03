import { NextResponse } from "next/server";
import { latestIngest, runIngest } from "@/ingest/run";

export async function GET() {
  return NextResponse.json(latestIngest() ?? { ok: false, sources: [], visibleBySchool: [] });
}

export async function POST(request: Request) {
  const secret = process.env.INGEST_SECRET;
  const header = request.headers.get("authorization") || "";
  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const summary = await runIngest();
    return NextResponse.json(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingest failed";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
