import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncSheet } from "@/lib/google/sheets";

/**
 * Pushes tracker changes to the user's sheet after the response has been sent, so changing a
 * status in the app never waits on Google. Does nothing when Google is not connected.
 */
export function syncSheetSoon(userId: string) {
  after(async () => {
    try {
      const admin = createAdminClient();
      const { data } = await admin.from("google_connections").select("user_id").eq("user_id", userId).maybeSingle();
      if (data) await syncSheet(admin, userId);
    } catch {
      // The error is saved on the connection and shown on the Connections page.
    }
  });
}
