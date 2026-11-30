import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
import { decrypt, encrypt } from "@/lib/crypto";

/*
 * Sends email applications from the user's own Gmail through Gmail's SMTP server, signed in with
 * a Gmail app password (a 16-letter password Google creates for one app). Replies go straight
 * to the user's inbox. The app password is encrypted before it is stored, and only the server
 * can read the table.
 */

function transport(email: string, appPassword: string) {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: email, pass: appPassword.replace(/\s+/g, "") },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
}

function friendly(err: unknown): string {
  const msg = (err as Error).message ?? String(err);
  if (/535|username and password not accepted|invalid login|badcredentials/i.test(msg)) {
    return "Gmail did not accept that email and app password. Check both, and make sure you used an app password, not your normal password.";
  }
  if (/534|application-specific password required/i.test(msg)) {
    return "Gmail needs an app password. Turn on 2-Step Verification, then create an app password at myaccount.google.com/apppasswords.";
  }
  if (/timeout|ETIMEDOUT|ECONNECTION/i.test(msg)) return "Could not reach Gmail. Try again in a minute.";
  return msg;
}

export async function saveGmailSender(admin: SupabaseClient, userId: string, email: string, appPassword: string, displayName: string | null) {
  const clean = appPassword.replace(/\s+/g, "");
  if (!/^[a-z]{16}$/i.test(clean)) throw new Error("An app password is 16 letters (Google shows it in four groups of four).");
  try {
    await transport(email, clean).verify();
  } catch (err) {
    throw new Error(friendly(err));
  }
  const { error } = await admin.from("gmail_senders").upsert(
    { user_id: userId, email: email.toLowerCase(), display_name: displayName, app_password_enc: encrypt(clean), verified_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
}

export async function gmailSender(admin: SupabaseClient, userId: string) {
  const { data } = await admin.from("gmail_senders").select("email, display_name, verified_at").eq("user_id", userId).maybeSingle();
  return data as { email: string; display_name: string | null; verified_at: string | null } | null;
}

export interface OutgoingApplication {
  to: string;
  subject: string;
  text: string;
  attachments: { filename: string; content: Buffer }[];
}

export async function sendFromGmail(admin: SupabaseClient, userId: string, mail: OutgoingApplication) {
  const { data } = await admin.from("gmail_senders").select("email, display_name, app_password_enc").eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Connect your Gmail on the Connect page first.");
  const from = data.display_name ? `"${data.display_name.replace(/"/g, "")}" <${data.email}>` : data.email;
  try {
    const info = await transport(data.email, decrypt(data.app_password_enc)).sendMail({
      from,
      to: mail.to,
      replyTo: data.email,
      subject: mail.subject,
      text: mail.text,
      attachments: mail.attachments.map((a) => ({ ...a, contentType: "application/pdf" })),
    });
    if (info.rejected.length) throw new Error(`Gmail rejected ${info.rejected.join(", ")}`);
    return info.messageId;
  } catch (err) {
    throw new Error(friendly(err));
  }
}
