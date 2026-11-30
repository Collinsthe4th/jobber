"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runSavedSearch, type SavedSearchRow } from "@/lib/services/ingest";
import { SOURCE_OPTIONS, ELIGIBILITY_OPTIONS } from "@/lib/constants";
import { syncSheetSoon } from "@/lib/services/sheetTrigger";
import { sendMatchAlert } from "@/lib/services/alerts";
import { resendConfigured } from "@/lib/email/resend";

const SOURCE_IDS = new Set<string>(SOURCE_OPTIONS.map((s) => s.value));
const ELIGIBILITY_IDS = new Set<string>(ELIGIBILITY_OPTIONS.map((s) => s.value));

/** Reads lines like "greenhouse: stripe" or a full board URL into { ats, slug }. */
function parseBoards(text: string) {
  const boards: { ats: "greenhouse" | "lever" | "ashby"; slug: string }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const patterns = [
      ["greenhouse", /greenhouse\.io\/(?:embed\/job_board\?for=)?([\w-]+)/i],
      ["lever", /jobs\.lever\.co\/([\w-]+)/i],
      ["ashby", /jobs\.ashbyhq\.com\/([\w.-]+)/i],
    ] as const;
    const fromUrl = patterns.map(([ats, re]) => ({ ats, slug: line.match(re)?.[1] })).find((p) => p.slug);
    if (fromUrl?.slug) {
      boards.push({ ats: fromUrl.ats, slug: fromUrl.slug });
      continue;
    }
    const m = line.match(/^(greenhouse|lever|ashby)\s*[:/ ]\s*([\w.-]+)$/i);
    if (m) boards.push({ ats: m[1].toLowerCase() as "greenhouse" | "lever" | "ashby", slug: m[2] });
  }
  return boards;
}

export async function saveSearch(id: string | null, formData: FormData) {
  const { supabase, user } = await requireUser();
  const days = Math.min(90, Math.max(1, Number(formData.get("posted_within_days") ?? 14) || 14));
  const row = {
    user_id: user.id,
    name: String(formData.get("name") ?? "").trim() || "My search",
    keywords: String(formData.get("keywords") ?? "").trim(),
    exclude_keywords: String(formData.get("exclude_keywords") ?? "").trim(),
    sources: formData.getAll("sources").map(String).filter((s) => SOURCE_IDS.has(s)),
    eligibility: formData.getAll("eligibility").map(String).filter((s) => ELIGIBILITY_IDS.has(s)),
    posted_within_days: days,
    seniority: String(formData.get("seniority") ?? "") || null,
    company_boards: parseBoards(String(formData.get("company_boards") ?? "")),
    active: formData.get("active") === "on",
  };
  if (row.eligibility.length === 0) row.eligibility = ["nigeria", "global", "africa", "emea"];
  const res = id
    ? await supabase.from("saved_searches").update(row).eq("id", id)
    : await supabase.from("saved_searches").insert(row);
  if (res.error) redirect(`/searches?error=${encodeURIComponent(res.error.message)}`);
  revalidatePath("/searches");
  redirect("/searches?message=Search saved");
}

export async function runSearchNow(id: string) {
  const { supabase, user } = await requireUser();
  // Reading through the user's client confirms the search belongs to them before the service role runs it.
  const { data: search } = await supabase.from("saved_searches").select("*").eq("id", id).single();
  if (!search) redirect("/searches?error=Search not found");
  let target: string;
  try {
    const admin = createAdminClient();
    const r = await runSavedSearch(admin, search as SavedSearchRow);
    const problems = Object.entries(r.sources).filter(([, s]) => s.error).map(([k, s]) => `${k}: ${s.error}`);
    if (r.added > 0 && resendConfigured()) {
      await sendMatchAlert(admin, user.id).catch((err: Error) => problems.push(`alert: ${err.message}`));
    }
    if (r.added > 0) syncSheetSoon(user.id);
    target = `/searches?message=${encodeURIComponent(
      `Checked ${r.fetched} listings, ${r.matched} matched your filters, ${r.added} new added to your tracker.${problems.length ? ` Problems: ${problems.join("; ")}` : ""}`,
    )}`;
  } catch (err) {
    target = `/searches?error=${encodeURIComponent((err as Error).message)}`;
  }
  revalidatePath("/jobs");
  redirect(target);
}

export async function deleteSearch(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("saved_searches").delete().eq("id", id);
  revalidatePath("/searches");
  redirect("/searches");
}
