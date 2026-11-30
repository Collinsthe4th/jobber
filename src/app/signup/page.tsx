import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { MailIcon } from "@/components/icons";
import { signUp, resendConfirmation } from "../login/actions";

export const metadata: Metadata = { title: "Create account" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; email?: string; name?: string; sent?: string; resent?: string }>;
}) {
  const sp = await searchParams;

  if (sp.sent) {
    return (
      <AuthShell mode="signup">
        <div className="text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand">
            <MailIcon className="h-7 w-7" />
          </div>
          <h2 className="text-2xl font-bold">Check your inbox</h2>
          <p className="mt-2 text-sm text-stone-600">
            We sent a confirmation link to <span className="font-medium text-stone-900">{sp.email}</span>. Open it on any device to
            activate your account. It can take a minute to arrive, so check your spam folder too.
          </p>
          {sp.resent && <p className="mt-3 text-sm text-brand" role="status">A new link is on its way.</p>}
          {sp.error && <p className="mt-3 text-sm text-rose-700" role="alert">{sp.error}</p>}
          <form action={resendConfirmation} className="mt-6">
            <input type="hidden" name="email" value={sp.email ?? ""} />
            <input type="hidden" name="from" value="signup" />
            <button className="btn-ghost w-full">Send the link again</button>
          </form>
          <Link href="/login" className="mt-3 inline-block text-sm text-brand underline">Back to sign in</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell mode="signup">
      <h2 className="text-2xl font-bold">Create your account</h2>
      <p className="mb-6 mt-1 text-sm text-stone-600">It is free. You will confirm your email before signing in.</p>

      {sp.error && <p className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{sp.error}</p>}

      <form action={signUp} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">Full name</label>
          <input className="input" id="name" name="name" required autoComplete="name" defaultValue={sp.name} placeholder="Ada Obi" />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} placeholder="you@example.com" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" />
        </div>
        <div>
          <label className="label" htmlFor="confirm">Confirm password</label>
          <PasswordInput id="confirm" name="confirm" autoComplete="new-password" minLength={8} />
        </div>
        <button className="btn w-full py-2.5">Create account</button>
      </form>
    </AuthShell>
  );
}
