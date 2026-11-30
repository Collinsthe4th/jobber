import type { Metadata } from "next";
import { AuthShell } from "@/components/AuthShell";
import { PasswordInput } from "@/components/PasswordInput";
import { signIn, resendConfirmation } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string; email?: string; resend?: string }>;
}) {
  const sp = await searchParams;
  return (
    <AuthShell mode="login">
      <h2 className="text-2xl font-bold">Sign in</h2>
      <p className="mb-6 mt-1 text-sm text-stone-600">Use the email and password you signed up with.</p>

      {sp.message && <p className="mb-4 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900" role="status">{sp.message}</p>}
      {sp.error && (
        <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          {sp.error}
          {sp.resend && sp.email && (
            <form action={resendConfirmation} className="mt-2">
              <input type="hidden" name="email" value={sp.email} />
              <button className="font-semibold underline">Send me a new confirmation link</button>
            </form>
          )}
        </div>
      )}

      <form action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={sp.next ?? "/jobs"} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" defaultValue={sp.email} placeholder="you@example.com" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" />
        </div>
        <button className="btn w-full py-2.5">Sign in</button>
      </form>
    </AuthShell>
  );
}
