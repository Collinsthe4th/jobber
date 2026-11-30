"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";
import { BriefcaseIcon, FileIcon, LogOutIcon, SearchIcon, SlidersIcon } from "./icons";

const links = [
  { href: "/jobs", label: "Jobs", Icon: BriefcaseIcon },
  { href: "/searches", label: "Searches", Icon: SearchIcon },
  { href: "/resumes", label: "Resumes", Icon: FileIcon },
  { href: "/settings", label: "Settings", Icon: SlidersIcon },
];

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${className}`}>
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-sm text-on-brand">J</span>
      Jobber
    </span>
  );
}

export function Nav({ email }: { email: string }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`) || (href === "/jobs" && path.startsWith("/documents"));

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/jobs" className="text-lg text-brand">
              <Logo />
            </Link>
            <nav className="hidden gap-1 text-sm md:flex">
              {links.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  className={`rounded-md px-3 py-1.5 transition ${active(href) ? "bg-brand-soft font-medium text-brand" : "text-stone-600 hover:text-stone-900"}`}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden max-w-48 truncate text-stone-500 lg:inline">{email}</span>
            <ThemeToggle />
            <form action="/auth/signout" method="post">
              <button className="btn-ghost h-9 px-2 sm:px-3" aria-label="Sign out" title="Sign out">
                <LogOutIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Tab bar for phones, where a row of links would not fit. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-4">
          {links.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(href) ? "font-semibold text-brand" : "text-stone-500"}`}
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
