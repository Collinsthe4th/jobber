import type { Eligibility, NormalizedJob } from "./types.ts";
import { simplify } from "./text.ts";

export interface JobFilter {
  keywords: string[];
  excludeKeywords: string[];
  eligibility: Eligibility[];
  postedWithinDays: number;
  seniority?: string | null;
  now?: Date;
}

/** Splits "data engineer, analytics; python" into ["data engineer", "analytics", "python"]. */
export function parseKeywords(input: string | null | undefined): string[] {
  return (input ?? "")
    .split(/[,;\n]/)
    .map((k) => k.trim())
    .filter(Boolean);
}

const SENIORITY_PATTERNS: [string, RegExp][] = [
  ["intern", /\b(intern|internship|trainee|graduate)\b/i],
  ["junior", /\b(junior|jr\.?|entry[- ]level|associate)\b/i],
  ["lead", /\b(lead|principal|staff|head of|director|vp|chief)\b/i],
  ["senior", /\b(senior|sr\.?)\b/i],
];

export function detectSeniority(title: string, sourceValue?: string | null): string {
  if (sourceValue) {
    const v = sourceValue.toLowerCase();
    if (/intern|entry/.test(v)) return v.includes("intern") ? "intern" : "junior";
    if (/junior/.test(v)) return "junior";
    if (/senior/.test(v)) return "senior";
    if (/lead|manager|director|executive|principal/.test(v)) return "lead";
    if (/mid/.test(v)) return "mid";
  }
  for (const [level, re] of SENIORITY_PATTERNS) if (re.test(title)) return level;
  return "mid";
}

function matchesKeyword(job: NormalizedJob, keyword: string): boolean {
  const k = simplify(keyword);
  if (!k) return true;
  const hay = simplify(`${job.title} ${job.tags.join(" ")} ${job.description.slice(0, 4000)}`);
  // Every word of the keyword must appear, so "data engineer" also matches "Engineer, Data Platform".
  return k.split(" ").every((w) => hay.includes(w));
}

export interface FilterOutcome {
  kept: NormalizedJob[];
  dropped: { reason: string; count: number }[];
}

export function filterJobs(jobs: NormalizedJob[], f: JobFilter): FilterOutcome {
  const now = f.now ?? new Date();
  const oldest = now.getTime() - f.postedWithinDays * 86_400_000;
  const reasons = new Map<string, number>();
  const drop = (r: string) => reasons.set(r, (reasons.get(r) ?? 0) + 1);

  const kept = jobs.filter((job) => {
    if (job.postedAt && new Date(job.postedAt).getTime() < oldest) return drop("too old"), false;
    if (job.expiresAt && new Date(job.expiresAt).getTime() < now.getTime()) return drop("expired"), false;
    if (!f.eligibility.includes(job.eligibility)) return drop(`eligibility: ${job.eligibility}`), false;
    if (f.keywords.length > 0 && !f.keywords.some((k) => matchesKeyword(job, k))) return drop("no keyword match"), false;
    if (f.excludeKeywords.some((k) => simplify(job.title).includes(simplify(k)))) return drop("excluded keyword"), false;
    if (f.seniority && f.seniority !== "any" && job.seniority && job.seniority !== f.seniority) return drop("seniority"), false;
    return true;
  });

  return { kept, dropped: [...reasons].map(([reason, count]) => ({ reason, count })) };
}
