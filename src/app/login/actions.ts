"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

function safeNext(value: FormDataEntryValue | null) {
  const next = typeof value === "string" ? value : "/jobs";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/jobs";
}

const q = (params: Record<string, string>) => new URLSearchParams(params).toString();

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

/** Turns Supabase's error messages into plain advice. */
function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return "That email and password do not match an account.";
  if (/email not confirmed/i.test(message)) return "Confirm your email first. Check your inbox (and spam folder) for the link.";
  if (/rate limit|too many/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  if (/password should be at least/i.test(message)) return "Use a password with at least 8 characters.";
  if (/already registered/i.test(message)) return "An account with this email already exists. Sign in instead.";
  return message;
}

export async function signIn(formData: FormData) {
  const supabase = await createClient();
  const email = String(formData.get("email") ?? "").trim();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(formData.get("password") ?? "") });
  if (error) {
    const unconfirmed = /email not confirmed/i.test(error.message);
    redirect(`/login?${q({ error: friendly(error.message), email, ...(unconfirmed ? { resend: "1" } : {}) })}`);
  }
  redirect(safeNext(formData.get("next")));
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password !== confirm) redirect(`/signup?${q({ error: "The two passwords do not match.", email, name })}`);
  if (password.length < 8) redirect(`/signup?${q({ error: "Use a password with at least 8 characters.", email, name })}`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await siteUrl()}/auth/callback`, data: { full_name: name } },
  });
  if (error) redirect(`/signup?${q({ error: friendly(error.message), email, name })}`);
  // Supabase hides whether an email is taken by returning a user with no identities.
  if (data.user && data.user.identities?.length === 0) {
    redirect(`/login?${q({ message: "An account with this email already exists. Sign in below.", email })}`);
  }
  // With email confirmation turned off, the user is signed in straight away.
  if (data.session) redirect("/jobs");
  redirect(`/signup?${q({ sent: "1", email })}`);
}

export async function resendConfirmation(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const from = formData.get("from") === "signup" ? "/signup" : "/login";
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${await siteUrl()}/auth/callback` },
  });
  if (error) redirect(`${from}?${q({ error: friendly(error.message), email, ...(from === "/signup" ? { sent: "1" } : { resend: "1" }) })}`);
  redirect(`${from}?${q(from === "/signup" ? { sent: "1", email, resent: "1" } : { message: "We sent a new confirmation link. Check your inbox.", email })}`);
}
