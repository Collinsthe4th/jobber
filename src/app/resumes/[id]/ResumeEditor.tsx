"use client";

import { useState, useTransition } from "react";
import type { ResumeData, ExperienceItem, ProjectItem, EducationItem } from "@/lib/resume/types";
import { saveResume } from "../actions";
import { ListInput } from "@/components/ListInput";

const newId = (p: string) => `${p}${Math.random().toString(36).slice(2, 8)}`;

function Field({ label, value, onChange, placeholder }: { label: string; value?: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input" value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function BulletList({ bullets, onChange }: { bullets: { id: string; text: string }[]; onChange: (b: { id: string; text: string }[]) => void }) {
  return (
    <div className="space-y-2">
      {bullets.map((b, i) => (
        <div key={b.id} className="flex gap-2">
          <textarea
            aria-label="Bullet point"
            className="input"
            rows={2}
            value={b.text}
            onChange={(e) => onChange(bullets.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
          />
          <button type="button" className="btn-ghost self-start" onClick={() => onChange(bullets.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="btn-ghost text-xs" onClick={() => onChange([...bullets, { id: newId("b"), text: "" }])}>
        Add bullet
      </button>
    </div>
  );
}

export function ResumeEditor({ id, initial }: { id: string; initial: ResumeData }) {
  const [r, setR] = useState<ResumeData>(initial);
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<string | null>(null);

  const set = (patch: Partial<ResumeData>) => {
    setR({ ...r, ...patch });
    setDirty(true);
    setStatus(null);
  };
  const setBasics = (patch: Partial<ResumeData["basics"]>) => set({ basics: { ...r.basics, ...patch } });
  const setExp = (i: number, patch: Partial<ExperienceItem>) => set({ experience: r.experience.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const setProj = (i: number, patch: Partial<ProjectItem>) => set({ projects: r.projects.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  const setEdu = (i: number, patch: Partial<EducationItem>) => set({ education: r.education.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const move = <T,>(list: T[], i: number, d: -1 | 1) => {
    const next = [...list];
    const j = i + d;
    if (j < 0 || j >= next.length) return list;
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  };

  const save = () =>
    start(async () => {
      try {
        const clean: ResumeData = {
          ...r,
          experience: r.experience.map((e) => ({ ...e, bullets: e.bullets.filter((b) => b.text.trim()) })),
          projects: r.projects.map((p) => ({ ...p, bullets: p.bullets.filter((b) => b.text.trim()) })),
        };
        const saved = await saveResume(id, JSON.stringify(clean));
        setR(saved);
        setDirty(false);
        setStatus("Saved");
      } catch (e) {
        setStatus(`Could not save: ${(e as Error).message}`);
      }
    });

  return (
    <div className="space-y-4">
      <section className="card grid gap-3 md:grid-cols-2">
        <Field label="Full name" value={r.basics.name} onChange={(v) => setBasics({ name: v })} />
        <Field label="Headline" value={r.basics.headline} onChange={(v) => setBasics({ headline: v })} placeholder="Data Engineer" />
        <Field label="Email" value={r.basics.email} onChange={(v) => setBasics({ email: v })} />
        <Field label="Phone" value={r.basics.phone} onChange={(v) => setBasics({ phone: v })} />
        <Field label="Location" value={r.basics.location} onChange={(v) => setBasics({ location: v })} placeholder="Lagos, Nigeria" />
        <div>
          <label className="label">Links (comma separated)</label>
          <ListInput
            single
            label="Links"
            value={(r.basics.links ?? []).map((l) => l.url)}
            onChange={(urls) =>
              setBasics({ links: urls.map((url) => ({ label: /linkedin/i.test(url) ? "LinkedIn" : /github/i.test(url) ? "GitHub" : "Website", url })) })
            }
          />
        </div>
        <div className="md:col-span-2">
          <label className="label">Summary</label>
          <textarea className="input" rows={3} value={r.basics.summary ?? ""} onChange={(e) => setBasics({ summary: e.target.value })} />
        </div>
        <div className="md:col-span-2">
          <label className="label">Skills (comma separated)</label>
          <ListInput label="Skills" value={r.skills} onChange={(skills) => set({ skills })} />
          <p className="mt-1 text-xs text-stone-500">Set how well you know each skill on the Settings page.</p>
        </div>
      </section>

      <section className="card space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Experience</h2>
          <button
            type="button"
            className="btn-ghost text-xs"
            onClick={() => set({ experience: [...r.experience, { id: newId("e"), title: "", company: "", bullets: [] }] })}
          >
            Add role
          </button>
        </div>
        {r.experience.map((e, i) => (
          <div key={e.id} className="space-y-3 border-t border-stone-100 pt-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Title" value={e.title} onChange={(v) => setExp(i, { title: v })} />
              <Field label="Company" value={e.company} onChange={(v) => setExp(i, { company: v })} />
              <Field label="Start" value={e.start} onChange={(v) => setExp(i, { start: v })} placeholder="Jan 2024" />
              <Field label="End" value={e.end} onChange={(v) => setExp(i, { end: v })} placeholder="Present" />
              <Field label="Location" value={e.location} onChange={(v) => setExp(i, { location: v })} />
            </div>
            <BulletList bullets={e.bullets} onChange={(b) => setExp(i, { bullets: b })} />
            <div className="flex gap-2 text-xs">
              <button type="button" className="btn-ghost" onClick={() => set({ experience: move(r.experience, i, -1) })}>Move up</button>
              <button type="button" className="btn-ghost" onClick={() => set({ experience: move(r.experience, i, 1) })}>Move down</button>
              <button type="button" className="btn-ghost text-rose-700" onClick={() => set({ experience: r.experience.filter((_, j) => j !== i) })}>
                Remove role
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="card space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Projects</h2>
          <button type="button" className="btn-ghost text-xs" onClick={() => set({ projects: [...r.projects, { id: newId("p"), name: "", tech: [], bullets: [] }] })}>
            Add project
          </button>
        </div>
        {r.projects.map((p, i) => (
          <div key={p.id} className="space-y-3 border-t border-stone-100 pt-4">
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Name" value={p.name} onChange={(v) => setProj(i, { name: v })} />
              <Field label="Link" value={p.link} onChange={(v) => setProj(i, { link: v })} />
              <div>
                <label className="label">Tools used (comma separated)</label>
                <ListInput single label="Tools used" value={p.tech ?? []} onChange={(tech) => setProj(i, { tech })} />
              </div>
              <Field label="One line description" value={p.description} onChange={(v) => setProj(i, { description: v })} />
            </div>
            <BulletList bullets={p.bullets} onChange={(b) => setProj(i, { bullets: b })} />
            <button type="button" className="btn-ghost text-xs text-rose-700" onClick={() => set({ projects: r.projects.filter((_, j) => j !== i) })}>
              Remove project
            </button>
          </div>
        ))}
      </section>

      <section className="card space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Education</h2>
          <button type="button" className="btn-ghost text-xs" onClick={() => set({ education: [...r.education, { id: newId("d"), institution: "" }] })}>
            Add education
          </button>
        </div>
        {r.education.map((e, i) => (
          <div key={e.id} className="grid gap-3 border-t border-stone-100 pt-4 md:grid-cols-2">
            <Field label="Institution" value={e.institution} onChange={(v) => setEdu(i, { institution: v })} />
            <Field label="Qualification" value={e.qualification} onChange={(v) => setEdu(i, { qualification: v })} placeholder="BSc" />
            <Field label="Field" value={e.field} onChange={(v) => setEdu(i, { field: v })} placeholder="Computer Science" />
            <Field label="Details" value={e.details} onChange={(v) => setEdu(i, { details: v })} placeholder="Grade, relevant courses" />
            <Field label="Start" value={e.start} onChange={(v) => setEdu(i, { start: v })} />
            <Field label="End" value={e.end} onChange={(v) => setEdu(i, { end: v })} />
            <button type="button" className="btn-ghost justify-self-start text-xs text-rose-700" onClick={() => set({ education: r.education.filter((_, j) => j !== i) })}>
              Remove
            </button>
          </div>
        ))}
      </section>

      <section className="card">
        <label className="label">Certifications (one per line)</label>
        <ListInput
          separator={"\n"}
          rows={3}
          label="Certifications"
          value={r.certifications.map((c) => c.name)}
          onChange={(names) => set({ certifications: names.map((name, i) => ({ id: r.certifications[i]?.id ?? newId("c"), name })) })}
        />
      </section>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-stone-200 bg-stone-50 py-3">
        <button className="btn" onClick={save} disabled={pending || !dirty}>
          {pending ? "Saving..." : "Save resume"}
        </button>
        {status && <span className="text-sm text-stone-600">{status}</span>}
        {dirty && !status && <span className="text-sm text-amber-700">Unsaved changes</span>}
      </div>
    </div>
  );
}
