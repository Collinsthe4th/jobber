import { NextResponse } from "next/server";
import { verifySvixSignature } from "@/lib/email/webhook";
import { createAdminClient } from "@/lib/supabase/admin";
import { processInbound, type InboundEvent } from "@/lib/services/inbox";

export const runtime = "nodejs";

/**
 * Resend calls this for every email that reaches a Jobber forwarding address.
 * The signature check proves the request came from Resend, so nobody can fake status changes.
 */
export async function POST(request: Request) {
  const body = await request.text();
  const ok = verifySvixSignature(
    body,
    {
      id: request.headers.get("svix-id") ?? request.headers.get("webhook-id"),
      timestamp: request.headers.get("svix-timestamp") ?? request.headers.get("webhook-timestamp"),
      signature: request.headers.get("svix-signature") ?? request.headers.get("webhook-signature"),
    },
    process.env.RESEND_WEBHOOK_SECRET ?? "",
  );
  if (!ok) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });

  const event = JSON.parse(body) as { type: string; data: InboundEvent };
  if (event.type !== "email.received") return NextResponse.json({ ok: true, skipped: event.type });

  try {
    const result = await processInbound(createAdminClient(), event.data);
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    // A 500 makes Resend retry later, which helps when Supabase or the AI provider is briefly down.
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
