import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { themeScript } from "@/components/ThemeToggle";
import { createClient } from "@/lib/supabase/server";

// Hanken Grotesk: close to IBM Plex Sans in feel, with rounder letter shapes.
const body = Hanken_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-body", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Jobber", template: "%s · Jobber" },
  description: "Find remote jobs you can apply to from anywhere, track your applications and tailor your resume to each one.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0e0e0d" },
    { media: "(prefers-color-scheme: light)", color: "#f6f6f4" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    // The theme script adds the "dark" class before React loads, so the class can differ from the server render.
    <html lang="en" suppressHydrationWarning className={`${body.variable} ${plexMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen">
        {user ? (
          <>
            <Nav email={user.email ?? ""} />
            <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:pb-12 md:pt-8">{children}</main>
          </>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
