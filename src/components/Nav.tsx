import Link from "next/link";

const links = [
  { href: "/jobs", label: "Jobs" },
  { href: "/searches", label: "Searches" },
  { href: "/resumes", label: "Resumes" },
  { href: "/settings", label: "Settings" },
];

export function Nav({ email }: { email: string }) {
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/jobs" className="text-lg font-bold text-brand">
            Jobber
          </Link>
          <nav className="flex gap-4 text-sm">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="text-stone-600 hover:text-stone-900">
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
        <form action="/auth/signout" method="post" className="flex items-center gap-3 text-sm">
          <span className="hidden text-stone-500 sm:inline">{email}</span>
          <button className="btn-ghost">Sign out</button>
        </form>
      </div>
    </header>
  );
}
