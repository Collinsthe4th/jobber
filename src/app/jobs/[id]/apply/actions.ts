"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendFromGmail } from "@/lib/email/gmail";
import { renderCoverLetterPdf, renderResumePdf } from "@/lib/pdf/documents";
import { parseCoverLetter, parseTailoredResume } from "@/lib/resume/validate";
import { syncSheetSoon } from "@/lib/services/sheetTrigger";

const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 50);

async function markApplied(userJobId: string, via: "email" | "external") {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("user_jobs")
    .update({ status: "applied", applied_at: new Date().toISOString(), applied_via: via })
    .eq("id", userJobId)
    .in("status", ["new", "saved", "tailored", "applied"]);
  if (error) throw new Error(error.message);
  syncSheetSoon(user.id);
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${userJobId}`);
}

export async function confirmExternalApplication(userJobId: string) {
  await markApplied(userJobId, "external");
  redirect(`/jobs/${userJobId}/apply?done=external`);
}

/**
 * Sends an email application from the user's Gmail with the approved resume (and, if chosen,
 * the approved cover letter) attached as PDFs. Only approved documents can be attached.
 */
export async function sendEmailApplication(userJobId: string, formData: FormData) {
  const { supabase, user } = await requireUser();
  const to = String(formData.get("to") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const attachLetter = formData.get("attach_letter") === "on";
  let target: string;

  try {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("Enter a valid email address to send to.");
    if (!subject || !body) throw new Error("Add a subject and a message.");

    const { data: docs } = await supabase
      .from("documents")
      .select("kind, content, status, version")
      .eq("user_job_id", userJobId)
      .eq("status", "approved")
      .order("version", { ascending: false });
    const resumeDoc = docs?.find((d) => d.kind === "resume");
    if (!resumeDoc) throw new Error("Approve a tailored resume for this job first. It is attached to the email.");
    const letterDoc = docs?.find((d) => d.kind === "cover_letter");

    const resume = parseTailoredResume(resumeDoc.content);
    const name = resume.basics.name || "Resume";
    const attachments = [{ filename: `${safe(name)}-Resume.pdf`, content: await renderResumePdf(resume) }];
    if (attachLetter && letterDoc) {
      const letter = parseCoverLetter(letterDoc.content);
      attachments.push({
        filename: `${safe(name)}-Cover-Letter.pdf`,
        content: await renderCoverLetterPdf(letter, [resume.basics.email, resume.basics.phone, resume.basics.location].filter(Boolean) as string[]),
      });
    }

    await sendFromGmail(createAdminClient(), user.id, { to, subject, text: body, attachments });
    await markApplied(userJobId, "email");
    target = `/jobs/${userJobId}/apply?done=email`;
  } catch (err) {
    target = `/jobs/${userJobId}/apply?error=${encodeURIComponent((err as Error).message)}`;
  }
  redirect(target);
}
