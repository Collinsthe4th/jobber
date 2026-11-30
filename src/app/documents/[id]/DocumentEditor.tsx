"use client";

import { useState, useTransition } from "react";
import type { CoverLetter, TailoredResume } from "@/lib/resume/types";
import { approveDocument, saveDocument } from "../actions";
import { ListInput } from "@/components/ListInput";

type Warning = { where: string; message: string };

export function DocumentEditor({
  id,
  kind,
  initial,
  initialWarnings,
  status,
}: {
  id: string;
  kind: "resume" | "cover_letter";
  initial: unknown;
  initialWarnings: Warning[];
  status: "draft" | "approved";
}) {
  const [content, setContent] = useState(initial);
  const [warnings, setWarnings] = useState<Warning[]>(initialWarnings);
  const [dirty, setDirty] = useState(false);
  const [approved, setApproved] = useState(status === "approved");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const update = (next: unknown) => {
    setContent(next);
    setDirty(true);
    setApproved(false);
  };

  const save = () =>
    start(async () => {
      try {
        setError(null);
        const r = await saveDocument(id, JSON.stringify(content));
        setWarnings(r.warnings);
        setDirty(false);
      } catch (e) {
        setError((e as Error).message);
      }
    });

  const approve = () =>
    start(async () => {
      try {
        if (dirty) {
          const r = await saveDocument(id, JSON.stringify(content));
          setWarnings(r.warnings);
          setDirty(false);
        }
        await approveDocument(id);
        setApproved(true);
      } catch (e) {
        setError((e as Error).message);
      }
    });

  return (
    <div className="space-y-4">
      {warnings.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="mb-1 font-semibold">Check these before approving</div>
          <ul className="list-disc space-y-1 pl-5">
            {warnings.map((w, i) => (
              <li key={i}>
                <span className="font-medium">{w.where}:</span> {w.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {kind === "resume" ? (
        <ResumeFields value={content as TailoredResume} onChange={update} />
      ) : (
        <LetterFields value={content as CoverLetter} onChange={update} />
      )}

      {error && <p className="text-sm text-rose-700">{error}</p>}
      <div className="action-bar flex flex-wrap items-center gap-2">
        <button className="btn-ghost" onClick={save} disabled={pending || !dirty}>
          {dirty ? "Save changes" : "Saved"}
        </button>
        <button className="btn" onClick={approve} disabled={pending || approved}>
          {approved ? "Approved" : "I have reviewed it, approve"}
        </button>
        {approved ? (
          <a className="btn-ghost" href={`/api/documents/${id}/pdf`}>
            Download PDF
          </a>
        ) : (
          <span className="text-xs text-stone-500">You can download the PDF after you approve it.</span>
        )}
      </div>
    </div>
  );
}

function Area({ value, onChange, rows = 2, label }: { value: string; onChange: (v: string) => void; rows?: number; label?: string }) {
  return <textarea aria-label={label} className="input" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />;
}

function ResumeFields({ value, onChange }: { value: TailoredResume; onChange: (v: TailoredResume) => void }) {
  const set = (patch: Partial<TailoredResume>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-4">
      <section className="card space-y-2">
        <h2 className="font-semibold">{value.basics.name}</h2>
        <label className="label">Summary</label>
        <Area label="Summary" rows={3} value={value.basics.summary ?? ""} onChange={(v) => set({ basics: { ...value.basics, summary: v } })} />
        <label className="label">Skills (comma separated, in order)</label>
        <ListInput label="Skills" value={value.skills} onChange={(skills) => set({ skills })} />
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Experience</h2>
        <p className="text-xs text-stone-500">Titles, companies and dates come from your master resume. Edit those on the Resumes page.</p>
        {value.experience.map((e, ei) => (
          <div key={e.sourceId} className="space-y-2">
            <div className="text-sm font-medium">
              {e.title}, {e.company} <span className="font-normal text-stone-500">{[e.start, e.end].filter(Boolean).join(" - ")}</span>
            </div>
            {e.bullets.map((b, bi) => (
              <div key={b.sourceId} className="flex flex-col gap-2 sm:flex-row">
                <Area
                  label="Bullet"
                  value={b.text}
                  onChange={(v) => {
                    const experience = structuredClone(value.experience);
                    experience[ei].bullets[bi].text = v;
                    set({ experience });
                  }}
                />
                <button
                  className="btn-ghost self-start"
                  title="Remove bullet"
                  onClick={() => {
                    const experience = structuredClone(value.experience);
                    experience[ei].bullets.splice(bi, 1);
                    set({ experience });
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ))}
      </section>

      {value.projects.length > 0 && (
        <section className="card space-y-4">
          <h2 className="font-semibold">Projects</h2>
          {value.projects.map((p, pi) => (
            <div key={p.sourceId} className="space-y-2">
              <div className="flex items-center justify-between text-sm font-medium">
                {p.name}
                <button className="btn-ghost" onClick={() => set({ projects: value.projects.filter((_, i) => i !== pi) })}>
                  Remove project
                </button>
              </div>
              {p.bullets.map((b, bi) => (
                <Area
                  key={b.sourceId}
                  label="Project bullet"
                  value={b.text}
                  onChange={(v) => {
                    const projects = structuredClone(value.projects);
                    projects[pi].bullets[bi].text = v;
                    set({ projects });
                  }}
                />
              ))}
            </div>
          ))}
        </section>
      )}

      <section className="card text-sm">
        <label className="label">Layout</label>
        <select className="input sm:max-w-xs" value={value.layout} onChange={(e) => set({ layout: e.target.value as TailoredResume["layout"] })}>
          <option value="chronological">Experience first</option>
          <option value="skills_first">Skills first</option>
        </select>
      </section>
    </div>
  );
}

function LetterFields({ value, onChange }: { value: CoverLetter; onChange: (v: CoverLetter) => void }) {
  const set = (patch: Partial<CoverLetter>) => onChange({ ...value, ...patch });
  return (
    <section className="card space-y-3">
      <label className="label">To</label>
      <input className="input" value={value.recipient} onChange={(e) => set({ recipient: e.target.value })} />
      <label className="label">Greeting</label>
      <input className="input" value={value.greeting} onChange={(e) => set({ greeting: e.target.value })} />
      <label className="label">Letter</label>
      {value.paragraphs.map((p, i) => (
        <div key={i} className="flex flex-col gap-2 sm:flex-row">
          <Area
            label={`Paragraph ${i + 1}`}
            rows={4}
            value={p}
            onChange={(v) => set({ paragraphs: value.paragraphs.map((x, j) => (j === i ? v : x)) })}
          />
          <button className="btn-ghost self-start" onClick={() => set({ paragraphs: value.paragraphs.filter((_, j) => j !== i) })}>
            Remove
          </button>
        </div>
      ))}
      <button className="btn-ghost" onClick={() => set({ paragraphs: [...value.paragraphs, ""] })}>
        Add paragraph
      </button>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="label">Closing</label>
          <input className="input" value={value.closing} onChange={(e) => set({ closing: e.target.value })} />
        </div>
        <div>
          <label className="label">Signature</label>
          <input className="input" value={value.signature} onChange={(e) => set({ signature: e.target.value })} />
        </div>
      </div>
    </section>
  );
}
