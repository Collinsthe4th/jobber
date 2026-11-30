"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SkillLevel, TailorSettings } from "@/lib/resume/types";
import { saveSettings } from "./actions";

const LEVELS: { value: SkillLevel; label: string }[] = [
  { value: "expert", label: "Expert" },
  { value: "proficient", label: "Proficient" },
  { value: "familiar", label: "Familiar" },
];

export function SettingsForm({
  id,
  name: initialName,
  isDefault,
  initial,
  suggestions,
  resumeYears,
}: {
  id: string | null;
  name: string;
  isDefault: boolean;
  initial: TailorSettings;
  suggestions: string[];
  resumeYears: number | null;
}) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [name, setName] = useState(initialName);
  const [makeDefault, setMakeDefault] = useState(isDefault);
  const [newSkill, setNewSkill] = useState("");
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<string | null>(null);

  const set = (patch: Partial<TailorSettings>) => {
    setS({ ...s, ...patch });
    setStatus(null);
  };
  const has = (n: string) => s.skills.some((k) => k.name.toLowerCase() === n.toLowerCase());
  const addSkill = (n: string, level: SkillLevel = "proficient") => {
    const v = n.trim();
    if (v && !has(v)) set({ skills: [...s.skills, { name: v, level }] });
  };
  const missing = suggestions.filter((x) => !has(x));

  const save = () =>
    start(async () => {
      try {
        const savedId = await saveSettings(id, name, JSON.stringify(s), makeDefault);
        setStatus("Saved");
        if (!id) router.push(`/settings?id=${savedId}`);
        else router.refresh();
      } catch (e) {
        setStatus(`Could not save: ${(e as Error).message}`);
      }
    });

  return (
    <div className="space-y-4">
      <section className="card grid gap-4 md:grid-cols-2">
        <div>
          <label className="label">Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Data roles" />
        </div>
        <div>
          <label className="label">Target role</label>
          <input className="input" value={s.targetRole ?? ""} onChange={(e) => set({ targetRole: e.target.value || null })} placeholder="Data Engineer" />
        </div>
        <div>
          <label className="label">Years of experience</label>
          <input
            className="input"
            type="number"
            min={0}
            max={60}
            step={0.5}
            value={s.yearsExperience ?? ""}
            onChange={(e) => set({ yearsExperience: e.target.value === "" ? null : Number(e.target.value) })}
            placeholder={resumeYears !== null ? `About ${resumeYears} from your resume dates` : ""}
          />
          <p className="mt-1 text-xs text-stone-500">Tailored resumes never claim more than this.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Detail</label>
            <select className="input" value={s.tone} onChange={(e) => set({ tone: e.target.value as TailorSettings["tone"] })}>
              <option value="concise">Concise</option>
              <option value="detailed">Detailed</option>
            </select>
          </div>
          <div>
            <label className="label">Layout</label>
            <select className="input" value={s.layout} onChange={(e) => set({ layout: e.target.value as TailorSettings["layout"] })}>
              <option value="chronological">Experience first</option>
              <option value="skills_first">Skills first</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.includeProjects} onChange={(e) => set({ includeProjects: e.target.checked })} />
          Include projects
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
          Use as default
        </label>
        <div className="md:col-span-2">
          <label className="label">Extra instructions for the AI (optional)</label>
          <textarea
            className="input"
            rows={2}
            value={s.extraInstructions ?? ""}
            onChange={(e) => set({ extraInstructions: e.target.value || null })}
            placeholder="e.g. Use British spelling. Mention that I work in UTC+1."
          />
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Skill proficiency</h2>
        <div className="space-y-2">
          {s.skills.map((k, i) => (
            <div key={k.name} className="flex flex-wrap items-center gap-2 border-b border-stone-100 pb-2 sm:border-0 sm:pb-0">
              <span className="w-full truncate text-sm font-medium sm:w-48 sm:font-normal">{k.name}</span>
              <div className="flex overflow-hidden rounded-md border border-stone-300">
                {LEVELS.map((l) => (
                  <button
                    key={l.value}
                    type="button"
                    onClick={() => set({ skills: s.skills.map((x, j) => (j === i ? { ...x, level: l.value } : x)) })}
                    className={`px-3 py-1 text-xs ${k.level === l.value ? "bg-brand text-on-brand" : "bg-white hover:bg-stone-100"}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <button type="button" className="text-xs text-stone-500 hover:text-rose-700" onClick={() => set({ skills: s.skills.filter((_, j) => j !== i) })}>
                Remove
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            className="input sm:max-w-xs"
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            placeholder="Add a skill"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addSkill(newSkill);
                setNewSkill("");
              }
            }}
          />
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              addSkill(newSkill);
              setNewSkill("");
            }}
          >
            Add
          </button>
        </div>
        {missing.length > 0 && (
          <div>
            <div className="label">From your resume</div>
            <div className="flex flex-wrap gap-1">
              {missing.map((m) => (
                <button key={m} type="button" className="rounded border border-stone-300 px-2 py-0.5 text-xs hover:bg-stone-100" onClick={() => addSkill(m)}>
                  + {m}
                </button>
              ))}
              <button
                type="button"
                className="rounded px-2 py-0.5 text-xs text-brand underline"
                onClick={() => set({ skills: [...s.skills, ...missing.map((n) => ({ name: n, level: "proficient" as const }))] })}
              >
                Add all as Proficient
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="flex items-center gap-3">
        <button className="btn" onClick={save} disabled={pending}>
          {pending ? "Saving..." : "Save settings"}
        </button>
        {status && <span className="text-sm text-stone-600">{status}</span>}
      </div>
    </div>
  );
}
