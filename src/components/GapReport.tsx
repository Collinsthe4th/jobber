import type { MatchBreakdown } from "@/lib/resume/score";

const LEVEL_LABEL = { expert: "Expert", proficient: "Proficient", familiar: "Familiar" } as const;

export function GapReport({ match }: { match: MatchBreakdown }) {
  return (
    <div className="card space-y-4 text-sm">
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 className="font-semibold">Fit and gaps</h2>
        <span className="font-mono text-xs">
          {match.score}/100 · {match.label.toUpperCase()}
        </span>
      </div>
      <p className="text-xs text-stone-500">
        An estimate from skills, years of experience, title and location. It is not a prediction of whether you will be hired.
      </p>
      {match.matched.length > 0 && (
        <div>
          <div className="label">You have</div>
          <div className="flex flex-wrap gap-1">
            {match.matched.map((m) => (
              <span key={m.name} className={m.level === "familiar" ? "tag-dashed" : "tag"} title={LEVEL_LABEL[m.level]}>
                {m.name} · {LEVEL_LABEL[m.level]}
              </span>
            ))}
          </div>
        </div>
      )}
      {match.missingRequired.length > 0 && (
        <div>
          <div className="label">Missing, required</div>
          <div className="flex flex-wrap gap-1">
            {match.missingRequired.map((s) => (
              <span key={s} className="tag-solid">
                − {s}
              </span>
            ))}
          </div>
        </div>
      )}
      {match.missingPreferred.length > 0 && (
        <div>
          <div className="label">Missing, nice to have</div>
          <div className="flex flex-wrap gap-1">
            {match.missingPreferred.map((s) => (
              <span key={s} className="tag-dashed">
                − {s}
              </span>
            ))}
          </div>
        </div>
      )}
      <dl className="grid grid-cols-2 border-t border-line pt-3 font-mono text-xs">
        <dt className="text-stone-500">EXPERIENCE</dt>
        <dd className="text-right">
          {match.yearsYouHave} yrs{match.yearsRequired !== null ? ` / ${match.yearsRequired}+ asked` : ""}
        </dd>
      </dl>
      {match.notes.length > 0 && (
        <ul className="space-y-1 text-xs text-stone-600">
          {match.notes.map((n, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden>※</span>
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
