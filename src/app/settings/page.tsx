import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { settingsFromRow } from "@/lib/resume/validate";
import { loadResume } from "@/lib/services/context";
import { userSkills, experienceYears } from "@/lib/resume/score";
import { defaultSettings } from "@/lib/resume/types";
import { aiAvailable } from "@/lib/ai/provider";
import { SettingsForm } from "./SettingsForm";
import { deleteSettings } from "./actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: rows } = await supabase.from("application_settings").select("*").order("is_default", { ascending: false }).order("created_at");
  const list = rows ?? [];
  const current = sp.id === "new" ? null : (list.find((r) => r.id === sp.id) ?? list[0] ?? null);

  const resume = await loadResume(supabase);
  const suggestions = resume ? userSkills(resume.data, defaultSettings()).map((s) => s.name) : [];
  const years = resume ? experienceYears(resume.data) : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Application settings</h1>
        <p className="text-sm text-stone-600">
          These control how resumes are tailored. Skill levels decide what gets highlighted: Expert and Proficient skills lead, Familiar
          skills are listed last and never described as strengths.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {list.map((r) => (
          <Link key={r.id} href={`/settings?id=${r.id}`} className={`btn-ghost ${r.id === current?.id ? "bg-hover text-ink" : ""}`}>
            {r.name}
            {r.is_default ? " (default)" : ""}
          </Link>
        ))}
        <Link href="/settings?id=new" className={`btn-ghost ${sp.id === "new" || !list.length ? "bg-hover text-ink" : ""}`}>
          New settings
        </Link>
      </div>

      <SettingsForm
        key={current?.id ?? "new"}
        id={current?.id ?? null}
        name={current?.name ?? (list.length ? "New settings" : "Default")}
        isDefault={current?.is_default ?? !list.length}
        initial={settingsFromRow(current)}
        suggestions={suggestions}
        resumeYears={years}
      />

      {current && (
        <form action={deleteSettings.bind(null, current.id)}>
          <button className="btn-ghost text-rose-700">Delete these settings</button>
        </form>
      )}

      <div className="card text-sm text-stone-600">
        <h2 className="mb-1 font-semibold text-stone-900">AI provider</h2>
        {aiAvailable()
          ? "A free AI provider is set up. Tailored drafts reword your bullets and are checked against your resume."
          : "No AI key is set. The app still selects and orders your own bullets for each job. To turn on rewording, add a free GEMINI_API_KEY, GROQ_API_KEY or OPENROUTER_API_KEY to the environment."}
      </div>
    </div>
  );
}
