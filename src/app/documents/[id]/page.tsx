import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DocumentEditor } from "./DocumentEditor";
import { GapReport } from "@/components/GapReport";
import type { MatchBreakdown } from "@/lib/resume/score";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, kind, content, warnings, gap_report, generator, status, version, user_job_id, user_job:user_jobs(job:jobs(title, company))")
    .eq("id", id)
    .maybeSingle();
  if (!doc) notFound();
  const job = (doc.user_job as unknown as { job: { title: string; company: string } } | null)?.job;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <Link href={`/jobs/${doc.user_job_id}`} className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-stone-500 hover:text-ink"><ArrowLeftIcon className="h-4 w-4" /> Back to the job</Link>
        <h1 className="mt-2 text-xl font-bold">
          {doc.kind === "resume" ? "Tailored resume" : "Cover letter"} v{doc.version}
          {job ? <span className="font-normal text-stone-500"> for {job.title} at {job.company}</span> : null}
        </h1>
        <p className="mb-4 text-xs text-stone-500">
          Made by {doc.generator.startsWith("ai:") ? `${doc.generator.slice(3)} (free AI) and checked against your resume` : "rules from your own resume text"}.
          Read every line before you approve it.
        </p>
        <DocumentEditor id={doc.id} kind={doc.kind} initial={doc.content} initialWarnings={doc.warnings ?? []} status={doc.status} />
      </div>
      <aside className="space-y-4">
        {doc.gap_report ? <GapReport match={doc.gap_report as MatchBreakdown} /> : null}
      </aside>
    </div>
  );
}
