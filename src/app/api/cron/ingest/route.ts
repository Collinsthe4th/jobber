import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runSavedSearch, type SavedSearchRow } from "@/lib/services/ingest";
import { sendMatchAlert } from "@/lib/services/alerts";
import { resendConfigured } from "@/lib/email/resend";
import { syncSheet } from "@/lib/google/sheets";
import { refreshFeed } from "@/lib/services/feed";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * The daily job. Vercel Cron calls it once a day (see vercel.json) with CRON_SECRET as a Bearer
 * token. It runs in three steps:
 * 1. every active saved search that has not run in the last 20 hours,
 * 2. one alert email per user who got new strong matches,
 * 3. a Google Sheets sync for every connected user, so sheet edits come back at least daily.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  // 0. The shared home feed, from every source and the Nigerian company boards.
  let feed: unknown;
  try {
    feed = (await refreshFeed(admin, { force: true })).state;
  } catch (err) {
    feed = { error: (err as Error).message };
  }
  const since = new Date(Date.now() - 20 * 3_600_000).toISOString();
  const { data: searches, error } = await admin
    .from("saved_searches")
    .select("*")
    .eq("active", true)
    .or(`last_run_at.is.null,last_run_at.lt.${since}`)
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const searchResults: { id: string; added?: number; error?: string }[] = [];
  const usersWithNewJobs = new Set<string>();
  for (const s of (searches ?? []) as SavedSearchRow[]) {
    try {
      const r = await runSavedSearch(admin, s);
      searchResults.push({ id: s.id, added: r.added });
      if (r.added > 0) usersWithNewJobs.add(s.user_id);
    } catch (err) {
      searchResults.push({ id: s.id, error: (err as Error).message });
    }
  }

  const alerts: { user: string; sent?: number; error?: string }[] = [];
  if (resendConfigured()) {
    for (const userId of usersWithNewJobs) {
      try {
        alerts.push({ user: userId, sent: await sendMatchAlert(admin, userId) });
      } catch (err) {
        alerts.push({ user: userId, error: (err as Error).message });
      }
    }
  }

  const syncs: { user: string; rows?: number; error?: string }[] = [];
  const { data: connections } = await admin.from("google_connections").select("user_id").limit(200);
  for (const c of connections ?? []) {
    try {
      const r = await syncSheet(admin, c.user_id);
      syncs.push({ user: c.user_id, rows: r.rows });
    } catch (err) {
      syncs.push({ user: c.user_id, error: (err as Error).message });
    }
  }

  return NextResponse.json({ feed, searches: searchResults, alerts, syncs });
}
