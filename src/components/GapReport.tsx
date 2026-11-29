import type { MatchBreakdown } from "@/lib/resume/score";

const LEVEL_LABEL = { expert: "Expert", proficient: "Proficient", familiar: "Familiar" } as const;

export function GapReport({ match }: { match: MatchBreakdown }) {
  return (
    <div className="card space-y-3 text-sm">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Fit and gaps</h2>
        <span className="text-xs text-stone-500">{match.label} fit, {match.score}/100</span>
      </div>
      <p className="text-xs text-stone-500">
        An estimate from skills, years of experience, title and location. It is not a prediction of whether you will be hired.
      </p>
      {match.matched.length > 0 && (
        <div>
          <div className="label">You have</div>
          <div className="flex flex-wrap gap-1">
            {match.matched.map((m) => (
              <span key={m.name} className={`rounded px-2 py-0.5 text-xs ${m.level === "familiar" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>
                {m.name} · {LEVEL_LABEL[m.level]}
              </span>
            ))}
          </div>
        </div>
      )}
      {match.missingRequired.length > 0 && (
        <div>
          <div className="label">Missing (required)</div>
          <div className="flex flex-wrap gap-1">
            {match.missingRequired.map((s) => (
              <span key={s} className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-900">{s}</span>
            ))}
          </div>
        </div>
      )}
      {match.missingPreferred.length > 0 && (
        <div>
          <div className="label">Missing (nice to have)</div>
          <div className="flex flex-wrap gap-1">
            {match.missingPreferred.map((s) => (
              <span key={s} className="rounded bg-stone-100 px-2 py-0.5 text-xs text-stone-700">{s}</span>
            ))}
          </div>
        </div>
      )}
      <div className="text-xs text-stone-600">
        Experience: {match.yearsYouHave} years{match.yearsRequired !== null ? ` (job asks for ${match.yearsRequired}+)` : ""}
      </div>
      {match.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-4 text-xs text-stone-600">
          {match.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
