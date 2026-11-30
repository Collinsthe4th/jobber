import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { feedState } from "@/lib/services/feed";
import { loadFeed, refreshFeedNow, type FeedFilter } from "./feed-actions";
import { FeedList } from "@/components/FeedList";
import { Flash } from "@/components/Flash";
import { RefreshIcon } from "@/components/icons";
import { SOURCE_OPTIONS } from "@/lib/constants";

export const metadata: Metadata = { title: "Feed" };

const FILTERS: { value: FeedFilter; label: string }[] = [
  { value: "open", label: "Open to Nigeria" },
  { value: "nigeria", label: "In Nigeria" },
  { value: "worldwide", label: "Worldwide" },
  { value: "africa", label: "Africa & EMEA" },
  { value: "all", label: "Everything" },
];

type Search = { filter?: string; q?: string; source?: string; error?: string; message?: string };

const when = (iso?: string) => {
  if (!iso) return "never";
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} d ago`;
};

export default async function FeedPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const filter = (FILTERS.some((f) => f.value === sp.filter) ? sp.filter : "open") as FeedFilter;
  const q = sp.q?.trim() || undefined;
  const source = sp.source || undefined;

  const [page, state] = await Promise.all([loadFeed({ filter, q, source }), feedState(createAdminClient()).catch(() => ({}) as { last_run_at?: string })]);
  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(source ? { source } : {}), filter, ...patch } as Record<string, string>);
    if (p.get("filter") === "open") p.delete("filter");
    return `/?${p}`;
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Feed</h1>
          <p className="text-sm text-mute">Every posting Jobber has found, newest first. Updated {when(state.last_run_at)}.</p>
        </div>
        <form action={refreshFeedNow}>
          <button className="btn-ghost" title="Check every source for new postings">
            <RefreshIcon className="size-4" /> Refresh
          </button>
        </form>
      </div>

      <Flash error={sp.error} message={sp.message} />

      <form className="mb-3 flex gap-2" action="/">
        {filter !== "open" && <input type="hidden" name="filter" value={filter} />}
        <input name="q" defaultValue={q} placeholder="Search roles, companies, skills" className="input" aria-label="Search the feed" />
        <select name="source" defaultValue={source ?? ""} className="input max-w-36 sm:max-w-44" aria-label="Source">
          <option value="">All sources</option>
          {SOURCE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
          <option value="greenhouse">Company boards</option>
        </select>
        <button className="btn-ghost shrink-0">Search</button>
      </form>

      <nav aria-label="Filter by where you can work" className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={href({ filter: f.value })}
            aria-current={f.value === filter ? "page" : undefined}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs transition-colors ${
              f.value === filter ? "border-line-strong bg-hover text-ink" : "border-line text-mute hover:text-ink"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {/* The key resets the list when the filters change. */}
      <FeedList key={`${filter}|${q}|${source}`} initial={page.items} initialCursor={page.nextCursor} filter={filter} q={q} source={source} />
    </div>
  );
}
