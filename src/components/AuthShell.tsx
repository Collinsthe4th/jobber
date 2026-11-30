import Link from "next/link";
import { Logo } from "./Nav";
import { ThemeToggle } from "./ThemeToggle";
import { CheckIcon } from "./icons";

type Mode = "login" | "signup";

const COPY: Record<Mode, { headline: string; sub: string; points: string[] }> = {
  login: {
    headline: "Welcome back. Your next role is in here somewhere.",
    sub: "Pick up where you left off: new matches, drafts waiting for review and applications to follow up.",
    points: ["New jobs from your daily searches", "Drafts you still need to approve", "Every application and its status"],
  },
  signup: {
    headline: "Remote jobs you can actually apply to.",
    sub: "Jobber filters out roles that are closed to your region, scores your fit and tailors your resume without inventing anything.",
    points: ["Upload your resume once", "Get matched to worldwide and Africa-friendly roles", "Tailor, review and apply"],
  },
};

/** A sample match card for the brand panel, so new visitors can see what the app produces. */
function SampleCard() {
  return (
    <div className="w-full max-w-sm rotate-[-2deg] rounded-xl border border-[#ffffff26] bg-[#ffffff1a] p-4 text-sm shadow-2xl backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-semibold text-[#fff]">Analytics Engineer</div>
          <div className="text-xs text-[#ccfbf1cc]">Remote · Worldwide</div>
        </div>
        <span className="rounded bg-[#6ee7b7] px-2 py-0.5 text-xs font-bold text-[#022c22]">84</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-1 text-[11px]">
        {["SQL", "dbt", "Python"].map((s) => (
          <span key={s} className="rounded bg-[#6ee7b733] px-2 py-0.5 text-[#d1fae5]">{s}</span>
        ))}
        <span className="rounded bg-[#fda4af33] px-2 py-0.5 text-[#ffe4e6]">Missing: Looker</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded bg-[#ffffff1a]">
        <div className="h-full w-[84%] rounded bg-[#6ee7b7]" />
      </div>
    </div>
  );
}

export function AuthShell({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  const copy = COPY[mode];
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel: a full column on large screens, a short banner on phones. */}
      <aside className="relative overflow-hidden bg-gradient-to-br from-[#134e4a] via-[#115e59] to-[#047857] px-6 py-8 text-[#fff] lg:px-12 lg:py-12">
        <div
          aria-hidden
          className="absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.15)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.15)_1px,transparent_1px)] [background-size:32px_32px]"
        />
        <div aria-hidden className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#34d3994d] blur-3xl" />
        <div className="relative flex h-full flex-col gap-8">
          <Link href={mode === "login" ? "/login" : "/signup"} className="text-xl [&_span.grid]:bg-[#fff] [&_span.grid]:text-[#134e4a]">
            <Logo />
          </Link>
          <div className="max-w-md">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl lg:text-4xl">{copy.headline}</h1>
            <p className="mt-3 hidden text-[#f0fdfad9] sm:block">{copy.sub}</p>
          </div>
          <ul className="hidden space-y-3 lg:block">
            {copy.points.map((p, i) => (
              <li key={p} className="flex items-center gap-3 text-[#f0fdfa]">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#ffffff26] text-xs font-semibold">
                  {mode === "signup" ? i + 1 : <CheckIcon className="h-4 w-4" />}
                </span>
                {p}
              </li>
            ))}
          </ul>
          <div className="mt-auto hidden lg:block">
            <SampleCard />
          </div>
        </div>
      </aside>

      <section className="relative flex items-start justify-center bg-stone-50 px-5 py-10 sm:items-center lg:px-12">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-sm">
          {/* Two separate pages, joined by a switch so moving between them is one tap. */}
          <div className="mb-8 grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-100 p-1 text-sm font-medium">
            <Link
              href="/login"
              aria-current={mode === "login" ? "page" : undefined}
              className={`rounded-md py-2 text-center transition ${mode === "login" ? "bg-white shadow-sm" : "text-stone-500 hover:text-stone-900"}`}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              aria-current={mode === "signup" ? "page" : undefined}
              className={`rounded-md py-2 text-center transition ${mode === "signup" ? "bg-white shadow-sm" : "text-stone-500 hover:text-stone-900"}`}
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
