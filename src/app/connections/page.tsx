import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash } from "@/components/Flash";
import { CopyField } from "@/components/CopyField";
import { googleConfigured } from "@/lib/google/oauth";
import { inboundConfigured, inboxAddress, resendConfigured } from "@/lib/email/resend";
import { STATUS_LABELS, type Status } from "@/lib/constants";
import { syncNow, disconnectGoogle, saveAlertSettings, sendTestAlert, createInboxAddress, clearForwardingConfirmation, undoEmailChange, connectGmail, disconnectGmail } from "./actions";
import { gmailSender } from "@/lib/email/gmail";

export const metadata: Metadata = { title: "Connections" };

/** Senders used by the applicant tracking systems most companies email from. */
const ATS_DOMAINS = [
  "greenhouse.io",
  "greenhouse-mail.io",
  "lever.co",
  "ashbyhq.com",
  "workablemail.com",
  "smartrecruiters.com",
  "myworkday.com",
  "bamboohr.com",
  "jobvite.com",
  "icims.com",
  "recruitee.com",
  "teamtailor.com",
  "breezy.hr",
  "personio.de",
];

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never");

function Section({ n, title, status, children, id }: { n: string; title: string; status: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="card scroll-mt-20 space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <h2 className="text-lg font-semibold">
          <span className="mr-3 font-mono text-xs text-stone-500">{n}</span>
          {title}
        </h2>
        <span className="text-xs text-mute">{status}</span>
      </header>
      {children}
    </section>
  );
}

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;

  // Token columns are never sent to the browser. Only safe fields are read here.
  const { data: google } = await createAdminClient()
    .from("google_connections")
    .select("google_email, spreadsheet_url, last_synced_at, last_sync_error")
    .eq("user_id", userId)
    .maybeSingle();
  const [{ data: profile }, { data: events }, { data: applied }] = await Promise.all([
    supabase.from("profiles").select("alerts_enabled, alert_min_score, alert_email, last_alert_at, last_alert_error, inbox_token, forwarding_confirmation").eq("id", userId).single(),
    supabase.from("email_events").select("id, received_at, from_name, from_address, subject, category, new_status, previous_status, applied, undone, user_job_id").order("received_at", { ascending: false }).limit(15),
    supabase.from("user_jobs").select("job:jobs(company)").in("status", ["saved", "tailored", "applied", "interviewing"]).limit(40),
  ]);

  const companies = [...new Set(((applied ?? []) as unknown as { job: { company: string } }[]).map((r) => r.job.company))]
    .filter((c) => c.length > 2)
    .slice(0, 15);
  const gmailQuery = `from:(${ATS_DOMAINS.join(" OR ")})${companies.length ? ` OR ${companies.map((c) => `"${c}"`).join(" OR ")}` : ""} OR subject:("your application" OR "thank you for applying" OR interview OR "next steps")`;
  const sender = await gmailSender(createAdminClient(), userId);
  const confirmation = profile?.forwarding_confirmation as { code: string | null; link: string | null; received_at: string } | null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Connections</h1>
        <p className="text-sm text-stone-600">Sync your tracker to Google Sheets, get alerts for strong matches and let replies from companies update your statuses.</p>
      </div>
      <Flash error={sp.error} message={sp.message} />

      <Section n="01" title="Google Sheets" status={google ? `Synced ${when(google.last_synced_at)}` : "Not connected"}>
        <p className="text-sm text-stone-600">
          Jobber keeps a sheet called <span className="font-medium text-ink">Jobber Applications</span> in your Drive. You can change Status,
          Applied on and Notes in the sheet and the changes come back to Jobber. Every other column is rewritten from Jobber. Jobber can only see
          the files it creates, not the rest of your Drive.
        </p>
        {!googleConfigured() ? (
          <p className="tag-dashed">Google is not set up on this server yet</p>
        ) : google ? (
          <div className="space-y-3">
            <dl className="grid gap-1 font-mono text-xs sm:grid-cols-[10rem_1fr]">
              <dt className="text-stone-500">ACCOUNT</dt>
              <dd>{google.google_email ?? "Unknown"}</dd>
              <dt className="text-stone-500">LAST SYNC</dt>
              <dd>{when(google.last_synced_at)}</dd>
            </dl>
            {google.last_sync_error && <Flash error={`Last sync failed: ${google.last_sync_error}`} />}
            <div className="flex flex-wrap gap-2">
              {google.spreadsheet_url && (
                <a href={google.spreadsheet_url} target="_blank" rel="noopener noreferrer" className="btn-ghost">
                  Open sheet
                </a>
              )}
              <form action={syncNow}>
                <button className="btn">Sync now</button>
              </form>
              <form action={disconnectGoogle}>
                <button className="btn-ghost">Disconnect</button>
              </form>
            </div>
            <p className="text-xs text-stone-500">It also syncs when you change a status in Jobber, and once a day.</p>
          </div>
        ) : (
          <a href="/api/google/connect" className="btn">
            Connect Google
          </a>
        )}
      </Section>

      <Section n="02" title="Email alerts" status={resendConfigured() ? (profile?.alerts_enabled ? "On" : "Off") : "Not set up"}>
        <p className="text-sm text-stone-600">
          After your daily searches run, Jobber emails you the new jobs at or above your fit score. Each job is only sent once.
        </p>
        {!resendConfigured() ? (
          <p className="tag-dashed">Resend is not set up on this server yet</p>
        ) : (
          <>
            <form action={saveAlertSettings} className="grid gap-3 sm:grid-cols-[auto_8rem_1fr_auto] sm:items-end">
              <label className="flex items-center gap-2 text-sm sm:pb-2">
                <input type="checkbox" name="alerts_enabled" defaultChecked={profile?.alerts_enabled ?? true} /> Send alerts
              </label>
              <div>
                <label className="label" htmlFor="alert_min_score">Min fit</label>
                <input id="alert_min_score" name="alert_min_score" type="number" min={0} max={100} defaultValue={profile?.alert_min_score ?? 70} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="alert_email">Send to</label>
                <input id="alert_email" name="alert_email" type="email" defaultValue={profile?.alert_email ?? ""} placeholder={user?.email ?? ""} className="input" />
              </div>
              <button className="btn-ghost">Save</button>
            </form>
            {profile?.last_alert_error && <Flash error={`Last alert failed: ${profile.last_alert_error}`} />}
            <div className="flex flex-wrap items-center gap-3">
              <form action={sendTestAlert}>
                <button className="btn-ghost">Send a test alert</button>
              </form>
              <span className="font-mono text-xs text-stone-500">LAST SENT {when(profile?.last_alert_at).toUpperCase()}</span>
            </div>
          </>
        )}
      </Section>

      <Section n="03" title="Email tracking" status={profile?.inbox_token ? "Address ready" : "Not set up"}>
        <p className="text-sm text-stone-600">
          Forward replies from companies to your private Jobber address. Jobber reads each one, finds the job it is about and moves it to
          Applied, Interviewing, Offer or Rejected. Every change is listed below with an Undo button. Jobber keeps only a short snippet of
          each email.
        </p>
        {!inboundConfigured() ? (
          <p className="tag-dashed">Email receiving is not set up on this server yet</p>
        ) : !profile?.inbox_token ? (
          <form action={createInboxAddress}>
            <button className="btn">Create my forwarding address</button>
          </form>
        ) : (
          <ol className="space-y-5 text-sm">
            <li className="space-y-2">
              <div className="label">1. Your private forwarding address</div>
              <CopyField label="Forwarding address" value={inboxAddress(profile.inbox_token)} />
              <p className="text-xs text-stone-500">Keep it private. Anyone with it could send emails into your tracker.</p>
            </li>
            <li className="space-y-2">
              <div className="label">2. Add it in Gmail</div>
              <p>
                In Gmail, open Settings, then <span className="font-medium">Forwarding and POP/IMAP</span>, and click{" "}
                <span className="font-medium">Add a forwarding address</span>. Paste the address above. Gmail then sends a confirmation code to
                it, and Jobber shows it here.
              </p>
              {confirmation ? (
                <div className="border border-line p-3">
                  <div className="text-xs text-mute">Gmail confirmation, received {when(confirmation.received_at)}</div>
                  {confirmation.code && <div className="mt-1 font-mono text-2xl font-semibold tracking-widest">{confirmation.code}</div>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {confirmation.link && (
                      <a href={confirmation.link} target="_blank" rel="noopener noreferrer" className="btn">
                        Confirm in Gmail
                      </a>
                    )}
                    <form action={clearForwardingConfirmation}>
                      <button className="btn-ghost">Done, hide this</button>
                    </form>
                  </div>
                </div>
              ) : (
                <p className="tag-dashed">Waiting for Gmail&apos;s confirmation email. Refresh this page after you add the address.</p>
              )}
            </li>
            <li className="space-y-2">
              <div className="label">3. Forward only job emails</div>
              <p>
                Do not forward everything. In Gmail, paste this into the search bar, open the search options, click{" "}
                <span className="font-medium">Create filter</span>, then tick <span className="font-medium">Forward it to</span> and choose your Jobber
                address. It matches the hiring systems companies send from and the companies you are tracking.
              </p>
              <CopyField label="Gmail filter search" value={gmailQuery} multiline />
            </li>
            <li>
              <form action={createInboxAddress}>
                <button className="btn-ghost">Replace my address</button>
              </form>
              <p className="mt-1 text-xs text-stone-500">The old address stops working, and you will need to update Gmail.</p>
            </li>
          </ol>
        )}

        {events && events.length > 0 && (
          <div className="border-t border-line pt-4">
            <div className="label">Recent emails</div>
            <ul className="divide-y divide-line border-y border-line text-sm">
              {events.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="truncate">{e.subject || "(no subject)"}</div>
                    <div className="truncate font-mono text-[11px] text-stone-500">
                      {when(e.received_at)} · {e.from_name || e.from_address} · {e.category.replace("_", " ").toUpperCase()}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[11px]">
                    {e.applied && !e.undone && e.new_status ? (
                      <>
                        {e.user_job_id && (
                          <Link href={`/jobs/${e.user_job_id}`} className="underline">
                            → {STATUS_LABELS[e.new_status as Status]}
                          </Link>
                        )}
                        <form action={undoEmailChange.bind(null, e.id)}>
                          <button className="border border-line px-2 py-1 hover:bg-hover">Undo</button>
                        </form>
                      </>
                    ) : e.undone ? (
                      <span className="text-stone-500">Undone</span>
                    ) : e.category === "gmail_verification" ? null : (
                      <span className="text-stone-500">{e.user_job_id ? "No change" : "No matching job"}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
      <Section id="gmail" n="04" title="Send applications from Gmail" status={sender ? `Sending as ${sender.email}` : "Not connected"}>
        <p className="text-sm text-soft">
          Some jobs take applications by email. Jobber can send those from your own Gmail with your approved resume attached, so replies come
          straight to your inbox. Nothing is ever sent until you press Send on the apply page.
        </p>
        {sender ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="tag-solid">{sender.email}</span>
            <form action={disconnectGmail}>
              <button className="btn-ghost">Disconnect</button>
            </form>
          </div>
        ) : (
          <>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-soft">
              <li>
                Turn on 2-Step Verification in your Google account, if it is not on already.
              </li>
              <li>
                Open{" "}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="text-ink underline">
                  myaccount.google.com/apppasswords
                </a>
                , create an app password called Jobber, and copy the 16 letters.
              </li>
              <li>Paste it below. Jobber checks it with Gmail before saving it, and stores it encrypted.</li>
            </ol>
            <form action={connectGmail} className="grid gap-3 sm:grid-cols-3 sm:items-end">
              <div>
                <label className="label" htmlFor="gmail">Gmail address</label>
                <input id="gmail" name="gmail" type="email" required placeholder="you@gmail.com" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="app_password">App password</label>
                <input id="app_password" name="app_password" type="password" required autoComplete="off" placeholder="abcd efgh ijkl mnop" className="input font-mono" />
              </div>
              <div>
                <label className="label" htmlFor="display_name">Name on emails</label>
                <input id="display_name" name="display_name" placeholder={user?.user_metadata?.full_name ?? "Your name"} defaultValue={user?.user_metadata?.full_name ?? ""} className="input" />
              </div>
              <label className="flex items-center gap-2 text-xs text-mute sm:col-span-2">
                <input type="checkbox" name="workspace" /> My address is a Google Workspace (company) address
              </label>
              <button className="btn">Connect Gmail</button>
            </form>
          </>
        )}
      </Section>
    </div>
  );
}
