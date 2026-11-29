import { signIn, signUp } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
}) {
  const { error, message, next } = await searchParams;
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <h1 className="mb-1 text-2xl font-bold text-brand">Jobber</h1>
      <p className="mb-6 text-sm text-stone-600">
        Find remote jobs open to applicants in your region, track your applications and tailor your resume to each one.
      </p>
      <form className="card space-y-4">
        <input type="hidden" name="next" value={next ?? "/jobs"} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" required minLength={8} autoComplete="current-password" />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {message && <p className="text-sm text-brand">{message}</p>}
        <div className="flex gap-2">
          <button formAction={signIn} className="btn flex-1">Sign in</button>
          <button formAction={signUp} className="btn-ghost flex-1">Create account</button>
        </div>
      </form>
    </div>
  );
}
