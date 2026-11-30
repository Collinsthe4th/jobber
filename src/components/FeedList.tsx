"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { loadFeed, saveJob, type FeedFilter, type FeedItem } from "@/app/feed-actions";
import { EligibilityBadge } from "./Badges";
import { BookmarkIcon } from "./icons";
import { SOURCE_LABELS } from "@/lib/constants";

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "Today" : d === 1 ? "1d" : d < 30 ? `${d}d` : `${Math.floor(d / 30)}mo`;
};

/** A two-letter mark for companies without a logo. */
function Monogram({ name, logo }: { name: string; logo: string | null }) {
  const letters = name.replace(/^u\//, "").replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo} alt="" loading="lazy" className="size-10 shrink-0 rounded-lg border border-line bg-paper object-contain p-1 grayscale" />
  ) : (
    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-paper font-mono text-xs text-soft">
      {letters}
    </span>
  );
}

function FeedRow({ item }: { item: FeedItem }) {
  const [tracked, setTracked] = useState(item.trackedId);
  const [pending, start] = useTransition();
  return (
    <li className="group relative flex gap-3 border-b border-line px-1 py-4 last:border-b-0 sm:gap-4 sm:px-3">
      <Monogram name={item.company} logo={item.companyLogo} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/feed/${item.id}`} className="font-semibold leading-snug text-ink after:absolute after:inset-0 hover:underline">
              {item.title}
            </Link>
            <div className="mt-0.5 truncate text-sm text-soft">
              {item.company}
              {item.location ? <span className="text-mute"> · {item.location}</span> : null}
            </div>
          </div>
          <span className="shrink-0 text-xs text-mute">{ago(item.postedAt)}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <EligibilityBadge value={item.eligibility} note={item.eligibilityNote} />
          {item.salary && <span className="tag">{item.salary}</span>}
          {item.employmentType && <span className="tag">{item.employmentType}</span>}
          {item.hasEmail && <span className="tag" title="You can apply by email from Jobber">Email apply</span>}
          <span className="text-[11px] text-mute">{SOURCE_LABELS[item.source] ?? item.source}</span>
          {item.fit !== null && (
            <span className="ml-auto font-mono text-[11px] text-soft" title="Estimated fit with your default resume">
              Fit {item.fit}
            </span>
          )}
        </div>
      </div>
      {/* Sits above the full-row link so saving does not open the job. */}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            if (!tracked) setTracked(await saveJob(item.id));
          })
        }
        aria-label={tracked ? "Saved to tracker" : "Save to tracker"}
        title={tracked ? "In your tracker" : "Save to tracker"}
        className={`relative z-10 grid size-9 shrink-0 place-items-center self-center rounded-[var(--radius-control)] border transition-colors ${
          tracked ? "border-line-strong bg-hover text-ink" : "border-line text-mute hover:bg-hover hover:text-ink"
        }`}
      >
        <BookmarkIcon className={`size-4 ${tracked ? "fill-current" : ""}`} />
      </button>
    </li>
  );
}

export function FeedList({
  initial,
  initialCursor,
  filter,
  q,
  source,
}: {
  initial: FeedItem[];
  initialCursor: string | null;
  filter: FeedFilter;
  q?: string;
  source?: string;
}) {
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  // Load the next page when the bottom of the list scrolls into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor) return;
    const io = new IntersectionObserver(
      async (entries) => {
        if (!entries[0].isIntersecting || loading) return;
        setLoading(true);
        try {
          const page = await loadFeed({ filter, q, source, cursor });
          setItems((prev) => [...prev, ...page.items.filter((i) => !prev.some((p) => p.id === i.id))]);
          setCursor(page.nextCursor);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setLoading(false);
        }
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, loading, filter, q, source]);

  if (items.length === 0) {
    return <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong px-4 py-12 text-center text-sm text-mute">No postings match. Try another filter, or refresh the feed.</p>;
  }

  return (
    <>
      <ul className="rounded-[var(--radius-card)] border border-line bg-raised px-3 sm:px-2">
        {items.map((item) => (
          <FeedRow key={item.id} item={item} />
        ))}
      </ul>
      <div ref={sentinel} className="py-6 text-center text-xs text-mute">
        {error ? `Could not load more: ${error}` : cursor ? (loading ? "Loading more…" : "") : "You have reached the end of the feed."}
      </div>
    </>
  );
}
