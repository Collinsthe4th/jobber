import Link from "next/link";
import { Logo } from "./Nav";
import { ThemeToggle } from "./ThemeToggle";

type Mode = "login" | "signup";

const COPY: Record<Mode, { kicker: string; headline: string[]; sub: string; points: string[] }> = {
  login: {
    kicker: "Sign in",
    headline: ["Back to", "the search."],
    sub: "New matches from your daily searches, drafts waiting for review and the applications you are following.",
    points: ["Check new matches", "Approve your drafts", "Follow up on applications"],
  },
  signup: {
    kicker: "Create account",
    headline: ["Remote jobs", "you can actually", "apply to."],
    sub: "Jobber leaves out roles closed to your region, scores your fit and tailors your resume without inventing anything.",
    points: ["Upload your resume once", "Get matched to open roles", "Tailor, review, apply"],
  },
};

/** A plain-text sample of a job match, set like a printout. */
function SampleMatch() {
  const rows: [string, string][] = [
    ["Role", "Analytics Engineer"],
    ["Where", "Remote · Worldwide"],
    ["Fit", "84 / 100"],
    ["Have", "SQL, dbt, Python"],
    ["Missing", "Looker"],
  ];
  return (
    <figure className="max-w-sm overflow-hidden rounded-[var(--radius-card)] border border-line bg-raised">
      <figcaption className="border-b border-line px-3 py-2 text-xs text-mute">Sample match</figcaption>
      <dl className="divide-y divide-line font-mono text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[6rem_1fr]">
            <dt className="border-r border-line px-3 py-1.5 text-stone-500">{k}</dt>
            <dd className="px-3 py-1.5">{v}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

export function AuthShell({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  const copy = COPY[mode];
  return (
    <div className="grid min-h-screen grid-rows-[auto_1fr] bg-paper text-ink lg:grid-cols-2 lg:grid-rows-1">
      {/* Typographic panel: a full column on large screens, a compact header on phones and tablets. */}
      <aside className="flex flex-col gap-5 border-b border-line px-5 py-4 sm:gap-6 sm:px-8 sm:py-6 lg:gap-8 lg:border-b-0 lg:border-r lg:p-12">
        <div className="flex items-center justify-between gap-3">
          <Link href={mode === "login" ? "/login" : "/signup"} className="text-xs sm:text-sm">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-mute sm:inline">{copy.kicker}</span>
            <ThemeToggle />
          </div>
        </div>
        <div>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-[3.4rem] lg:leading-[1.02]">
            {/* Lines stack only on large screens. The space between them keeps the words apart for screen readers. */}
            {copy.headline.map((line, i) => (
              <span key={line} className="lg:block">
                {line}
                {i < copy.headline.length - 1 ? " " : ""}
              </span>
            ))}
          </h1>
          <p className="mt-4 hidden max-w-md text-stone-600 md:block">{copy.sub}</p>
        </div>
        <ol className="hidden border-t border-line lg:block">
          {copy.points.map((p, i) => (
            <li key={p} className="flex items-baseline gap-4 border-b border-line py-3">
              <span className="font-mono text-xs text-stone-500">0{i + 1}</span>
              <span>{p}</span>
            </li>
          ))}
        </ol>
        <div className="mt-auto hidden lg:block">
          <SampleMatch />
        </div>
      </aside>

      <section className="flex items-start justify-center px-5 py-8 sm:py-12 lg:items-center lg:px-12">
        <div className="w-full max-w-sm">
          {/* Two separate pages, joined by a switch so moving between them is one tap. */}
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-[var(--radius-control)] border border-line bg-raised p-1 text-sm sm:mb-8">
            <Link
              href="/login"
              aria-current={mode === "login" ? "page" : undefined}
              className={`rounded-[5px] py-2 text-center transition-colors ${mode === "login" ? "bg-hover text-ink" : "text-mute hover:text-ink"}`}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              aria-current={mode === "signup" ? "page" : undefined}
              className={`rounded-[5px] py-2 text-center transition-colors ${mode === "signup" ? "bg-hover text-ink" : "text-mute hover:text-ink"}`}
            >
              Create account
            </Link>
          </div>
          {children}
        </div>
      </section>
    </div>
  );
}
