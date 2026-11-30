import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Flash } from "@/components/Flash";
import { CopyField } from "@/components/CopyField";
import { EligibilityBadge } from "@/components/Badges";
import { ArrowLeftIcon, ExternalIcon, SendIcon } from "@/components/icons";
import { gmailSender } from "@/lib/email/gmail";
import { loadResume, loadSettings, type UserJobRow } from "@/lib/services/context";
import { experienceYears } from "@/lib/resume/score";
import { parseCoverLetter } from "@/lib/resume/validate";
import { generateDocument } from "../../actions";
import { confirmExternalApplication, sendEmailApplication } from "./actions";

export const metadata: Metadata = { title: "Apply" };

function Step({ n, title, children, done }: { n: number; title: string; children: React.ReactNode; done?: boolean }) {
  return (
    <section className="card space-y-4">
      <h2 className="flex items-center gap-3 font-semibold">
        <span className={`grid size-6 place-items-center rounded-full border text-xs ${done ? "border-line-strong bg-hover" : "border-line text-mute"}`}>{done ? "✓" : n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function ApplyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; done?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("user_jobs").select("*, job:jobs(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const row = data as unknown as UserJobRow & { applied_via: string | null };
  const job = row.job as UserJobRow["job"] & { apply_email: string | null };
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: docs }, resume, { settings }, sender] = await Promise.all([
    supabase.from("documents").select("id, kind, status, version, content").eq("user_job_id", id).order("version", { ascending: false }),
    loadResume(supabase, row.master_resume_id),
    loadSettings(supabase),
    gmailSender(createAdminClient(), user!.id),
  ]);
  const latest = (kind: string) => docs?.find((d) => d.kind === kind) ?? null;
  const approved = (kind: string) => docs?.find((d) => d.kind === kind && d.status === "approved") ?? null;
  const resumeDoc = latest("resume");
  const letterDoc = latest("cover_letter");
  const approvedResume = approved("resume");
  const approvedLetter = approved("cover_letter");

  const b = resume?.data.basics;
  const link = (re: RegExp) => b?.links?.find((l) => re.test(l.url))?.url ?? "";
  const years = settings.yearsExperience ?? (resume ? experienceYears(resume.data) : null);
  const answers: [string, string][] = [
    ["Full name", b?.name ?? ""],
    ["Email", b?.email ?? user?.email ?? ""],
    ["Phone", b?.phone ?? ""],
    ["Location", b?.location ?? "Nigeria"],
    ["LinkedIn", link(/linkedin/i)],
    ["GitHub", link(/github/i)],
    ["Portfolio", b?.links?.find((l) => !/linkedin|github/i.test(l.url))?.url ?? ""],
    ["Current title", resume?.data.experience[0]?.title ?? settings.targetRole ?? ""],
    ["Years of experience", years !== null ? String(years) : ""],
    ["Work location", "I am based in Nigeria (UTC+1) and can work remotely, including as a contractor or through an employer of record."],
  ];
  const letter = approvedLetter ? parseCoverLetter(approvedLetter.content) : letterDoc ? parseCoverLetter(letterDoc.content) : null;
  const letterText = letter ? [letter.greeting, ...letter.paragraphs, `${letter.closing}\n${letter.signature}`].join("\n\n") : "";
  const emailBody =
    letterText ||
    `Dear Hiring Team,\n\nI would like to apply for the ${job.title} role at ${job.company}. My resume is attached.\n\nKind regards,\n${b?.name ?? ""}`;

  const external = job.apply_url ?? (job.url?.startsWith("http") ? job.url : null);
  const byEmail = !!job.apply_email;
  const applied = row.status === "applied" || ["interviewing", "offer", "rejected"].includes(row.status);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/jobs/${id}`} className="inline-flex items-center gap-2 text-sm text-mute hover:text-ink">
        <ArrowLeftIcon className="size-4" /> Back to the job
      </Link>
      <header>
        <p className="text-sm text-mute">Apply to</p>
        <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-soft">
          {job.company}
          <EligibilityBadge value={job.eligibility} note={job.eligibility_note} />
        </div>
      </header>

      {sp.done === "email" && <Flash message={`Application sent from ${sender?.email ?? "your Gmail"} and the job is marked as Applied. Replies will arrive in your Gmail.`} />}
      {sp.done === "external" && <Flash message="Marked as Applied. Good luck." />}
      <Flash error={sp.error} />

      <Step n={1} title="Your documents" done={!!approvedResume}>
        <p className="text-sm text-soft">Review and approve a tailored resume first. Approved documents are what get attached or downloaded.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { kind: "resume", label: "Tailored resume", doc: resumeDoc, ok: approvedResume },
            { kind: "cover_letter", label: "Cover letter", doc: letterDoc, ok: approvedLetter },
          ].map(({ kind, label, doc, ok }) => (
            <div key={kind} className="rounded-[var(--radius-control)] border border-line p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{label}</span>
                <span className={ok ? "tag-solid" : "tag-dashed"}>{ok ? `v${ok.version} approved` : doc ? "Needs review" : "Not made yet"}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {doc ? (
                  <Link href={`/documents/${doc.id}`} className="btn-ghost">{ok ? "Open" : "Review"}</Link>
                ) : (
                  <form action={generateDocument.bind(null, id)}>
                    <input type="hidden" name="kind" value={kind} />
                    <button className="btn-ghost">{kind === "resume" ? "Tailor resume" : "Write letter"}</button>
                  </form>
                )}
                {ok && (
                  <a href={`/api/documents/${ok.id}/pdf`} className="btn-ghost">PDF</a>
                )}
              </div>
            </div>
          ))}
        </div>
      </Step>

      <Step n={2} title="Answers for the form">
        <p className="text-sm text-soft">Copy these into the application form. They come from your master resume, so check them once.</p>
        <dl className="space-y-3">
          {answers
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt className="label">{k}</dt>
                <dd>
                  <CopyField label={k} value={v} multiline={v.length > 90} />
                </dd>
              </div>
            ))}
          {letter && (
            <div>
              <dt className="label">Why you are a good fit (from your cover letter)</dt>
              <dd>
                <CopyField label="Why you are a good fit" value={letter.paragraphs.slice(0, 2).join("\n\n")} multiline />
              </dd>
            </div>
          )}
        </dl>
      </Step>

      <Step n={3} title={byEmail ? "Send your application" : "Submit on the employer's site"} done={applied}>
        {byEmail ? (
          sender ? (
            <form action={sendEmailApplication.bind(null, id)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="to">To</label>
                  <input id="to" name="to" type="email" required defaultValue={job.apply_email ?? ""} className="input" />
                </div>
                <div>
                  <label className="label" htmlFor="from">From</label>
                  <input id="from" disabled value={sender.email} className="input opacity-70" />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="subject">Subject</label>
                <input id="subject" name="subject" required defaultValue={`Application for ${job.title}${b?.name ? ` - ${b.name}` : ""}`} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="body">Message</label>
                <textarea id="body" name="body" required rows={10} defaultValue={emailBody} className="input leading-relaxed" />
              </div>
              <label className="flex items-center gap-2 text-sm text-soft">
                <input type="checkbox" name="attach_letter" defaultChecked={!!approvedLetter} disabled={!approvedLetter} />
                Attach the cover letter as a PDF {approvedLetter ? "" : "(approve one first)"}
              </label>
              <p className="text-xs text-mute">Your approved resume is attached as a PDF. Nothing is sent until you press Send.</p>
              <button className="btn no-arrow" disabled={!approvedResume}>
                <SendIcon className="size-4" /> Send from my Gmail
              </button>
            </form>
          ) : (
            <div className="space-y-3 text-sm text-soft">
              <p>
                This job takes applications by email at <span className="font-medium text-ink">{job.apply_email}</span>. Connect your Gmail once and
                Jobber can send it for you with your resume attached.
              </p>
              <div className="flex flex-wrap gap-2">
                <Link href="/connections#gmail" className="btn">Connect Gmail</Link>
                <a
                  className="btn-ghost"
                  href={`mailto:${job.apply_email}?subject=${encodeURIComponent(`Application for ${job.title}`)}&body=${encodeURIComponent(emailBody)}`}
                >
                  Open in my mail app
                </a>
              </div>
              <p className="text-xs text-mute">The mail app option cannot attach files, so attach your downloaded resume PDF yourself.</p>
            </div>
          )
        ) : external ? (
          <div className="space-y-3 text-sm text-soft">
            <p>
              This employer collects applications on their own site, which only accepts submissions made there. Open the form, use the answers and
              documents above, then come back and mark it as applied.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={external} target="_blank" rel="noopener noreferrer" className="btn no-arrow">
                <ExternalIcon className="size-4" /> Open the application form
              </a>
              <form action={confirmExternalApplication.bind(null, id)}>
                <button className="btn-ghost" disabled={applied}>{applied ? "Marked as applied" : "I have submitted it"}</button>
              </form>
            </div>
          </div>
        ) : (
          <p className="text-sm text-soft">This posting has no application link or email. Check the original post for how to apply.</p>
        )}
      </Step>
    </div>
  );
}
