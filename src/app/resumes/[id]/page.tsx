import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Flash } from "@/components/Flash";
import { parseResumeData } from "@/lib/resume/validate";
import { emptyResume } from "@/lib/resume/types";
import { ResumeEditor } from "./ResumeEditor";
import { deleteResume, renameResume } from "../actions";

export default async function ResumePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("master_resumes").select("id, name, data, raw_text").eq("id", id).maybeSingle();
  if (!data) notFound();
  let resume;
  try {
    resume = parseResumeData(data.data);
  } catch {
    resume = emptyResume();
  }

  return (
    <div className="space-y-4">
      <Link href="/resumes" className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-stone-500 hover:text-ink"><ArrowLeftIcon className="h-4 w-4" /> All resumes</Link>
      <Flash error={sp.error} message={sp.message} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <form action={renameResume.bind(null, id)} className="flex w-full gap-2 sm:w-auto">
          <input name="name" defaultValue={data.name} className="input text-lg font-semibold" aria-label="Resume name" />
          <button className="btn-ghost">Rename</button>
        </form>
        <details className="text-sm">
          <summary className="cursor-pointer text-rose-700">Delete resume</summary>
          <form action={deleteResume.bind(null, id)} className="mt-2">
            <button className="btn-ghost text-rose-700">Yes, delete it and its file</button>
          </form>
        </details>
      </div>
      <ResumeEditor id={id} initial={resume} />
      {data.raw_text && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-medium">Original text from your file</summary>
          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap text-xs text-stone-600">{data.raw_text}</pre>
        </details>
      )}
    </div>
  );
}
