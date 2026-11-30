import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collectJobs } from "@/lib/jobs/collect";
import { SOURCES, NIGERIA_BOARDS } from "@/lib/jobs/sources";
import { redditConfigured } from "@/lib/jobs/communitySources";
import { upsertJobs } from "./ingest";

export const FEED_ELIGIBILITY = ["nigeria", "global", "africa", "emea", "unknown"] as const;
const MIN_GAP_MS = 30 * 60_000;

export interface FeedState {
  last_run_at?: string;
  fetched?: number;
  saved?: number;
  sources?: Record<string, { fetched: number; error?: string }>;
}

export async function feedState(admin: SupabaseClient): Promise<FeedState> {
  const { data } = await admin.from("app_state").select("value").eq("key", "feed").maybeSingle();
  return (data?.value as FeedState) ?? {};
}

/**
 * Fills the shared feed: every source and the Nigerian company boards, with no keyword filter.
 * Jobs closed to applicants in Nigeria are dropped. Unclear ones are kept and labelled.
 * Runs at most every 30 minutes, so the job sites are not hit too often.
 */
export async function refreshFeed(admin: SupabaseClient, opts: { force?: boolean } = {}) {
  const state = await feedState(admin);
  if (!opts.force && state.last_run_at && Date.now() - new Date(state.last_run_at).getTime() < MIN_GAP_MS) {
    return { skipped: true as const, state };
  }
  const sources = SOURCES.map((s) => s.id).filter((id) => id !== "reddit" || redditConfigured());
  const result = await collectJobs(
    {
      keywords: "",
      excludeKeywords: "",
      sources,
      eligibility: [...FEED_ELIGIBILITY],
      postedWithinDays: 30,
      seniority: null,
      companyBoards: NIGERIA_BOARDS,
    },
    200,
  );
  const ids = await upsertJobs(admin, result.jobs);
  const next: FeedState = {
    last_run_at: new Date().toISOString(),
    fetched: result.fetched,
    saved: ids.size,
    sources: Object.fromEntries(Object.entries(result.sources).map(([k, v]) => [k, { fetched: v.fetched, ...(v.error ? { error: v.error } : {}) }])),
  };
  await admin.from("app_state").upsert({ key: "feed", value: next, updated_at: next.last_run_at });
  return { skipped: false as const, state: next };
}
