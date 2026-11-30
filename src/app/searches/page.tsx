import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Flash } from "@/components/Flash";
import { SOURCE_OPTIONS, ELIGIBILITY_OPTIONS } from "@/lib/constants";
import { saveSearch, runSearchNow, deleteSearch } from "./actions";
import type { SavedSearchRow } from "@/lib/services/ingest";

type Run = {
  id: string;
  status: string;
  fetched: number;
  matched: number;
  added: number;
  error: string | null;
  sources: Record<string, { fetched?: number; error?: string; blocked?: boolean }>;
  started_at: string;
  saved_search_id: string | null;
};

function SearchForm({ s }: { s: (SavedSearchRow & { active: boolean }) | null }) {
  const sources = s?.sources ?? SOURCE_OPTIONS.map((o) => o.value);
  const elig = s?.eligibility ?? ["nigeria", "global", "africa", "emea"];
  return (
    <form action={saveSearch.bind(null, s?.id ?? null)} className="card space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="label">Name</label>
          <input name="name" defaultValue={s?.name} className="input" placeholder="Remote data roles" required />
        </div>
        <div>
          <label className="label">Keywords (comma separated, any can match)</label>
          <input name="keywords" defaultValue={s?.keywords} className="input" placeholder="data engineer, analytics engineer, python" />
        </div>
        <div>
          <label className="label">Leave out titles containing</label>
          <input name="exclude_keywords" defaultValue={s?.exclude_keywords} className="input" placeholder="senior, principal, sales" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Posted within (days)</label>
            <input name="posted_within_days" type="number" min={1} max={90} defaultValue={s?.posted_within_days ?? 14} className="input" />
          </div>
          <div>
            <label className="label">Seniority</label>
            <select name="seniority" defaultValue={s?.seniority ?? ""} className="input">
              <option value="">Any</option>
              <option value="intern">Intern</option>
              <option value="junior">Junior</option>
              <option value="mid">Mid</option>
              <option value="senior">Senior</option>
              <option value="lead">Lead</option>
            </select>
          </div>
        </div>
      </div>
      <fieldset>
        <legend className="label">Where you can apply from</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {ELIGIBILITY_OPTIONS.map((o) => (
            <label key={o.value} className="flex items-center gap-1">
              <input type="checkbox" name="eligibility" value={o.value} defaultChecked={elig.includes(o.value)} /> {o.label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-stone-500">Nigeria, Worldwide, Africa and EMEA are the groups open to applicants in Nigeria. Unclear jobs do not say where you must be based.</p>
      </fieldset>
      <fieldset>
        <legend className="label">Job sources</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {SOURCE_OPTIONS.map((o) => (
            <label key={o.value} className="flex items-center gap-1">
              <input type="checkbox" name="sources" value={o.value} defaultChecked={sources.includes(o.value)} /> {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label">Company boards (optional, one per line)</label>
        <textarea
          name="company_boards"
          rows={3}
          className="input font-mono text-xs"
          defaultValue={(s?.company_boards ?? []).map((b) => `${b.ats}: ${b.slug}`).join("\n")}
          placeholder={"greenhouse: gitlab\nlever: some-company\nhttps://jobs.ashbyhq.com/another-company"}
        />
        <p className="mt-1 text-xs text-stone-500">Follow companies that post on Greenhouse, Lever or Ashby. Paste their careers page link or write ats: name.</p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={s?.active ?? true} /> Run this search every day
      </label>
      <button className="btn">{s ? "Save changes" : "Create search"}</button>
    </form>
  );
}

export default async function SearchesPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string; edit?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: searches }, { data: runs }] = await Promise.all([
    supabase.from("saved_searches").select("*").order("created_at"),
    supabase.from("ingestion_runs").select("*").order("started_at", { ascending: false }).limit(10),
  ]);
  const list = (searches ?? []) as (SavedSearchRow & { active: boolean; last_run_at: string | null })[];
  const editing = list.find((s) => s.id === sp.edit) ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Saved searches</h1>
        <p className="text-sm text-stone-600">
          Searches pull from public remote job APIs that allow reuse. Sites that ban automated access (LinkedIn, Indeed, Glassdoor) are not
          scraped. For those, open the job and add it by hand on the Jobs page.
        </p>
      </div>
      <Flash error={sp.error} message={sp.message} />

      <div className="space-y-3">
        {list.map((s) => (
          <div key={s.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-medium">
                {s.name} {!s.active && <span className="text-xs text-stone-500">(paused)</span>}
              </div>
              <div className="text-xs text-stone-500">
                {s.keywords || "Any keywords"} · last {s.posted_within_days} days · {s.sources.length} sources
                {s.company_boards?.length ? ` + ${s.company_boards.length} company boards` : ""}
                {s.last_run_at ? ` · last run ${new Date(s.last_run_at).toLocaleString("en-GB")}` : " · never run"}
              </div>
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <form action={runSearchNow.bind(null, s.id)}>
                <button className="btn">Run now</button>
              </form>
              <Link href={`/searches?edit=${s.id}`} className="btn-ghost">Edit</Link>
              <form action={deleteSearch.bind(null, s.id)}>
                <button className="btn-ghost text-rose-700">Delete</button>
              </form>
            </div>
          </div>
        ))}
      </div>

      <div>
        <h2 className="mb-2 font-semibold">{editing ? `Edit "${editing.name}"` : "New search"}</h2>
        <SearchForm key={editing?.id ?? "new"} s={editing} />
      </div>

      {runs && runs.length > 0 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">Recent runs</h2>
          <ul className="space-y-2 text-sm">
            {(runs as Run[]).map((r) => (
              <li key={r.id} className="border-t border-stone-200 pt-2 first:border-0 first:pt-0">
                <span className={r.status === "done" ? "text-emerald-700" : r.status === "failed" ? "text-rose-700" : "text-amber-700"}>{r.status}</span>{" "}
                · {new Date(r.started_at).toLocaleString("en-GB")} · {r.fetched} checked, {r.matched} matched, {r.added} added
                {r.error && <div className="text-xs text-rose-700">{r.error}</div>}
                {Object.entries(r.sources ?? {})
                  .filter(([k, v]) => !k.startsWith("_") && v?.error)
                  .map(([k, v]) => (
                    <div key={k} className="text-xs text-amber-800">
                      {k}: {v.error}
                      {v.blocked ? " (the site is blocking or rate limiting, it will be retried on the next run)" : ""}
                    </div>
                  ))}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
