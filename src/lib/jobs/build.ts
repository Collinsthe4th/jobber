import type { NormalizedJob, SourceId } from "./types.ts";
import { classifyEligibility, type EligibilityInput } from "./eligibility.ts";
import { detectSeniority } from "./filter.ts";
import { extractApplyEmail, normalizeWhitespace } from "./text.ts";

type Draft = Omit<NormalizedJob, "eligibility" | "eligibilityNote" | "seniority" | "source"> & {
  seniority?: string | null;
};

/** Fills in the derived fields (eligibility, seniority) that every source needs. */
export function buildJob(
  source: SourceId,
  draft: Draft,
  eligibilityInput: Omit<EligibilityInput, "description">,
): NormalizedJob {
  const { eligibility, note } = classifyEligibility({ ...eligibilityInput, description: draft.description });
  return {
    ...draft,
    source,
    title: normalizeWhitespace(draft.title),
    company: normalizeWhitespace(draft.company),
    tags: [...new Set(draft.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 25),
    seniority: detectSeniority(draft.title, draft.seniority),
    applyEmail: draft.applyEmail ?? extractApplyEmail(draft.description, draft.applyUrl),
    eligibility,
    eligibilityNote: note,
  };
}

export function salaryText(min: number | null, max: number | null, currency: string | null, period: string | null) {
  if (!min && !max) return null;
  const fmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  const range = min && max && min !== max ? `${fmt(min)}-${fmt(max)}` : fmt((min ?? max)!);
  return `${currency ?? ""} ${range}${period ? ` / ${period.replace(/^annual$/, "year")}` : ""}`.trim();
}
