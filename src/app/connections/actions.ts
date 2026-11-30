"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncSheet } from "@/lib/google/sheets";
import { revoke } from "@/lib/google/oauth";
import { sendMatchAlert } from "@/lib/services/alerts";
import { saveGmailSender } from "@/lib/email/gmail";

const back = (q: Record<string, string>) => redirect(`/connections?${new URLSearchParams(q)}`);

export async function syncNow() {
  const { user } = await requireUser();
  let q: Record<string, string>;
  try {
    const r = await syncSheet(createAdminClient(), user.id);
    q = {
      message: `Synced ${r.rows} job${r.rows === 1 ? "" : "s"}. ${r.fromSheet} change${r.fromSheet === 1 ? "" : "s"} came from the sheet.${
        r.ignored.length ? ` Skipped: ${r.ignored.map((i) => `row ${i.row} (${i.reason})`).join(", ")}.` : ""
      }`,
    };
  } catch (err) {
    q = { error: (err as Error).message };
  }
  revalidatePath("/jobs");
  back(q);
}

export async function disconnectGoogle() {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const { data } = await admin.from("google_connections").select("refresh_token_enc").eq("user_id", user.id).maybeSingle();
  if (data) await revoke(data.refresh_token_enc);
  await admin.from("google_connections").delete().eq("user_id", user.id);
  await admin.from("user_jobs").update({ sheet_snapshot: null }).eq("user_id", user.id);
  back({ message: "Google disconnected. The sheet stays in your Drive, but Jobber no longer updates it." });
}

export async function saveAlertSettings(formData: FormData) {
  const { supabase, user } = await requireUser();
  const min = Math.min(100, Math.max(0, Number(formData.get("alert_min_score") ?? 70) || 70));
  const email = String(formData.get("alert_email") ?? "").trim();
  const { error } = await supabase
    .from("profiles")
    .update({ alerts_enabled: formData.get("alerts_enabled") === "on", alert_min_score: min, alert_email: email || null })
    .eq("id", user.id);
  if (error) back({ error: error.message });
  back({ message: "Alert settings saved." });
}

export async function sendTestAlert() {
  const { user } = await requireUser();
  let q: Record<string, string>;
  try {
    const n = await sendMatchAlert(createAdminClient(), user.id, { test: true });
    q = { message: `Test alert sent with ${n} job${n === 1 ? "" : "s"}. Check your inbox.` };
  } catch (err) {
    q = { error: (err as Error).message };
  }
  back(q);
}

/** Creates the private forwarding address, or replaces it (the old address then stops working). */
export async function createInboxAddress() {
  const { supabase, user } = await requireUser();
  // 96 random bits, so the address cannot be guessed.
  const token = randomBytes(12).toString("hex");
  const { error } = await supabase.from("profiles").update({ inbox_token: token, forwarding_confirmation: null }).eq("id", user.id);
  if (error) back({ error: error.message });
  back({ message: "Your forwarding address is ready. Add it in Gmail next." });
}

export async function clearForwardingConfirmation() {
  const { supabase, user } = await requireUser();
  await supabase.from("profiles").update({ forwarding_confirmation: null }).eq("id", user.id);
  revalidatePath("/connections");
}

/** Puts a job back to its status before an email changed it. */
export async function undoEmailChange(eventId: string) {
  const { supabase } = await requireUser();
  const { data: ev } = await supabase.from("email_events").select("id, user_job_id, previous_status, new_status, applied, undone").eq("id", eventId).single();
  if (!ev || !ev.applied || ev.undone || !ev.user_job_id || !ev.previous_status) return;
  // Only undo when the job still has the status the email set, so a later manual change is not lost.
  const { data: job } = await supabase.from("user_jobs").select("status").eq("id", ev.user_job_id).single();
  if (job?.status === ev.new_status) {
    await supabase.from("user_jobs").update({ status: ev.previous_status }).eq("id", ev.user_job_id);
  }
  await supabase.from("email_events").update({ undone: true }).eq("id", eventId);
  revalidatePath(`/jobs/${ev.user_job_id}`);
  revalidatePath("/connections");
}

export async function connectGmail(formData: FormData) {
  const { user } = await requireUser();
  const email = String(formData.get("gmail") ?? "").trim();
  const password = String(formData.get("app_password") ?? "");
  const name = String(formData.get("display_name") ?? "").trim() || null;
  let q: Record<string, string>;
  try {
    if (!/@(gmail|googlemail)\.com$/i.test(email) && !formData.get("workspace")) {
      throw new Error("Use a Gmail address, or tick the Google Workspace box for a company address hosted by Google.");
    }
    await saveGmailSender(createAdminClient(), user.id, email, password, name);
    q = { message: `Gmail connected. Email applications will be sent from ${email}.` };
  } catch (err) {
    q = { error: (err as Error).message };
  }
  back(q);
}

export async function disconnectGmail() {
  const { user } = await requireUser();
  await createAdminClient().from("gmail_senders").delete().eq("user_id", user.id);
  back({ message: "Gmail disconnected. You can also delete the app password in your Google account." });
}
