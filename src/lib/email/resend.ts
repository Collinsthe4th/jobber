import "server-only";

const API = "https://api.resend.com";

export function resendConfigured() {
  return !!process.env.RESEND_API_KEY;
}

export function inboundConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.RESEND_WEBHOOK_SECRET && process.env.RESEND_INBOUND_DOMAIN);
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  if (!res.ok) {
    const msg = text.match(/"message":\s*"([^"]+)"/)?.[1] ?? `HTTP ${res.status}`;
    throw new Error(`Resend: ${msg}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

export function sendEmail(to: string, subject: string, html: string) {
  // Without a verified domain, Resend's shared sender only delivers to the Resend account's own email.
  const from = process.env.ALERT_FROM || "Jobber <onboarding@resend.dev>";
  return call<{ id: string }>("/emails", { method: "POST", body: JSON.stringify({ from, to: [to], subject, html }) });
}

export interface ReceivedEmail {
  id: string;
  from: string;
  to: string[];
  subject: string | null;
  html: string | null;
  text: string | null;
  headers?: Record<string, string>;
  received_for?: string[];
  created_at: string;
}

/** The webhook only carries metadata, so the body is fetched separately. */
export function getReceivedEmail(id: string) {
  return call<ReceivedEmail>(`/emails/receiving/${encodeURIComponent(id)}`);
}

/** Each user gets jobs-<token>@<id>.resend.app. Any name at the Resend receiving domain reaches the webhook. */
export function inboxAddress(token: string) {
  return `jobs-${token}@${process.env.RESEND_INBOUND_DOMAIN}`;
}

export function tokenFromAddresses(addresses: string[]): string | null {
  const domain = (process.env.RESEND_INBOUND_DOMAIN ?? "").toLowerCase();
  for (const raw of addresses) {
    const addr = (raw.match(/<([^>]+)>/)?.[1] ?? raw).trim().toLowerCase();
    const [local, host] = addr.split("@");
    if (host === domain && local?.startsWith("jobs-")) return local.slice(5);
  }
  return null;
}
