"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { extractResumeText, fileKind } from "@/lib/resume/extract";
import { parseResume } from "@/lib/resume/engine";
import { ensureIds } from "@/lib/resume/heuristicParse";
import { parseResumeData } from "@/lib/resume/validate";

const MAX_BYTES = 5 * 1024 * 1024;

export async function uploadResume(formData: FormData) {
  const { supabase, user } = await requireUser();
  const name = String(formData.get("name") ?? "").trim() || "My resume";
  const file = formData.get("file");
  const pasted = String(formData.get("text") ?? "").trim();

  let text = pasted;
  let filePath: string | null = null;
  let target: string;
  try {
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) throw new Error("The file is larger than 5 MB.");
      const kind = fileKind(file);
      if (!kind) throw new Error("Upload a PDF, DOCX, Markdown or text file.");
      const buffer = await file.arrayBuffer();
      text = await extractResumeText(buffer, kind);
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
      filePath = `${user.id}/${randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("resumes").upload(filePath, buffer, { contentType: file.type || undefined });
      if (error) filePath = null; // Keeping the original file is a nice extra, not a requirement.
    }
    if (!text) throw new Error("Choose a file or paste your resume text.");

    const parsed = await parseResume(text);
    const { count } = await supabase.from("master_resumes").select("id", { count: "exact", head: true });
    const { data, error } = await supabase
      .from("master_resumes")
      .insert({ user_id: user.id, name, raw_text: text, data: parsed.data, file_path: filePath, is_default: !count })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const note = parsed.warnings.length ? parsed.warnings.join(" ") : "Check each section below and fix anything the parser got wrong.";
    target = `/resumes/${data.id}?message=${encodeURIComponent(note)}`;
  } catch (err) {
    target = `/resumes?error=${encodeURIComponent((err as Error).message)}`;
  }
  redirect(target);
}

export async function saveResume(id: string, json: string) {
  const { supabase } = await requireUser();
  const data = ensureIds(parseResumeData(JSON.parse(json)));
  const { error } = await supabase.from("master_resumes").update({ data }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/resumes/${id}`);
  return data;
}

export async function renameResume(id: string, formData: FormData) {
  const { supabase } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  if (name) await supabase.from("master_resumes").update({ name }).eq("id", id);
  revalidatePath(`/resumes/${id}`);
  revalidatePath("/resumes");
}

export async function makeDefaultResume(id: string) {
  const { supabase, user } = await requireUser();
  await supabase.from("master_resumes").update({ is_default: false }).eq("user_id", user.id);
  await supabase.from("master_resumes").update({ is_default: true }).eq("id", id);
  revalidatePath("/resumes");
}

export async function deleteResume(id: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase.from("master_resumes").select("file_path").eq("id", id).single();
  if (data?.file_path) await supabase.storage.from("resumes").remove([data.file_path]);
  await supabase.from("master_resumes").delete().eq("id", id);
  revalidatePath("/resumes");
  redirect("/resumes");
}
