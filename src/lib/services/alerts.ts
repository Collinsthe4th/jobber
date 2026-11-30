import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resendConfigured, sendEmail } from "@/lib/email/resend";
import { alertHtml, alertSubject, type AlertJob } from "@/lib/email/alertHtml";
import { ELIGIBILITY_LABELS, type Eligibility } from "@/lib/jobs/types";

interface AlertRow {
  id: string;
  match_score: number;
  job: { title: string; company: string; eligibility: Eligibility; salary_text: string | null };
}

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

async function recipient(admin: SupabaseClient, userId: string, alertEmail: string | null) {
  if (alertEmail) return alertEmail;
  const { data } = await admin.auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}

/**
 * Emails one user a digest of new strong matches they have not been alerted about yet.
 * Only jobs added in the last three days count, so turning alerts on does not send the whole backlog.
 * Returns how many jobs were in the email (0 when nothing was sent).
 */
export async function sendMatchAlert(admin: SupabaseClient, userId: string, opts: { test?: boolean } = {}): Promise<number> {
  if (!resendConfigured()) throw new Error("Email alerts are not set up yet (RESEND_API_KEY is missing).");
  const { data: profile } = await admin
    .from("profiles")
    .select("alerts_enabled, alert_min_score, alert_email")
    .eq("id", userId)
    .maybeSingle();
  if (!profile || (!profile.alerts_enabled && !opts.test)) return 0;

  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  let q = admin
    .from("user_jobs")
    .select("id, match_score, job:jobs!inner(title, company, eligibility, salary_text)")
    .eq("user_id", userId)
    .gte("match_score", profile.alert_min_score)
    .order("match_score", { ascending: false })
    .limit(10);
  // A test alert shows the current best matches even if they were alerted before.
  if (!opts.test) q = q.is("alerted_at", null).eq("status", "new").gte("created_at", since);
  const { data } = await q;
  const rows = (data ?? []) as unknown as AlertRow[];
  if (rows.length === 0) {
    if (opts.test) throw new Error(`You have no jobs with a fit score of ${profile.alert_min_score} or more yet, so there is nothing to send.`);
    return 0;
  }

  const to = await recipient(admin, userId, profile.alert_email);
  if (!to) throw new Error("No email address to send alerts to.");
  const jobs: AlertJob[] = rows.map((r) => ({
    title: r.job.title,
    company: r.job.company,
    score: r.match_score,
    eligibility: ELIGIBILITY_LABELS[r.job.eligibility] ?? r.job.eligibility,
    pay: r.job.salary_text,
    url: `${site()}/jobs/${r.id}`,
  }));

  try {
    await sendEmail(to, (opts.test ? "[Test] " : "") + alertSubject(jobs), alertHtml(jobs, site(), profile.alert_min_score));
  } catch (err) {
    const message = /only send testing emails to your own/i.test((err as Error).message)
      ? `Resend's free sender can only email the address you signed up to Resend with. Set the alert email to that address, or add a domain in Resend. (${(err as Error).message})`
      : (err as Error).message;
    await admin.from("profiles").update({ last_alert_error: message }).eq("id", userId);
    throw new Error(message);
  }

  const now = new Date().toISOString();
  if (!opts.test) await admin.from("user_jobs").update({ alerted_at: now }).in("id", rows.map((r) => r.id));
  await admin.from("profiles").update({ last_alert_at: now, last_alert_error: null }).eq("id", userId);
  return rows.length;
}
