"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";
import { BriefcaseIcon, FileIcon, HomeIcon, LogOutIcon, PlugIcon, SearchIcon, SlidersIcon } from "./icons";

const links = [
  { href: "/", label: "Feed", Icon: HomeIcon },
  { href: "/jobs", label: "Tracker", Icon: BriefcaseIcon },
  { href: "/searches", label: "Searches", Icon: SearchIcon },
  { href: "/resumes", label: "Resumes", Icon: FileIcon },
  { href: "/settings", label: "Settings", Icon: SlidersIcon },
  { href: "/connections", label: "Connect", Icon: PlugIcon },
];

/** Wordmark: [JOBBER] in black on a white block, in both themes. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-[5px] border border-line bg-[#ffffff] px-2 py-1 font-mono text-[13px] font-semibold uppercase leading-none tracking-[0.18em] text-[#000000] ${className}`}
    >
      [Jobber]
    </span>
  );
}

export function Nav({ email }: { email: string }) {
  const path = usePathname();
  const active = (href: string) =>
    href === "/"
      ? path === "/" || path.startsWith("/feed")
      : path === href || path.startsWith(`${href}/`) || (href === "/jobs" && path.startsWith("/documents"));

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-8">
            <Link href="/" aria-label="Jobber home">
              <Logo />
            </Link>
            <nav aria-label="Main" className="hidden items-center gap-1 text-sm md:flex">
              {links.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={active(href) ? "page" : undefined}
                  className={`relative rounded-[var(--radius-control)] px-3 py-1.5 transition-colors ${
                    active(href) ? "text-ink after:absolute after:inset-x-3 after:-bottom-[13px] after:h-px after:bg-ink" : "text-mute hover:text-ink"
                  }`}
                >
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden max-w-56 truncate text-xs text-mute lg:inline">{email}</span>
            <ThemeToggle />
            <form action="/auth/signout" method="post">
              <button
                className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-control)] border border-line px-2.5 text-sm text-soft transition-colors hover:bg-hover hover:text-ink focus-visible:bg-hover"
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

      {/*
        Phones: a floating dock, as on collins-akagha.vercel.app. A rounded panel with a thin
        border holds icon-only buttons. Inactive icons recede, the active one grows to full strength.
      */}
      <nav aria-label="Main" className="fixed bottom-3 left-1/2 z-30 -translate-x-1/2 pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="flex items-center gap-1 rounded-xl border border-line bg-raised/80 p-1.5 backdrop-blur-md">
          {links.map(({ href, label, Icon }) => {
            const current = active(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-label={label}
                  title={label}
                  aria-current={current ? "page" : undefined}
                  className={`grid size-11 place-items-center rounded-lg border transition-[opacity,scale,background-color,border-color] duration-500 ease-in-out ${
                    current ? "scale-110 border-line-strong bg-hover text-ink opacity-100" : "scale-90 border-transparent text-ink opacity-40 hover:opacity-70"
                  }`}
                >
                  <Icon className="size-[22px]" />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
