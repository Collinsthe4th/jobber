import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Handles Supabase's default confirmation link (a one-time code). Supabase has already
 * confirmed the email before it sends the user here. The code exchange only signs the user
 * in, and it fails when the link is opened in a different browser from the one used to sign
 * up. In that case the account is still confirmed, so we say so instead of showing an error.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const supabaseError = searchParams.get("error_description");

  if (supabaseError) {
    const msg = /expired|invalid/i.test(supabaseError)
      ? "This link has expired or was already used. If you already confirmed your email, sign in below."
      : supabaseError;
    return NextResponse.redirect(`${origin}/login?${new URLSearchParams({ error: msg })}`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/jobs`);
  }
  return NextResponse.redirect(
    `${origin}/login?${new URLSearchParams({ message: "Your email is confirmed. Sign in to continue." })}`,
  );
}
