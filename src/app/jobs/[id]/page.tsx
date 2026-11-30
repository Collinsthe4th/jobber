import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { EligibilityBadge, ScoreBadge } from "@/components/Badges";
import { StatusSelect } from "@/components/StatusSelect";
import { Flash } from "@/components/Flash";
import { GapReport } from "@/components/GapReport";
import { SOURCE_LABELS } from "@/lib/constants";
import { aiAvailable } from "@/lib/ai/provider";
import type { UserJobRow } from "@/lib/services/context";
import type { MatchBreakdown } from "@/lib/resume/score";
import { generateDocument, rescore, saveNotes } from "../actions";
import { undoEmailChange } from "@/app/connections/actions";

export default async function JobDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("user_jobs").select("*, job:jobs(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const row = data as unknown as UserJobRow;
  const job = row.job;

  const [{ data: resumes }, { data: settings }, { data: docs }, { data: emails }] = await Promise.all([
    supabase.from("master_resumes").select("id, name, is_default").order("is_default", { ascending: false }),
    supabase.from("application_settings").select("id, name, is_default").order("is_default", { ascending: false }),
    supabase.from("documents").select("id, kind, version, status, generator, created_at").eq("user_job_id", id).order("created_at", { ascending: false }),
    supabase
      .from("email_events")
      .select("id, received_at, subject, from_name, category, previous_status, new_status, applied, undone")
      .eq("user_job_id", id)
      .order("received_at", { ascending: false })
      .limit(10),
  ]);

  const match = row.match_breakdown as MatchBreakdown | null;
  const applyLink = job.apply_url ?? (job.url.startsWith("http") ? job.url : null);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        <Link href="/jobs" className="inline-flex items-center gap-2 text-sm text-mute hover:text-ink"><ArrowLeftIcon className="h-4 w-4" /> All jobs</Link>
        <Flash error={sp.error} message={sp.message} />
        <div className="card">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold">{job.title}</h1>
              <p className="text-stone-600">{job.company}{job.location ? ` · ${job.location}` : ""}</p>
            </div>
            <ScoreBadge score={row.match_score} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-stone-600">
            <EligibilityBadge value={job.eligibility} note={job.eligibility_note} />
            {job.eligibility_note && <span>{job.eligibility_note}</span>}
            {job.salary_text && <span className="tag">{job.salary_text}</span>}
            {job.employment_type && <span className="tag">{job.employment_type}</span>}
            {job.seniority && <span className="tag">{job.seniority}</span>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link href={`/jobs/${row.id}/apply`} className="btn">Apply</Link>
            <StatusSelect id={row.id} value={row.status} />
            {applyLink && (
              <a href={applyLink} target="_blank" rel="noopener noreferrer" className="btn-ghost">
                Open original post
              </a>
            )}
            <span className="text-xs text-stone-500">
              Listing from {SOURCE_LABELS[job.source] ?? job.source}
            </span>
          </div>
        </div>

        <div className="card">
          <h2 className="mb-2 font-semibold">Description</h2>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-stone-700">{job.description || "No description."}</div>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="card space-y-3">
          <h2 className="font-semibold">Tailor your application</h2>
          {!resumes?.length ? (
            <p className="text-sm text-stone-600">
              <Link href="/resumes" className="text-brand underline">Upload a master resume</Link> first.
            </p>
          ) : (
            <form className="space-y-3">
              <div>
                <label className="label" htmlFor="resumeId">Master resume</label>
                <select id="resumeId" name="resumeId" className="input" defaultValue={row.master_resume_id ?? resumes[0].id}>
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}{r.is_default ? " (default)" : ""}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="settingsId">Application settings</label>
                <select id="settingsId" name="settingsId" className="input">
                  {settings?.length ? (
                    settings.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}{s.is_default ? " (default)" : ""}</option>
                    ))
                  ) : (
                    <option value="">Defaults (set them on the Settings page)</option>
                  )}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button formAction={generateDocument.bind(null, row.id)} name="kind" value="resume" className="btn">Tailor resume</button>
                <button formAction={generateDocument.bind(null, row.id)} name="kind" value="cover_letter" className="btn-ghost">Write cover letter</button>
                <button formAction={rescore.bind(null, row.id)} className="btn-ghost">Rescore</button>
              </div>
              <p className="text-xs text-stone-500">
                {aiAvailable()
                  ? "Drafts are written with a free AI model and checked against your resume. Nothing is sent anywhere until you download it."
                  : "No AI key is set, so your own bullets are selected and ordered without rewording. Add a free key to turn on rewriting."}
              </p>
            </form>
          )}
        </div>

        {docs && docs.length > 0 && (
          <div className="card">
            <h2 className="mb-2 font-semibold">Drafts</h2>
            <ul className="space-y-1 text-sm">
              {docs.map((d) => (
                <li key={d.id} className="flex justify-between">
                  <Link href={`/documents/${d.id}`} className="hover:text-brand">
                    {d.kind === "resume" ? "Resume" : "Cover letter"} v{d.version}
                  </Link>
                  <span className={`text-xs ${d.status === "approved" ? "text-emerald-700" : "text-amber-700"}`}>
                    {d.status === "approved" ? "Approved" : "Needs review"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {emails && emails.length > 0 && (
          <div className="card">
            <h2 className="mb-2 font-semibold">Emails from the company</h2>
            <ul className="divide-y divide-line border-y border-line text-sm">
              {emails.map((e) => (
                <li key={e.id} className="space-y-1 py-2">
                  <div className="truncate">{e.subject || "(no subject)"}</div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500">
                    <span>
                      {new Date(e.received_at).toLocaleDateString("en-GB")} · {e.category}
                      {e.applied && !e.undone && e.new_status ? ` · moved to ${e.new_status}` : ""}
                      {e.undone ? " · undone" : ""}
                    </span>
                    {e.applied && !e.undone && (
                      <form action={undoEmailChange.bind(null, e.id)}>
                        <button className="border border-line px-2 py-0.5 text-ink hover:bg-hover">Undo</button>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {match && <GapReport match={match} />}

        <form action={saveNotes.bind(null, row.id)} className="card space-y-2">
          <label className="label" htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={4} defaultValue={row.notes ?? ""} className="input" placeholder="Contacts, interview dates, follow ups..." />
          <button className="btn-ghost">Save notes</button>
        </form>
      </aside>
    </div>
  );
}
