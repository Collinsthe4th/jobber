import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { themeScript } from "@/components/ThemeToggle";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: { default: "Jobber", template: "%s · Jobber" },
  description: "Find remote jobs you can apply to from anywhere, track your applications and tailor your resume to each one.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf9" },
    { media: "(prefers-color-scheme: dark)", color: "#0f0d0c" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    // The theme script adds the "dark" class before React loads, so the class can differ from the server render.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        {user ? (
          <>
            <Nav email={user.email ?? ""} />
            <main className="mx-auto max-w-6xl px-4 pb-24 pt-6 md:pb-10 md:pt-8">{children}</main>
          </>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
