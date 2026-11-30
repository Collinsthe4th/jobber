"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { STATUSES, type Status } from "@/lib/constants";
import { importFromUrl } from "@/lib/jobs/urlImport";
import { buildJob } from "@/lib/jobs/build";
import { jobFingerprint } from "@/lib/jobs/fingerprint";
import { upsertJobs, trackJobs, runSavedSearch, type SavedSearchRow } from "@/lib/services/ingest";
import { extractJobWithAi, tailorResume, writeCoverLetter } from "@/lib/resume/engine";
import { loadResume, loadSettings, toJobForTailoring, type JobRow } from "@/lib/services/context";
import { scoreMatch } from "@/lib/resume/score";
import type { NormalizedJob } from "@/lib/jobs/types";
import { syncSheetSoon } from "@/lib/services/sheetTrigger";
import { sendMatchAlert } from "@/lib/services/alerts";
import { resendConfigured } from "@/lib/email/resend";

export async function updateStatus(userJobId: string, status: string) {
  const { supabase, user } = await requireUser();
  if (!STATUSES.includes(status as Status)) throw new Error("Unknown status");
  const patch: Record<string, unknown> = { status };
  if (status === "applied") patch.applied_at = new Date().toISOString();
  const { error } = await supabase.from("user_jobs").update(patch).eq("id", userJobId);
  if (error) throw new Error(error.message);
  syncSheetSoon(user.id);
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${userJobId}`);
}

export async function saveNotes(userJobId: string, formData: FormData) {
  const { supabase, user } = await requireUser();
  await supabase.from("user_jobs").update({ notes: String(formData.get("notes") ?? "").slice(0, 5000) }).eq("id", userJobId);
  syncSheetSoon(user.id);
  revalidatePath(`/jobs/${userJobId}`);
}

async function addJobsForUser(userId: string, jobs: NormalizedJob[]) {
  const admin = createAdminClient();
  const withFp = jobs.map((j) => ({ ...j, fingerprint: jobFingerprint(j) }));
  const ids = await upsertJobs(admin, withFp, userId);
  const { supabase } = await requireUser();
  await trackJobs(supabase, userId, withFp, ids, null);
  const { data } = await supabase.from("user_jobs").select("id").eq("job_id", ids.get(withFp[0].fingerprint)!).maybeSingle();
  return data?.id as string | undefined;
}

async function jobFromLink(url: string): Promise<NormalizedJob> {
  const { job, pageText, pageTitle } = await importFromUrl(url);
  if (job) return job;
  const extracted = await extractJobWithAi(pageText, pageTitle);
  if (!extracted) throw new Error("Could not read a job from that page. Use 'Add a job by hand' and paste the description.");
  return buildJob(
    "url",
    {
      sourceJobId: null,
      url,
      applyUrl: url,
      title: extracted.title,
      company: extracted.company,
      companyLogo: null,
      location: extracted.location,
      remote: extracted.remote,
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      salaryText: null,
      description: extracted.description,
      tags: [],
      postedAt: null,
      expiresAt: null,
    },
    { locations: [extracted.location] },
  );
}

export async function importJobLink(formData: FormData) {
  const { user } = await requireUser();
  const url = String(formData.get("url") ?? "").trim();
  let target: string;
  try {
    const job = await jobFromLink(url);
    const id = await addJobsForUser(user.id, [job]);
    target = id ? `/jobs/${id}` : "/jobs?message=Job added";
  } catch (err) {
    target = `/jobs?error=${encodeURIComponent((err as Error).message)}`;
  }
  // redirect() works by throwing, so it is called outside the try block.
  redirect(target);
}

export async function addManualJob(formData: FormData) {
  const { user } = await requireUser();
  const title = String(formData.get("title") ?? "").trim();
  const company = String(formData.get("company") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim();
  if (!title || !company || !description) redirect("/jobs?error=Title, company and description are required");
  const job = buildJob(
    "url",
    {
      sourceJobId: null,
      url: url || `manual:${Date.now()}`,
      applyUrl: url || null,
      title,
      company,
      companyLogo: null,
      location: location || null,
      remote: true,
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      salaryText: null,
      description,
      tags: [],
      postedAt: new Date().toISOString(),
      expiresAt: null,
    },
    { locations: [location] },
  );
  const id = await addJobsForUser(user.id, [{ ...job, source: "url" }]);
  redirect(id ? `/jobs/${id}` : "/jobs");
}

export async function runAllSearches() {
  const { supabase, user } = await requireUser();
  const { data: searches } = await supabase.from("saved_searches").select("*").eq("active", true);
  if (!searches?.length) redirect("/searches?error=Create a saved search first");
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return redirect(`/jobs?error=${encodeURIComponent("Searches are not set up yet. Add SUPABASE_SERVICE_ROLE_KEY to the app's environment variables.")}`);
  }
  let added = 0;
  const problems: string[] = [];
  for (const s of searches as SavedSearchRow[]) {
    try {
      const r = await runSavedSearch(admin, s);
      added += r.added;
      for (const [src, rep] of Object.entries(r.sources)) if (rep.error) problems.push(`${src}: ${rep.error}`);
    } catch (err) {
      problems.push(`${s.name}: ${(err as Error).message}`);
    }
  }
  let alerted = "";
  if (added > 0 && resendConfigured()) {
    try {
      const n = await sendMatchAlert(admin, user.id);
      if (n) alerted = ` Emailed you ${n} strong match${n === 1 ? "" : "es"}.`;
    } catch (err) {
      problems.push(`alert: ${(err as Error).message}`);
    }
  }
  if (added > 0) syncSheetSoon(user.id);
  revalidatePath("/jobs");
  const msg = `Added ${added} new job${added === 1 ? "" : "s"}.${alerted}${problems.length ? ` Some sources had problems: ${problems.slice(0, 3).join("; ")}` : ""}`;
  redirect(`/jobs?message=${encodeURIComponent(msg)}`);
}

async function loadUserJob(userJobId: string) {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase.from("user_jobs").select("id, job:jobs(*)").eq("id", userJobId).single();
  if (error || !data) throw new Error("Job not found");
  return { supabase, user, job: data.job as unknown as JobRow };
}

export async function rescore(userJobId: string, formData: FormData) {
  const { supabase, job } = await loadUserJob(userJobId);
  const resume = await loadResume(supabase, String(formData.get("resumeId") || "") || null);
  const { settings } = await loadSettings(supabase, String(formData.get("settingsId") || "") || null);
  if (!resume) return redirect(`/jobs/${userJobId}?error=Add a resume first`);
  const match = scoreMatch(toJobForTailoring(job), resume.data, settings);
  await supabase.from("user_jobs").update({ match_score: match.score, match_breakdown: match, master_resume_id: resume.id }).eq("id", userJobId);
  revalidatePath(`/jobs/${userJobId}`);
}

export async function generateDocument(userJobId: string, formData: FormData) {
  const kind = formData.get("kind") === "cover_letter" ? "cover_letter" : "resume";
  const { supabase, user, job } = await loadUserJob(userJobId);
  const resume = await loadResume(supabase, String(formData.get("resumeId") || "") || null);
  if (!resume) return redirect(`/jobs/${userJobId}?error=Upload a master resume first`);
  const { id: settingsId, settings } = await loadSettings(supabase, String(formData.get("settingsId") || "") || null);
  const target = toJobForTailoring(job);

  let content: unknown;
  let warnings: unknown[];
  let generator: string;
  let gapReport: unknown = null;
  if (kind === "resume") {
    const r = await tailorResume(resume.data, settings, target);
    content = r.resume;
    warnings = r.warnings;
    generator = r.generator;
    gapReport = r.match;
    await supabase
      .from("user_jobs")
      .update({ match_score: r.match.score, match_breakdown: r.match, master_resume_id: resume.id })
      .eq("id", userJobId);
  } else {
    const r = await writeCoverLetter(resume.data, settings, target);
    content = r.letter;
    warnings = r.warnings;
    generator = r.generator;
  }

  const { count } = await supabase
    .from("documents")
    .select("id", { count: "exact", head: true })
    .eq("user_job_id", userJobId)
    .eq("kind", kind);

  const { data: doc, error } = await supabase
    .from("documents")
    .insert({
      user_id: user.id,
      user_job_id: userJobId,
      master_resume_id: resume.id,
      settings_id: settingsId,
      kind,
      content,
      gap_report: gapReport,
      warnings,
      generator,
      version: (count ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error) redirect(`/jobs/${userJobId}?error=${encodeURIComponent(error.message)}`);
  redirect(`/documents/${doc.id}`);
}
