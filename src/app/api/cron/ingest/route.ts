import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runSavedSearch, type SavedSearchRow } from "@/lib/services/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Runs every active saved search once. Vercel Cron calls this daily (see vercel.json) and
 * sends CRON_SECRET as a Bearer token. Searches that already ran in the last 20 hours are
 * skipped, which also keeps us well inside the job APIs' fair use limits.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  const since = new Date(Date.now() - 20 * 3_600_000).toISOString();
  const { data: searches, error } = await admin
    .from("saved_searches")
    .select("*")
    .eq("active", true)
    .or(`last_run_at.is.null,last_run_at.lt.${since}`)
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results: { id: string; added?: number; error?: string }[] = [];
  for (const s of (searches ?? []) as SavedSearchRow[]) {
    try {
      const r = await runSavedSearch(admin, s);
      results.push({ id: s.id, added: r.added });
    } catch (err) {
      results.push({ id: s.id, error: (err as Error).message });
    }
  }
  return NextResponse.json({ ran: results.length, results });
}
