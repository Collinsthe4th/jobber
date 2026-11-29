import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { renderCoverLetterPdf, renderResumePdf } from "@/lib/pdf/documents";
import { parseCoverLetter, parseTailoredResume } from "@/lib/resume/validate";

export const runtime = "nodejs";

const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("kind, content, status, user_job:user_jobs(job:jobs(company, title))")
    .eq("id", id)
    .maybeSingle();
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Nothing leaves the app until the user has reviewed and approved it.
  if (doc.status !== "approved") return NextResponse.json({ error: "Approve this document before downloading it" }, { status: 409 });

  const job = (doc.user_job as unknown as { job: { company: string; title: string } } | null)?.job;
  let pdf: Buffer;
  let name: string;
  if (doc.kind === "resume") {
    const r = parseTailoredResume(doc.content);
    pdf = await renderResumePdf(r);
    name = `${safe(r.basics.name || "resume")}-${safe(job?.company ?? "")}-resume.pdf`;
  } else {
    const letter = parseCoverLetter(doc.content);
    const { data: master } = await supabase
      .from("documents")
      .select("master:master_resumes(data)")
      .eq("id", id)
      .maybeSingle();
    const basics = ((master?.master as unknown as { data?: { basics?: Record<string, string> } } | null)?.data?.basics ?? {}) as Record<string, string>;
    pdf = await renderCoverLetterPdf(letter, [basics.email, basics.phone, basics.location].filter(Boolean));
    name = `${safe(letter.signature || "cover-letter")}-${safe(job?.company ?? "")}-cover-letter.pdf`;
  }

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
