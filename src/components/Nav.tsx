"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";
import { BriefcaseIcon, FileIcon, LogOutIcon, PlugIcon, SearchIcon, SlidersIcon } from "./icons";

const links = [
  { href: "/jobs", label: "Jobs", Icon: BriefcaseIcon },
  { href: "/searches", label: "Searches", Icon: SearchIcon },
  { href: "/resumes", label: "Resumes", Icon: FileIcon },
  { href: "/settings", label: "Settings", Icon: SlidersIcon },
  { href: "/connections", label: "Connect", Icon: PlugIcon },
];

/** Wordmark: [JOBBER] in mono, always black on a white block, in both themes. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center border border-ink bg-[#ffffff] px-2 py-1 font-mono font-semibold uppercase leading-none tracking-[0.2em] text-[#000000] ${className}`}
    >
      [Jobber]
    </span>
  );
}

export function Nav({ email }: { email: string }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`) || (href === "/jobs" && path.startsWith("/documents"));

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-ink bg-paper">
        <div className="mx-auto flex max-w-6xl items-stretch justify-between gap-3 px-4">
          <div className="flex items-stretch gap-8">
            <Link href="/jobs" className="flex items-center py-3 text-sm">
              <Logo />
            </Link>
            <nav className="hidden items-stretch md:flex">
              {links.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={active(href) ? "page" : undefined}
                  className={`flex items-center border-l border-ink px-4 font-mono text-xs uppercase tracking-wider transition-colors last:border-r ${
                    active(href) ? "bg-ink text-paper" : "hover:bg-stone-100"
                  }`}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2 py-2 text-sm">
            <span className="hidden max-w-56 truncate font-mono text-xs text-stone-500 lg:inline">{email}</span>
            <ThemeToggle />
            <form action="/auth/signout" method="post">
              <button
                className="inline-flex h-9 items-center gap-2 border border-ink px-2 font-mono text-xs uppercase tracking-wider transition-colors hover:bg-ink hover:text-paper focus-visible:bg-ink focus-visible:text-paper sm:px-3"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOutIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Tab bar for phones, where a row of links would not fit. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-ink bg-paper pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid grid-cols-5 divide-x divide-ink">
          {links.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2 font-mono text-[9px] uppercase tracking-wide sm:text-[10px] ${active(href) ? "bg-ink text-paper" : ""}`}
            >
              <Icon className="h-5 w-5" />
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
