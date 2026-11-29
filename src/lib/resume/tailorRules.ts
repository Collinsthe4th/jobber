/**
 * Rule-based tailoring. It never rewrites text. It picks and orders the user's own bullets,
 * skills and projects by how relevant they are to the job, then trims to one page.
 * It is used when no AI key is set, and to finish every AI draft.
 */
import type { JobForTailoring, ResumeData, TailorSettings, TailoredResume } from "./types.ts";
import { findSkills, jobSkills, prepareText } from "./skills.ts";
import { userSkills } from "./score.ts";

const STOP = new Set(
  "a an and are as at be by for from has have in is it of on or our the to we will with you your this that their they who what work team role job".split(" "),
);

export function jobTerms(job: JobForTailoring): { skills: Set<string>; words: Set<string> } {
  const { required, preferred } = jobSkills(job);
  const words = new Set(
    prepareText(`${job.title} ${job.description}`)
      .split(" ")
      .filter((w) => w.length > 3 && !STOP.has(w)),
  );
  return { skills: new Set([...required, ...preferred].map((s) => s.toLowerCase())), words };
}

export function relevance(text: string, terms: ReturnType<typeof jobTerms>): number {
  const skillHits = findSkills(text).filter((s) => terms.skills.has(s.toLowerCase())).length;
  const words = new Set(prepareText(text).split(" ").filter((w) => w.length > 3));
  let wordHits = 0;
  for (const w of words) if (terms.words.has(w)) wordHits++;
  // Bullets with results ("increased", "%") read better, so give them a small push.
  const impact = /\d|%|increas|reduc|improv|sav|grew|launch|led\b/i.test(text) ? 0.5 : 0;
  return skillHits * 3 + Math.min(wordHits, 8) * 0.5 + impact;
}

/** Rough line count of the rendered one-page PDF (10pt Helvetica, about 105 characters a line). */
export function estimateLines(r: TailoredResume): number {
  const lines = (s: string | undefined, width = 105) => (s ? Math.max(1, Math.ceil(s.length / width)) : 0);
  let n = 4; // name, contact line, spacing
  if (r.basics.summary) n += 1.5 + lines(r.basics.summary);
  if (r.skills.length) n += 1.5 + lines(r.skills.join(", "), 95);
  if (r.experience.length) n += 1.5;
  for (const e of r.experience) n += 1.6 + e.bullets.reduce((t, b) => t + lines(b.text, 100), 0);
  if (r.projects.length) n += 1.5;
  for (const p of r.projects) n += 1.3 + lines(p.description, 100) + p.bullets.reduce((t, b) => t + lines(b.text, 100), 0);
  if (r.education.length) n += 1.5 + r.education.length * 1.6;
  if (r.certifications.length) n += 1.5 + lines(r.certifications.map((c) => c.name).join(", "));
  return n;
}

export const ONE_PAGE_LINES = 58;

/** Removes the least relevant bullets (and then projects) until the resume fits on one page. */
export function fitToOnePage(r: TailoredResume, job: JobForTailoring, maxLines = ONE_PAGE_LINES): TailoredResume {
  const terms = jobTerms(job);
  const out: TailoredResume = structuredClone(r);
  const minBullets = (index: number) => (index === 0 ? 2 : 1);

  let guard = 0;
  while (estimateLines(out) > maxLines && guard++ < 200) {
    // Find the weakest bullet that can still be removed. Older roles give up bullets first.
    let worst: { list: { text: string }[]; i: number; score: number } | null = null;
    out.experience.forEach((e, ei) => {
      if (e.bullets.length <= minBullets(ei)) return;
      e.bullets.forEach((b, bi) => {
        const score = relevance(b.text, terms) - ei * 0.3;
        if (!worst || score < worst.score) worst = { list: e.bullets, i: bi, score };
      });
    });
    out.projects.forEach((p) => {
      if (p.bullets.length <= 1) return;
      p.bullets.forEach((b, bi) => {
        const score = relevance(b.text, terms) - 0.5;
        if (!worst || score < worst.score) worst = { list: p.bullets, i: bi, score };
      });
    });
    const w = worst as { list: { text: string }[]; i: number; score: number } | null;
    if (w) {
      w.list.splice(w.i, 1);
      continue;
    }
    if (out.projects.length > 1) {
      out.projects.pop();
      continue;
    }
    if (out.skills.length > 12) {
      out.skills = out.skills.slice(0, 12);
      continue;
    }
    if (out.projects.length === 1) {
      out.projects = [];
      continue;
    }
    break;
  }
  return out;
}

export function tailorWithRules(master: ResumeData, settings: TailorSettings, job: JobForTailoring): TailoredResume {
  const terms = jobTerms(job);
  const maxBullets = settings.tone === "concise" ? 4 : 6;

  const experience = master.experience.map((e, index) => {
    const ranked = e.bullets
      .map((b, i) => ({ b, score: relevance(b.text, terms), i }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .slice(0, index === 0 ? maxBullets : Math.max(2, maxBullets - 1));
    const { id, bullets, ...fields } = e;
    return { ...fields, sourceId: id, bullets: ranked.map(({ b }) => ({ sourceId: b.id, text: b.text })) };
  });

  const projects = settings.includeProjects
    ? master.projects
        .map((p) => ({ p, score: relevance(`${p.name} ${p.description ?? ""} ${(p.tech ?? []).join(" ")} ${p.bullets.map((b) => b.text).join(" ")}`, terms) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(({ p }) => {
          const { id, bullets, ...fields } = p;
          const ranked = [...bullets].sort((a, b) => relevance(b.text, terms) - relevance(a.text, terms)).slice(0, 3);
          return { ...fields, sourceId: id, bullets: ranked.map((b) => ({ sourceId: b.id, text: b.text })) };
        })
    : [];

  // Skills the job asks for come first, strongest level first. Familiar skills go last.
  const levelRank = { expert: 0, proficient: 1, familiar: 2 } as const;
  const skills = userSkills(master, settings)
    .map((s) => ({ ...s, wanted: terms.skills.has(s.name.toLowerCase()) }))
    .sort((a, b) => Number(b.wanted) - Number(a.wanted) || levelRank[a.level] - levelRank[b.level])
    .filter((s) => s.wanted || s.level !== "familiar")
    .slice(0, 18)
    .map((s) => s.name);

  return fitToOnePage(
    {
      basics: { ...master.basics },
      skills,
      experience,
      projects,
      education: master.education,
      certifications: master.certifications,
      layout: settings.layout,
    },
    job,
  );
}

/** Makes sure every job in the master appears, so an AI draft cannot hide parts of the work history. */
export function restoreMissingExperience(r: TailoredResume, master: ResumeData): TailoredResume {
  const have = new Set(r.experience.map((e) => e.sourceId));
  const experience = master.experience.map((e) => {
    const existing = r.experience.find((x) => x.sourceId === e.id);
    if (existing) return existing;
    const { id, bullets, ...fields } = e;
    return { ...fields, sourceId: id, bullets: bullets.slice(0, 1).map((b) => ({ sourceId: b.id, text: b.text })) };
  });
  return have.size === master.experience.length ? r : { ...r, experience };
}
