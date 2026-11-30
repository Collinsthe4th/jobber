import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailFromIdToken, exchangeCode, GOOGLE_SCOPES } from "@/lib/google/oauth";
import { encrypt } from "@/lib/crypto";
import { syncSheet } from "@/lib/google/sheets";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const back = (q: Record<string, string>) => {
    const res = NextResponse.redirect(`${origin}/connections?${new URLSearchParams(q)}`);
    res.cookies.delete({ name: "google_oauth_state", path: "/api/google" });
    return res;
  };

  if (searchParams.get("error")) return back({ error: "Google sign-in was cancelled." });
  const state = searchParams.get("state");
  if (!state || state !== request.cookies.get("google_oauth_state")?.value) {
    return back({ error: "The Google sign-in expired or came from another browser. Try again." });
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(`${origin}/login`);

  try {
    const tokens = await exchangeCode(searchParams.get("code") ?? "");
    if (!tokens.refresh_token) throw new Error("Google did not return a refresh token. Remove Jobber from your Google account permissions and connect again.");
    const granted = (tokens.scope ?? "").split(" ");
    if (!granted.includes(GOOGLE_SCOPES[2])) throw new Error("Jobber needs permission to create its sheet in your Drive. Tick that box when you connect.");

    const admin = createAdminClient();
    const { error } = await admin.from("google_connections").upsert(
      {
        user_id: data.user.id,
        google_email: emailFromIdToken(tokens.id_token),
        refresh_token_enc: encrypt(tokens.refresh_token),
        access_token_enc: encrypt(tokens.access_token),
        access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
        last_sync_error: null,
      },
      { onConflict: "user_id" },
    );
    if (error) throw new Error(error.message);

    // Create the sheet and fill it straight away, so the user sees it working.
    const result = await syncSheet(admin, data.user.id);
    return back({ message: `Google connected. Your sheet has ${result.rows} job${result.rows === 1 ? "" : "s"}.` });
  } catch (err) {
    return back({ error: (err as Error).message });
  }
}
