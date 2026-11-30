import { ELIGIBILITY_LABELS, type Eligibility } from "@/lib/jobs/types";

const ELIGIBILITY_STYLE: Record<Eligibility, string> = {
  global: "bg-emerald-100 text-emerald-800",
  africa: "bg-emerald-100 text-emerald-800",
  emea: "bg-sky-100 text-sky-800",
  unknown: "bg-amber-100 text-amber-800",
  restricted: "bg-rose-100 text-rose-800",
};

export function EligibilityBadge({ value, note }: { value: Eligibility; note?: string | null }) {
  return (
    <span title={note ?? undefined} className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${ELIGIBILITY_STYLE[value]}`}>
      {ELIGIBILITY_LABELS[value]}
    </span>
  );
}

export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="text-xs text-stone-400" title="Add a resume to see fit scores">-</span>;
  const style = score >= 75 ? "bg-emerald-600" : score >= 55 ? "bg-teal-500" : score >= 35 ? "bg-amber-500" : "bg-stone-500";
  return (
    <span title="Estimated fit with your resume (not a hiring probability)" className={`inline-block min-w-10 rounded px-2 py-0.5 text-center text-xs font-bold text-on-brand ${style}`}>
      {score}
    </span>
  );
}
