"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshFeed, FEED_ELIGIBILITY } from "@/lib/services/feed";
import { loadResume, loadSettings, toJobForTailoring, type JobRow } from "@/lib/services/context";
import { scoreMatch } from "@/lib/resume/score";
import { syncSheetSoon } from "@/lib/services/sheetTrigger";

export type FeedFilter = "open" | "nigeria" | "worldwide" | "africa" | "all";

const FILTERS: Record<FeedFilter, string[]> = {
  open: ["nigeria", "global", "africa", "emea"],
  nigeria: ["nigeria"],
  worldwide: ["global"],
  africa: ["africa", "emea"],
  all: [...FEED_ELIGIBILITY],
};

export interface FeedItem {
  id: string;
  title: string;
  company: string;
  companyLogo: string | null;
  location: string | null;
  eligibility: JobRow["eligibility"];
  eligibilityNote: string | null;
  salary: string | null;
  employmentType: string | null;
  source: string;
  postedAt: string;
  hasEmail: boolean;
  fit: number | null;
  trackedId: string | null;
}

const PAGE = 25;

/** One page of the feed, newest first. The cursor is the posting time of the last item shown. */
export async function loadFeed(opts: { filter: FeedFilter; q?: string; source?: string; cursor?: string | null }) {
  const supabase = await createClient();
  let query = supabase
    .from("jobs")
    .select("id, title, company, company_logo, location, eligibility, eligibility_note, salary_text, employment_type, source, posted_at, first_seen_at, apply_email, description, tags, seniority")
    .is("owner_id", null)
    .in("eligibility", FILTERS[opts.filter] ?? FILTERS.open)
    .order("posted_at", { ascending: false, nullsFirst: false })
    .order("first_seen_at", { ascending: false })
    .limit(PAGE);
  if (opts.q) query = query.textSearch("search", opts.q, { type: "websearch", config: "english" });
  if (opts.source) query = query.eq("source", opts.source);
  if (opts.cursor) query = query.lt("posted_at", opts.cursor);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as (JobRow & { apply_email: string | null })[];

  // Fit scores against the default resume, and which jobs are already in the tracker.
  const [resume, { settings }, tracked] = await Promise.all([
    loadResume(supabase),
    loadSettings(supabase),
    rows.length ? supabase.from("user_jobs").select("id, job_id").in("job_id", rows.map((r) => r.id)) : Promise.resolve({ data: [] }),
  ]);
  const trackedMap = new Map(((tracked.data ?? []) as { id: string; job_id: string }[]).map((t) => [t.job_id, t.id]));

  const items: FeedItem[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    company: r.company,
    companyLogo: r.company_logo,
    location: r.location,
    eligibility: r.eligibility,
    eligibilityNote: r.eligibility_note,
    salary: r.salary_text,
    employmentType: r.employment_type,
    source: r.source,
    postedAt: r.posted_at ?? r.first_seen_at,
    hasEmail: !!r.apply_email,
    fit: resume ? scoreMatch(toJobForTailoring(r), resume.data, settings).score : null,
    trackedId: trackedMap.get(r.id) ?? null,
  }));
  // Rows without a posting date sort last and cannot page further, which only cuts off the very oldest.
  const last = rows.at(-1);
  return { items, nextCursor: rows.length === PAGE && last?.posted_at ? last.posted_at : null };
}

/** Adds a feed job to the tracker (as Saved) and returns its tracker id. */
export async function saveJob(jobId: string): Promise<string> {
  const { supabase, user } = await requireUser();
  const { data: existing } = await supabase.from("user_jobs").select("id").eq("job_id", jobId).maybeSingle();
  if (existing) return existing.id;
  const { data: job } = await supabase.from("jobs").select("*").eq("id", jobId).single();
  if (!job) throw new Error("Job not found");
  const resume = await loadResume(supabase);
  const { settings } = await loadSettings(supabase);
  const match = resume ? scoreMatch(toJobForTailoring(job as JobRow), resume.data, settings) : null;
  const { data, error } = await supabase
    .from("user_jobs")
    .insert({ user_id: user.id, job_id: jobId, status: "saved", match_score: match?.score ?? null, match_breakdown: match, master_resume_id: resume?.id ?? null })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  syncSheetSoon(user.id);
  revalidatePath("/jobs");
  return data.id;
}

export async function saveAndApply(jobId: string) {
  const id = await saveJob(jobId);
  redirect(`/jobs/${id}/apply`);
}

export async function refreshFeedNow() {
  await requireUser();
  let q: Record<string, string>;
  try {
    const r = await refreshFeed(createAdminClient());
    q = r.skipped
      ? { message: "The feed was refreshed less than 30 minutes ago. New jobs will appear on the next refresh." }
      : { message: `Feed refreshed. ${r.state.saved} jobs checked from ${Object.keys(r.state.sources ?? {}).length} sources.` };
  } catch (err) {
    q = { error: (err as Error).message };
  }
  revalidatePath("/");
  redirect(`/?${new URLSearchParams(q)}`);
}
