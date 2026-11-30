import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt } from "@/lib/crypto";

/*
 * Google sign-in for Sheets. drive.file only lets Jobber see files it created itself, which
 * Google treats as a non-sensitive permission, so the app needs no Google security review.
 */
export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];

export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.TOKEN_ENCRYPTION_KEY);
}

export function redirectUri() {
  return `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/api/google/callback`;
}

export function authUrl(state: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!);
  u.searchParams.set("redirect_uri", redirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  // offline + consent makes Google return a refresh token, so syncing works when the user is away.
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  return u.toString();
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json()) as TokenResponse;
  if (!res.ok) throw new GoogleAuthError(data.error_description ?? data.error ?? `Google returned HTTP ${res.status}`, data.error);
  return data;
}

export class GoogleAuthError extends Error {
  readonly code: string | undefined;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "GoogleAuthError";
    this.code = code;
  }
}

export function exchangeCode(code: string) {
  return tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
}

/** Reads the email from Google's ID token. It came straight from Google over TLS, so it is not re-verified. */
export function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"));
    return typeof payload.email === "string" ? payload.email : null;
  } catch {
    return null;
  }
}

export interface Connection {
  user_id: string;
  google_email: string | null;
  refresh_token_enc: string;
  access_token_enc: string | null;
  access_token_expires_at: string | null;
  spreadsheet_id: string | null;
  spreadsheet_url: string | null;
  sheet_id: number | null;
  last_synced_at: string | null;
  last_sync_error: string | null;
}

/** Returns a valid access token, refreshing and saving it when it is about to expire. */
export async function accessToken(admin: SupabaseClient, conn: Connection): Promise<string> {
  const expires = conn.access_token_expires_at ? new Date(conn.access_token_expires_at).getTime() : 0;
  if (conn.access_token_enc && expires - Date.now() > 60_000) return decrypt(conn.access_token_enc);
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(conn.refresh_token_enc) });
  await admin
    .from("google_connections")
    .update({
      access_token_enc: encrypt(t.access_token),
      access_token_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    })
    .eq("user_id", conn.user_id);
  return t.access_token;
}

export async function revoke(refreshTokenEnc: string) {
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(refreshTokenEnc))}`, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Revoking is best effort. The tokens are deleted from Jobber either way.
  }
}
