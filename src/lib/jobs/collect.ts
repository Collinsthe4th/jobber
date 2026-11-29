import type { CompanyBoard, Eligibility, NormalizedJob, SourceQuery } from "./types.ts";
import { SourceError } from "./types.ts";
import { SOURCE_BY_ID, type SourceInfo } from "./sources.ts";
import { fetchCompanyBoard } from "./boards.ts";
import { filterJobs, parseKeywords } from "./filter.ts";
import { jobFingerprint } from "./fingerprint.ts";

export interface SearchSpec {
  keywords: string;
  excludeKeywords: string;
  sources: string[];
  eligibility: Eligibility[];
  postedWithinDays: number;
  seniority: string | null;
  companyBoards: CompanyBoard[];
}

export interface SourceReport {
  fetched: number;
  error?: string;
  blocked?: boolean;
}

export interface CollectResult {
  jobs: (NormalizedJob & { fingerprint: string })[];
  fetched: number;
  sources: Record<string, SourceReport>;
  dropped: { reason: string; count: number }[];
}

/** Runs one search across every chosen source. A failing source is reported, not fatal. */
export async function collectJobs(spec: SearchSpec, limitPerSource = 100): Promise<CollectResult> {
  const keywords = parseKeywords(spec.keywords);
  const query: SourceQuery = { keywords, postedWithinDays: spec.postedWithinDays, limit: limitPerSource };
  const reports: Record<string, SourceReport> = {};

  const tasks: { key: string; run: () => Promise<NormalizedJob[]> }[] = [
    ...spec.sources
      .filter((s): s is SourceInfo["id"] => s in SOURCE_BY_ID)
      .map((s) => ({ key: s, run: () => SOURCE_BY_ID[s].fetch(query) })),
    ...spec.companyBoards.map((b) => ({ key: `${b.ats}:${b.slug}`, run: () => fetchCompanyBoard(b) })),
  ];

  const settled = await Promise.allSettled(tasks.map((t) => t.run()));
  const all: NormalizedJob[] = [];
  settled.forEach((res, i) => {
    const key = tasks[i].key;
    if (res.status === "fulfilled") {
      reports[key] = { fetched: res.value.length };
      all.push(...res.value);
    } else {
      const err = res.reason;
      reports[key] = {
        fetched: 0,
        error: err instanceof Error ? err.message : String(err),
        blocked: err instanceof SourceError ? err.blocked : false,
      };
    }
  });

  const { kept, dropped } = filterJobs(all, {
    keywords,
    excludeKeywords: parseKeywords(spec.excludeKeywords),
    eligibility: spec.eligibility,
    postedWithinDays: spec.postedWithinDays,
    seniority: spec.seniority,
  });

  // Deduplicate across sources. When the same job appears twice, keep the one with more detail.
  const byFingerprint = new Map<string, NormalizedJob & { fingerprint: string }>();
  for (const job of kept) {
    const fingerprint = jobFingerprint(job);
    const existing = byFingerprint.get(fingerprint);
    if (!existing || job.description.length > existing.description.length) byFingerprint.set(fingerprint, { ...job, fingerprint });
  }

  return { jobs: [...byFingerprint.values()], fetched: all.length, sources: reports, dropped };
}
