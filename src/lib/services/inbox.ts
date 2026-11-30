import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getReceivedEmail, tokenFromAddresses } from "@/lib/email/resend";
import { classifyEmail, matchJob, nextStatus, parseGmailVerification, type Category, type CandidateJob } from "@/lib/inbox/classify";
import { htmlToText } from "@/lib/jobs/text";
import { aiAvailable, generateJson } from "@/lib/ai/provider";

export interface InboundEvent {
  email_id: string;
  from: string;
  to: string[];
  subject?: string;
  received_for?: string[];
  created_at?: string;
}

function parseFrom(raw: string): { address: string; name: string } {
  const m = raw.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>/);
  return m ? { name: m[1].trim(), address: m[2].trim().toLowerCase() } : { name: "", address: raw.trim().toLowerCase() };
}

const aiSchema = z.object({
  category: z.enum(["acknowledged", "interview", "rejected", "offer", "other"]),
  confidence: z.number().min(0).max(1),
});

async function classifyWithAi(subject: string, text: string): Promise<{ category: Category; confidence: number } | null> {
  if (!aiAvailable()) return null;
  try {
    const { data } = await generateJson(
      `You sort emails from employers about a job application into one category:
acknowledged (application received), interview (invitation to interview, assessment or next round), rejected (not moving forward),
offer (job offer), other (anything else, including newsletters and job alerts). Return JSON only: {"category":"","confidence":0.0}`,
      `SUBJECT: ${subject}\n\nBODY:\n${text.slice(0, 4000)}`,
      (v) => aiSchema.parse(v),
    );
    return data;
  } catch {
    return null;
  }
}

/**
 * Handles one forwarded email: finds the user from the address, records Gmail's forwarding
 * confirmation if that is what it is, otherwise sorts the email, matches it to a tracked job and
 * moves the job's status forward. Only a 400-character snippet of the email is kept.
 */
export async function processInbound(admin: SupabaseClient, event: InboundEvent): Promise<string> {
  const token = tokenFromAddresses([...(event.received_for ?? []), ...event.to]);
  if (!token) return "ignored: not addressed to a Jobber inbox";
  const { data: profile } = await admin.from("profiles").select("id").eq("inbox_token", token).maybeSingle();
  if (!profile) return "ignored: unknown inbox";
  const userId = profile.id as string;

  // Resend can deliver the same webhook twice. The unique email id stops double processing.
  const { data: seen } = await admin.from("email_events").select("id").eq("provider_email_id", event.email_id).maybeSingle();
  if (seen) return "ignored: already processed";

  const full = await getReceivedEmail(event.email_id);
  const from = parseFrom(full.headers?.from ?? full.from ?? event.from);
  const subject = (full.subject ?? event.subject ?? "").trim();
  const text = (full.text?.trim() || htmlToText(full.html)).trim();
  const snippet = text.replace(/\s+/g, " ").slice(0, 400);
  const base = {
    user_id: userId,
    provider_email_id: event.email_id,
    received_at: full.created_at ?? new Date().toISOString(),
    from_address: from.address,
    from_name: from.name,
    subject: subject.slice(0, 300),
  };

  const verification = parseGmailVerification(from.address, subject, text);
  if (verification) {
    await admin
      .from("profiles")
      .update({ forwarding_confirmation: { ...verification, received_at: base.received_at } })
      .eq("id", userId);
    // The confirmation link is kept on the profile only, not in the event log.
    await admin.from("email_events").insert({ ...base, snippet: "Gmail forwarding confirmation", category: "gmail_verification", classifier: "rules" });
    return "gmail verification stored";
  }

  const { data: tracked } = await admin
    .from("user_jobs")
    .select("id, status, updated_at, job:jobs(title, company)")
    .eq("user_id", userId)
    .neq("status", "archived")
    .limit(1000);
  const candidates: CandidateJob[] = ((tracked ?? []) as unknown as { id: string; status: string; updated_at: string; job: { title: string; company: string } }[]).map(
    (r) => ({ userJobId: r.id, company: r.job.company, title: r.job.title, status: r.status, updatedAt: r.updated_at }),
  );
  const match = matchJob({ fromAddress: from.address, fromName: from.name, subject, text }, candidates);

  const rules = classifyEmail(subject, text);
  let category: Category = rules.category;
  let confidence = rules.confidence;
  let classifier = "rules";
  // Ask the AI only when the email is about a tracked job and the rules are unsure, to save free quota.
  if (rules.unsure && match) {
    const ai = await classifyWithAi(subject, text);
    if (ai) {
      category = ai.category;
      confidence = Math.round(ai.confidence * 100) / 100;
      classifier = "ai";
    }
  }

  let previous: string | null = null;
  let next: string | null = null;
  let applied = false;
  if (match && confidence >= 0.5) {
    previous = match.job.status;
    next = nextStatus(previous, category);
    if (next) {
      const patch: Record<string, unknown> = { status: next };
      if (next === "applied") patch.applied_at = base.received_at;
      const { error } = await admin.from("user_jobs").update(patch).eq("id", match.job.userJobId).eq("user_id", userId);
      applied = !error;
    }
  }

  await admin.from("email_events").insert({
    ...base,
    user_job_id: match?.job.userJobId ?? null,
    snippet,
    category,
    confidence,
    classifier,
    previous_status: previous,
    new_status: next,
    applied,
  });
  return applied ? `moved job to ${next}` : match ? "matched, no status change" : "no matching job";
}
