import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/**
 * Confirms an email from the link in the Jobber confirmation email.
 * The link carries a one-time token hash, which (unlike the default code link) works in any
 * browser or device, including a phone's mail app opening a different browser.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") ?? "email") as EmailOtpType;
  const next = searchParams.get("next") ?? "/jobs";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/jobs";

  if (tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
    const msg = /expired|invalid/i.test(error.message)
      ? "This link has expired or was already used. If you already confirmed your email, sign in below. Otherwise, sign in to get a new link."
      : error.message;
    return NextResponse.redirect(`${origin}/login?${new URLSearchParams({ error: msg })}`);
  }
  return NextResponse.redirect(`${origin}/login?${new URLSearchParams({ error: "This confirmation link is incomplete. Try the link in your email again." })}`);
}
