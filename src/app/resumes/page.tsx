import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Flash } from "@/components/Flash";
import { aiAvailable } from "@/lib/ai/provider";
import { uploadResume, makeDefaultResume } from "./actions";

export default async function ResumesPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: resumes } = await supabase
    .from("master_resumes")
    .select("id, name, is_default, updated_at")
    .order("is_default", { ascending: false })
    .order("created_at");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Master resumes</h1>
        <p className="text-sm text-stone-600">
          Keep one master resume per kind of role (for example Data Engineer and Data Analyst). Tailored versions are built from these and
          never add anything that is not in them.
        </p>
      </div>
      <Flash error={sp.error} message={sp.message} />

      <div className="grid gap-3 md:grid-cols-2">
        {(resumes ?? []).map((r) => (
          <div key={r.id} className="card flex items-center justify-between">
            <div>
              <Link href={`/resumes/${r.id}`} className="font-medium hover:text-brand">{r.name}</Link>
              <div className="text-xs text-stone-500">Updated {new Date(r.updated_at).toLocaleDateString("en-GB")}</div>
            </div>
            {r.is_default ? (
              <span className="rounded bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">Default</span>
            ) : (
              <form action={makeDefaultResume.bind(null, r.id)}>
                <button className="btn-ghost text-xs">Make default</button>
              </form>
            )}
          </div>
        ))}
      </div>

      <form action={uploadResume} className="card max-w-2xl space-y-4">
        <h2 className="font-semibold">Add a master resume</h2>
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" name="name" className="input" placeholder="e.g. Data Engineer" />
        </div>
        <div>
          <label className="label" htmlFor="file">File (PDF, DOCX, Markdown or text, up to 5 MB)</label>
          <input id="file" name="file" type="file" accept=".pdf,.docx,.md,.txt" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="text">Or paste the text</label>
          <textarea id="text" name="text" rows={6} className="input" />
        </div>
        <button className="btn">Upload and read</button>
        <p className="text-xs text-stone-500">
          {aiAvailable()
            ? "A free AI model splits the text into sections. Bullets it did not copy word for word are removed."
            : "A built-in parser splits the text into sections. You can fix anything it misses in the next step."}{" "}
          Your file is stored privately and only you can see it.
        </p>
      </form>
    </div>
  );
}
