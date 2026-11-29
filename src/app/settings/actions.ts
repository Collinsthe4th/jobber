"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { settingsSchema } from "@/lib/resume/validate";

export async function saveSettings(id: string | null, name: string, json: string, makeDefault: boolean) {
  const { supabase, user } = await requireUser();
  const s = settingsSchema.parse(JSON.parse(json));
  const row = {
    user_id: user.id,
    name: name.trim() || "Default",
    years_experience: s.yearsExperience,
    skills: s.skills,
    target_role: s.targetRole || null,
    tone: s.tone,
    layout: s.layout,
    include_projects: s.includeProjects,
    extra_instructions: s.extraInstructions || null,
  };
  const { count } = await supabase.from("application_settings").select("id", { count: "exact", head: true });
  const isDefault = makeDefault || !count;
  if (isDefault) await supabase.from("application_settings").update({ is_default: false }).eq("user_id", user.id);

  const result = id
    ? await supabase.from("application_settings").update({ ...row, ...(isDefault ? { is_default: true } : {}) }).eq("id", id).select("id").single()
    : await supabase.from("application_settings").insert({ ...row, is_default: isDefault }).select("id").single();
  if (result.error) throw new Error(result.error.message);
  revalidatePath("/settings");
  return result.data.id as string;
}

export async function deleteSettings(id: string) {
  const { supabase } = await requireUser();
  await supabase.from("application_settings").delete().eq("id", id);
  revalidatePath("/settings");
  redirect("/settings");
}
