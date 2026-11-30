import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { STATUSES, STATUS_LABELS, ELIGIBILITY_OPTIONS, SOURCE_LABELS } from "@/lib/constants";
import { EligibilityBadge, ScoreBadge } from "@/components/Badges";
import { StatusSelect } from "@/components/StatusSelect";
import { Flash } from "@/components/Flash";
import { importJobLink, addManualJob, runAllSearches } from "./actions";
import type { UserJobRow } from "@/lib/services/context";

type Search = { status?: string; eligibility?: string; q?: string; sort?: string; error?: string; message?: string };

const daysAgo = (iso: string | null) => {
  if (!iso) return "-";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "1 day ago" : `${d} days ago`;
};

export default async function JobsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const supabase = await createClient();

  let query = supabase
    .from("user_jobs")
    .select("id, job_id, status, match_score, notes, applied_at, created_at, updated_at, master_resume_id, match_breakdown, job:jobs!inner(*)");
  if (sp.status && sp.status !== "all") query = query.eq("status", sp.status);
  else query = query.neq("status", "archived");
  if (sp.eligibility && sp.eligibility !== "all") query = query.eq("job.eligibility", sp.eligibility);
  if (sp.q) query = query.textSearch("job.search", sp.q, { type: "websearch", config: "english" });
  query =
    sp.sort === "posted"
      ? query.order("created_at", { ascending: false }) // re-sorted by posting date below
      : query.order("match_score", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });

  const { data, error } = await query.limit(300);
  const rows = (data ?? []) as unknown as UserJobRow[];
  if (sp.sort === "posted") rows.sort((a, b) => (b.job.posted_at ?? "").localeCompare(a.job.posted_at ?? ""));

  const { count: resumeCount } = await supabase.from("master_resumes").select("id", { count: "exact", head: true });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Jobs</h1>
          <p className="text-sm text-stone-600">Your application tracker. Fit scores are estimates based on your default resume.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <form action={runAllSearches} className="flex-1 sm:flex-none">
            <button className="btn w-full">Run my searches</button>
          </form>
          <a className="btn-ghost" href="/api/export?format=xlsx">Export .xlsx</a>
          <a className="btn-ghost" href="/api/export?format=csv">Export .csv</a>
        </div>
      </div>

      <Flash error={sp.error ?? error?.message} message={sp.message} />
      {!resumeCount && (
        <Flash message="Upload a master resume on the Resumes page to see fit scores and tailor applications." />
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <form action={importJobLink} className="card flex flex-col gap-2 sm:flex-row">
          <input name="url" type="url" required placeholder="Paste a job link (company careers page, Greenhouse, Lever...)" className="input" />
          <button className="btn shrink-0">Import</button>
        </form>
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium">Add a job by hand</summary>
          <form action={addManualJob} className="mt-3 space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <input name="title" required placeholder="Job title" className="input" />
              <input name="company" required placeholder="Company" className="input" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <input name="location" placeholder="Where applicants can be based" className="input" />
              <input name="url" type="url" placeholder="Link to the post" className="input" />
            </div>
            <textarea name="description" required rows={5} placeholder="Paste the full job description" className="input" />
            <button className="btn">Add job</button>
          </form>
        </details>
      </div>

      <form className="mb-4 grid grid-cols-2 gap-2 text-sm sm:flex sm:flex-wrap">
        <input name="q" defaultValue={sp.q} placeholder="Search title, company, description" className="input col-span-2 sm:max-w-xs" />
        <select name="status" defaultValue={sp.status ?? ""} className="input sm:max-w-44">
          <option value="">Active (not archived)</option>
          <option value="all">All</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </select>
        <select name="eligibility" defaultValue={sp.eligibility ?? "all"} className="input sm:max-w-44">
          <option value="all">Any eligibility</option>
          {ELIGIBILITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select name="sort" defaultValue={sp.sort ?? "score"} className="input sm:max-w-44">
          <option value="score">Best fit first</option>
          <option value="posted">Newest first</option>
        </select>
        <button className="btn-ghost">Apply filters</button>
      </form>

      {/* Phones get one card per job, because a seven-column table does not fit. */}
      <ul className="space-y-3 md:hidden">
        {rows.length === 0 && (
          <li className="card text-center text-sm text-stone-500">
            No jobs yet. Create a saved search on the <Link href="/searches" className="text-brand underline">Searches</Link> page, then
            press Run my searches, or import a job link above.
          </li>
        )}
        {rows.map((r) => (
          <li key={r.id} className="card space-y-3">
            <div className="flex items-start justify-between gap-3">
              <Link href={`/jobs/${r.id}`} className="min-w-0">
                <div className="font-medium leading-snug">{r.job.title}</div>
                <div className="truncate text-xs text-stone-500">{r.job.company}{r.job.location ? ` · ${r.job.location}` : ""}</div>
              </Link>
              <ScoreBadge score={r.match_score} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
              <EligibilityBadge value={r.job.eligibility} note={r.job.eligibility_note} />
              {r.job.salary_text && <span>{r.job.salary_text}</span>}
              <span>{daysAgo(r.job.posted_at ?? r.job.first_seen_at)}</span>
              <span>· {SOURCE_LABELS[r.job.source] ?? r.job.source}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <StatusSelect id={r.id} value={r.status} />
              <Link href={`/jobs/${r.id}`} className="text-sm font-medium text-brand">Open</Link>
            </div>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto border border-stone-200 bg-white md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-ink text-left font-mono text-[11px] uppercase tracking-wider text-stone-500">
            <tr>
              <th className="px-3 py-2">Fit</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Can apply</th>
              <th className="px-3 py-2">Pay</th>
              <th className="px-3 py-2">Posted</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-stone-500">
                  No jobs yet. Create a saved search on the <Link href="/searches" className="text-brand underline">Searches</Link> page,
                  then press Run my searches, or import a job link above.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-stone-200 hover:bg-stone-50">
                <td className="px-3 py-2"><ScoreBadge score={r.match_score} /></td>
                <td className="px-3 py-2">
                  <Link href={`/jobs/${r.id}`} className="font-medium hover:text-brand">{r.job.title}</Link>
                  <div className="text-xs text-stone-500">{r.job.company}{r.job.location ? ` · ${r.job.location}` : ""}</div>
                </td>
                <td className="px-3 py-2"><EligibilityBadge value={r.job.eligibility} note={r.job.eligibility_note} /></td>
                <td className="px-3 py-2 text-xs text-stone-600">{r.job.salary_text ?? "-"}</td>
                <td className="px-3 py-2 text-xs text-stone-600">{daysAgo(r.job.posted_at ?? r.job.first_seen_at)}</td>
                <td className="px-3 py-2 text-xs text-stone-600">{SOURCE_LABELS[r.job.source] ?? r.job.source}</td>
                <td className="px-3 py-2"><StatusSelect id={r.id} value={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
