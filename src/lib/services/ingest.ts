import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collectJobs, type SearchSpec } from "@/lib/jobs/collect";
import type { CompanyBoard, Eligibility, NormalizedJob } from "@/lib/jobs/types";
import { jobFingerprint } from "@/lib/jobs/fingerprint";
import { scoreMatch } from "@/lib/resume/score";
import { loadResume, loadSettings } from "./context";

export interface SavedSearchRow {
  id: string;
  user_id: string;
  name: string;
  keywords: string;
  exclude_keywords: string;
  sources: string[];
  eligibility: Eligibility[];
  posted_within_days: number;
  seniority: string | null;
  company_boards: CompanyBoard[];
}

export function jobToRow(job: NormalizedJob & { fingerprint?: string }, ownerId: string | null = null) {
  const fp = job.fingerprint ?? jobFingerprint(job);
  return {
    // Jobs a user adds themselves get their own fingerprint so they never overwrite a shared listing.
    fingerprint: ownerId ? `u:${ownerId}:${fp}` : fp,
    owner_id: ownerId,
    source: job.source,
    source_job_id: job.sourceJobId,
    url: job.url,
    apply_url: job.applyUrl,
    title: job.title,
    company: job.company,
    company_logo: job.companyLogo,
    location: job.location,
    remote: job.remote,
    eligibility: job.eligibility,
    eligibility_note: job.eligibilityNote,
    employment_type: job.employmentType,
    seniority: job.seniority,
    salary_min: job.salaryMin,
    salary_max: job.salaryMax,
    salary_currency: job.salaryCurrency,
    salary_period: job.salaryPeriod,
    salary_text: job.salaryText,
    description: job.description.slice(0, 50_000),
    tags: job.tags,
    posted_at: job.postedAt,
    expires_at: job.expiresAt,
    apply_email: job.applyEmail ?? null,
    last_seen_at: new Date().toISOString(),
  };
}

/** Saves shared job rows (service role) and returns their ids by fingerprint. */
export async function upsertJobs(admin: SupabaseClient, jobs: (NormalizedJob & { fingerprint?: string })[], ownerId: string | null = null) {
  const ids = new Map<string, string>();
  const rows = jobs.map((j) => jobToRow(j, ownerId));
  for (let i = 0; i < rows.length; i += 200) {
    const { data, error } = await admin.from("jobs").upsert(rows.slice(i, i + 200), { onConflict: "fingerprint" }).select("id, fingerprint");
    if (error) throw new Error(`Saving jobs failed: ${error.message}`);
    // Map back to the plain fingerprint so callers can look jobs up the same way either way.
    for (const r of data ?? []) ids.set(ownerId ? r.fingerprint.replace(`u:${ownerId}:`, "") : r.fingerprint, r.id);
  }
  return ids;
}

/**
 * Adds jobs to one user's tracker and scores them against their default resume and settings.
 * `db` is either the user's own client or the service role client (for scheduled runs).
 */
export async function trackJobs(
  db: SupabaseClient,
  userId: string,
  jobs: (NormalizedJob & { fingerprint: string })[],
  ids: Map<string, string>,
  savedSearchId: string | null,
) {
  const resume = await loadResumeFor(db, userId);
  const { settings } = await loadSettingsFor(db, userId);
  const rows = jobs
    .filter((j) => ids.has(j.fingerprint))
    .map((j) => {
      const match = resume ? scoreMatch({ ...j, eligibility: j.eligibility }, resume.data, settings) : null;
      return {
        user_id: userId,
        job_id: ids.get(j.fingerprint)!,
        saved_search_id: savedSearchId,
        master_resume_id: resume?.id ?? null,
        match_score: match?.score ?? null,
        match_breakdown: match,
      };
    });
  if (rows.length === 0) return 0;
  // ignoreDuplicates keeps the status and notes of jobs the user is already tracking.
  const { data, error } = await db.from("user_jobs").upsert(rows, { onConflict: "user_id,job_id", ignoreDuplicates: true }).select("id");
  if (error) throw new Error(`Saving to your tracker failed: ${error.message}`);
  return data?.length ?? 0;
}

// The service role client sees every user's rows, so scheduled runs must filter by user.
async function loadResumeFor(db: SupabaseClient, userId: string) {
  const { data } = await db
    .from("master_resumes")
    .select("id")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data ? loadResume(db, data.id) : null;
}

async function loadSettingsFor(db: SupabaseClient, userId: string) {
  const { data } = await db
    .from("application_settings")
    .select("id")
    .eq("user_id", userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return loadSettings(db, data?.id ?? null);
}

export function specFromRow(row: SavedSearchRow): SearchSpec {
  return {
    keywords: row.keywords,
    excludeKeywords: row.exclude_keywords,
    sources: row.sources,
    eligibility: row.eligibility,
    postedWithinDays: row.posted_within_days,
    seniority: row.seniority,
    companyBoards: Array.isArray(row.company_boards) ? row.company_boards : [],
  };
}

/** Runs one saved search end to end and logs the run. Uses the service role for shared job rows. */
export async function runSavedSearch(admin: SupabaseClient, search: SavedSearchRow) {
  const { data: run } = await admin
    .from("ingestion_runs")
    .insert({ user_id: search.user_id, saved_search_id: search.id })
    .select("id")
    .single();
  try {
    const result = await collectJobs(specFromRow(search));
    const ids = await upsertJobs(admin, result.jobs);
    const added = await trackJobs(admin, search.user_id, result.jobs, ids, search.id);
    const failed = Object.values(result.sources).filter((s) => s.error).length;
    const total = Object.keys(result.sources).length;
    await admin
      .from("ingestion_runs")
      .update({
        status: failed === 0 ? "done" : failed === total ? "failed" : "partial",
        sources: { ...result.sources, _dropped: result.dropped },
        fetched: result.fetched,
        matched: result.jobs.length,
        added,
        finished_at: new Date().toISOString(),
      })
      .eq("id", run?.id);
    await admin.from("saved_searches").update({ last_run_at: new Date().toISOString() }).eq("id", search.id);
    return { fetched: result.fetched, matched: result.jobs.length, added, sources: result.sources };
  } catch (err) {
    await admin
      .from("ingestion_runs")
      .update({ status: "failed", error: (err as Error).message, finished_at: new Date().toISOString() })
      .eq("id", run?.id);
    throw err;
  }
}
