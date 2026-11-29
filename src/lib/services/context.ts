import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { JobForTailoring, ResumeData, TailorSettings } from "@/lib/resume/types";
import { emptyResume } from "@/lib/resume/types";
import { parseResumeData, settingsFromRow } from "@/lib/resume/validate";
import type { Eligibility } from "@/lib/jobs/types";

export interface JobRow {
  id: string;
  fingerprint: string;
  source: string;
  url: string;
  apply_url: string | null;
  title: string;
  company: string;
  company_logo: string | null;
  location: string | null;
  eligibility: Eligibility;
  eligibility_note: string | null;
  employment_type: string | null;
  seniority: string | null;
  salary_text: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  description: string | null;
  tags: string[];
  posted_at: string | null;
  first_seen_at: string;
}

export interface UserJobRow {
  id: string;
  job_id: string;
  status: string;
  match_score: number | null;
  match_breakdown: unknown;
  master_resume_id: string | null;
  notes: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
  job: JobRow;
}

export const toJobForTailoring = (j: JobRow): JobForTailoring => ({
  title: j.title,
  company: j.company,
  description: j.description ?? "",
  tags: j.tags ?? [],
  seniority: j.seniority,
  eligibility: j.eligibility,
});

export interface MasterResumeRow {
  id: string;
  name: string;
  data: unknown;
  is_default: boolean;
}

export async function loadResume(supabase: SupabaseClient, id?: string | null) {
  let q = supabase.from("master_resumes").select("id, name, data, is_default");
  q = id ? q.eq("id", id) : q.order("is_default", { ascending: false }).order("created_at", { ascending: true });
  const { data } = await q.limit(1).maybeSingle<MasterResumeRow>();
  if (!data) return null;
  let parsed: ResumeData;
  try {
    parsed = parseResumeData(data.data);
  } catch {
    parsed = emptyResume();
  }
  return { id: data.id, name: data.name, data: parsed };
}

export async function loadSettings(supabase: SupabaseClient, id?: string | null): Promise<{ id: string | null; settings: TailorSettings }> {
  let q = supabase.from("application_settings").select("*");
  q = id ? q.eq("id", id) : q.order("is_default", { ascending: false }).order("created_at", { ascending: true });
  const { data } = await q.limit(1).maybeSingle();
  return { id: data?.id ?? null, settings: settingsFromRow(data) };
}
