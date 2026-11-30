import { ELIGIBILITY_LABELS, type Eligibility } from "@/lib/jobs/types";

/*
 * Black and white only, so meaning is carried by fill and border style:
 * solid fill = open to you, solid border = probably open, dashed = unclear, struck through = closed.
 */
const ELIGIBILITY_STYLE: Record<Eligibility, string> = {
  nigeria: "tag-solid",
  global: "tag-solid",
  africa: "tag-solid",
  emea: "tag",
  unknown: "tag-dashed",
  restricted: "tag-dashed line-through opacity-60",
};

export function EligibilityBadge({ value, note }: { value: Eligibility; note?: string | null }) {
  return (
    <span title={note ?? undefined} className={ELIGIBILITY_STYLE[value]}>
      {ELIGIBILITY_LABELS[value]}
    </span>
  );
}

/** Fit score as a number with a 10-segment meter, so it reads at a glance without colour. */
export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null)
    return (
      <span className="font-mono text-xs text-stone-400" title="Add a resume to see fit scores">
        --
      </span>
    );
  const filled = Math.round(score / 10);
  return (
    <span title="Estimated fit with your resume (not a hiring probability)" className="inline-flex items-center gap-2 font-mono text-xs">
      <span className={`w-7 text-right ${score >= 75 ? "font-semibold text-ink" : "text-soft"}`}>{score}</span>
      <span aria-hidden className="flex gap-px">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={`h-3 w-1 rounded-[1px] ${i < filled ? "bg-soft" : "bg-line-strong/60"}`} />
        ))}
      </span>
    </span>
  );
}
