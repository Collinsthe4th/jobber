"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import { parseCoverLetter, parseTailoredResume } from "@/lib/resume/validate";
import { loadResume, loadSettings } from "@/lib/services/context";
import { checkCoverLetter, groundTailoredResume } from "@/lib/resume/grounding";
import { syncSheetSoon } from "@/lib/services/sheetTrigger";

/**
 * Saves the user's edits. Edits go back to "draft" so a changed document is always
 * reviewed again before it can be downloaded. User edits are kept as typed, but the
 * same checks run so the user can see anything their resume does not support.
 */
export async function saveDocument(id: string, json: string) {
  const { supabase } = await requireUser();
  const { data: doc } = await supabase.from("documents").select("id, kind, master_resume_id, settings_id, user_job_id").eq("id", id).single();
  if (!doc) throw new Error("Document not found");
  const value = JSON.parse(json);
  const content = doc.kind === "resume" ? parseTailoredResume(value) : parseCoverLetter(value);

  let warnings: { where: string; message: string }[] = [];
  const master = await loadResume(supabase, doc.master_resume_id);
  const { settings } = await loadSettings(supabase, doc.settings_id);
  if (master) {
    if (doc.kind === "resume") {
      const check = groundTailoredResume(content as ReturnType<typeof parseTailoredResume>, master.data, settings);
      // The checks were written for AI drafts. Reword them for edits the user made, which are kept as typed.
      const reword = (m: string) =>
        m
          .replace(/^Kept your original wording because the rewrite added/, "This bullet adds")
          .replace(/^Removed "(.+)" because it is not/, '"$1" is not')
          .replace(/^Used your original summary because the rewrite claimed/, "The summary claims")
          .replace(/^Dropped a (bullet|job|project) that/, "A $1");
      warnings = check.warnings.map((w) => ({ ...w, message: reword(w.message) }));
    } else {
      const { data: uj } = await supabase.from("user_jobs").select("job:jobs(description)").eq("id", doc.user_job_id).single();
      const desc = (uj?.job as unknown as { description: string } | null)?.description ?? "";
      warnings = checkCoverLetter((content as ReturnType<typeof parseCoverLetter>).paragraphs, master.data, settings, desc);
    }
  }

  const { error } = await supabase.from("documents").update({ content, warnings, status: "draft" }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/documents/${id}`);
  return { warnings };
}

export async function approveDocument(id: string) {
  const { supabase, user } = await requireUser();
  const { data: doc, error } = await supabase.from("documents").update({ status: "approved" }).eq("id", id).select("user_job_id, kind").single();
  if (error) throw new Error(error.message);
  if (doc.kind === "resume") {
    // Only move a job forward to "tailored", never backwards from applied or later.
    await supabase.from("user_jobs").update({ status: "tailored" }).eq("id", doc.user_job_id).in("status", ["new", "saved"]);
    syncSheetSoon(user.id);
  }
  revalidatePath(`/documents/${id}`);
  revalidatePath(`/jobs/${doc.user_job_id}`);
}
