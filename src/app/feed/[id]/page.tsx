import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EligibilityBadge } from "@/components/Badges";
import { ArrowLeftIcon, ExternalIcon } from "@/components/icons";
import { SOURCE_LABELS } from "@/lib/constants";
import { saveAndApply, saveJob } from "../../feed-actions";

export const metadata: Metadata = { title: "Job" };

export default async function FeedJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle();
  if (!job) notFound();
  const { data: tracked } = await supabase.from("user_jobs").select("id").eq("job_id", id).maybeSingle();

  async function save() {
    "use server";
    const trackedId = await saveJob(id);
    redirect(`/jobs/${trackedId}`);
  }

  const original = job.url?.startsWith("http") ? job.url : null;

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-mute hover:text-ink">
        <ArrowLeftIcon className="size-4" /> Feed
      </Link>
      <header className="card space-y-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{job.title}</h1>
          <p className="text-soft">
            {job.company}
            {job.location ? <span className="text-mute"> · {job.location}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <EligibilityBadge value={job.eligibility} note={job.eligibility_note} />
          {job.salary_text && <span className="tag">{job.salary_text}</span>}
          {job.employment_type && <span className="tag">{job.employment_type}</span>}
          {job.apply_email && <span className="tag">Email apply</span>}
          <span className="text-[11px] text-mute">Listing from {SOURCE_LABELS[job.source] ?? job.source}</span>
        </div>
        {job.eligibility_note && <p className="text-xs text-mute">{job.eligibility_note}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {tracked ? (
            <>
              <Link href={`/jobs/${tracked.id}/apply`} className="btn">Apply</Link>
              <Link href={`/jobs/${tracked.id}`} className="btn-ghost">Open in tracker</Link>
            </>
          ) : (
            <>
              <form action={saveAndApply.bind(null, id)}>
                <button className="btn">Apply</button>
              </form>
              <form action={save}>
                <button className="btn-ghost">Save to tracker</button>
              </form>
            </>
          )}
          {original && (
            <a href={original} target="_blank" rel="noopener noreferrer" className="btn-ghost">
              <ExternalIcon className="size-4" /> Original post
            </a>
          )}
        </div>
      </header>
      <section className="card">
        <h2 className="mb-3 text-sm font-medium text-mute">Description</h2>
        <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-soft">{job.description || "No description."}</div>
      </section>
    </article>
  );
}
