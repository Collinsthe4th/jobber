/**
 * Guards against invented claims. Whatever the AI writes is checked against the master
 * resume. Facts that are not in the master (new numbers, new tools, longer tenure) are
 * removed and the original wording is put back, with a warning the user can see.
 */
import type { ResumeData, TailorSettings, TailoredResume } from "./types.ts";
import { findSkills, canonicalSkill } from "./skills.ts";
import { userSkills } from "./score.ts";

export interface GroundingWarning {
  where: string;
  message: string;
}

const NUMBER_RE = /(?<![a-z])(\$|€|£|₦)?\d[\d,.]*\s?(%|k|m|bn|x|\+)?/gi;

function numbersIn(text: string): string[] {
  return [...text.matchAll(NUMBER_RE)].map((m) => m[0].replace(/[,\s]/g, "").replace(/\.$/, "").toLowerCase()).filter((n) => /\d/.test(n));
}

/** Numbers in `candidate` that do not appear anywhere in `source`. */
export function newNumbers(candidate: string, source: string): string[] {
  const allowed = new Set(numbersIn(source));
  const allowedDigits = new Set([...allowed].map((n) => n.replace(/[^\d.]/g, "")));
  return numbersIn(candidate).filter((n) => !allowed.has(n) && !allowedDigits.has(n.replace(/[^\d.]/g, "")));
}

/** Skills named in `candidate` that are not in `source` and not in the allowed list. */
export function newSkills(candidate: string, source: string, allowed: Set<string>): string[] {
  const inSource = new Set(findSkills(source).map((s) => s.toLowerCase()));
  return findSkills(candidate, { strict: true }).filter((s) => !inSource.has(s.toLowerCase()) && !allowed.has(s.toLowerCase()));
}

export interface GroundingResult {
  resume: TailoredResume;
  warnings: GroundingWarning[];
}

/**
 * Rebuilds the tailored resume on top of the master. Company names, titles, dates, education
 * and certifications always come from the master, so the AI can only reorder and reword.
 */
export function groundTailoredResume(draft: Partial<TailoredResume>, master: ResumeData, settings: TailorSettings): GroundingResult {
  const warnings: GroundingWarning[] = [];
  const masterText = JSON.stringify(master);
  const skills = userSkills(master, settings);
  // A bullet may mention any skill the user really has (resume or settings), but nothing else.
  const allowedSkills = new Set(skills.map((s) => s.name.toLowerCase()));

  const groundBullets = (
    kind: "experience" | "projects",
    itemLabel: string,
    sourceBullets: { id: string; text: string }[],
    draftBullets: { sourceId: string; text: string }[] | undefined,
    itemText: string,
  ) => {
    const out: { sourceId: string; text: string }[] = [];
    const seen = new Set<string>();
    for (const b of draftBullets ?? []) {
      const src = sourceBullets.find((s) => s.id === b.sourceId);
      if (!src) {
        warnings.push({ where: `${itemLabel}`, message: "Dropped a bullet that did not come from your resume." });
        continue;
      }
      if (seen.has(src.id)) continue;
      seen.add(src.id);
      const text = (b.text ?? "").trim() || src.text;
      const nums = newNumbers(text, src.text);
      // Tools named anywhere in the same job or project are fair to mention in any of its bullets.
      const tools = newSkills(text, itemText, new Set());
      const unknownTools = tools.filter((t) => !allowedSkills.has(t.toLowerCase()));
      // A tool the user has, but not used in this role, would still be a false claim about this role.
      if (nums.length || tools.length) {
        const what = [
          nums.length ? `new numbers (${nums.join(", ")})` : "",
          unknownTools.length ? `skills you have not listed (${unknownTools.join(", ")})` : "",
          tools.length && !unknownTools.length ? `tools not mentioned for this ${kind === "experience" ? "role" : "project"} (${tools.join(", ")})` : "",
        ]
          .filter(Boolean)
          .join(" and ");
        warnings.push({ where: itemLabel, message: `Kept your original wording because the rewrite added ${what}.` });
        out.push({ sourceId: src.id, text: src.text });
      } else out.push({ sourceId: src.id, text });
    }
    return out;
  };

  const experience: TailoredResume["experience"] = [];
  for (const d of draft.experience ?? []) {
    const src = master.experience.find((e) => e.id === d.sourceId);
    if (!src) {
      warnings.push({ where: "Experience", message: "Dropped a job that is not in your resume." });
      continue;
    }
    const { id, bullets, ...fields } = src;
    experience.push({ ...fields, sourceId: id, bullets: groundBullets("experience", `${src.title} at ${src.company}`, bullets, d.bullets, JSON.stringify(src)) });
  }

  const projects: TailoredResume["projects"] = [];
  for (const d of draft.projects ?? []) {
    const src = master.projects.find((p) => p.id === d.sourceId);
    if (!src) {
      warnings.push({ where: "Projects", message: "Dropped a project that is not in your resume." });
      continue;
    }
    const { id, bullets, ...fields } = src;
    projects.push({ ...fields, sourceId: id, bullets: groundBullets("projects", src.name, bullets, d.bullets, JSON.stringify(src)) });
  }

  // Skills: only ones the user has. Familiar skills are allowed but never listed first.
  const levelOf = new Map(skills.map((s) => [s.name.toLowerCase(), s.level]));
  const skillOut: string[] = [];
  for (const s of draft.skills ?? []) {
    const name = canonicalSkill(s);
    if (!levelOf.has(name.toLowerCase()) && !master.skills.some((m) => m.toLowerCase() === s.toLowerCase())) {
      warnings.push({ where: "Skills", message: `Removed "${s}" because it is not in your resume or settings.` });
      continue;
    }
    if (!skillOut.some((x) => x.toLowerCase() === name.toLowerCase())) skillOut.push(name);
  }
  skillOut.sort((a, b) => Number(levelOf.get(a.toLowerCase()) === "familiar") - Number(levelOf.get(b.toLowerCase()) === "familiar"));

  // Summary: no new numbers, no tools the user does not have, and no more years than they have.
  let summary = (draft.basics?.summary ?? master.basics.summary ?? "").trim();
  if (summary) {
    const nums = newNumbers(summary, masterText + ` ${settings.yearsExperience ?? ""}`);
    const unknownTools = findSkills(summary, { strict: true }).filter((t) => !allowedSkills.has(t.toLowerCase()));
    const yearsClaim = summary.match(/(\d+(?:\.\d+)?)\+?\s*years?/i);
    const tooManyYears = yearsClaim && settings.yearsExperience !== null && Number(yearsClaim[1]) > settings.yearsExperience;
    if (nums.length || unknownTools.length || tooManyYears) {
      warnings.push({
        where: "Summary",
        message: "Used your original summary because the rewrite claimed something your resume does not support.",
      });
      summary = master.basics.summary ?? "";
    }
  }

  return {
    resume: {
      basics: { ...master.basics, summary },
      skills: skillOut,
      experience,
      projects: settings.includeProjects ? projects : [],
      education: master.education,
      certifications: master.certifications,
      layout: settings.layout,
    },
    warnings,
  };
}

/** Checks a cover letter for numbers and tools that the resume does not back up. */
export function checkCoverLetter(paragraphs: string[], master: ResumeData, settings: TailorSettings, jobText: string): GroundingWarning[] {
  const masterText = JSON.stringify(master) + ` ${settings.yearsExperience ?? ""}`;
  const allowed = new Set(userSkills(master, settings).map((s) => s.name.toLowerCase()));
  const warnings: GroundingWarning[] = [];
  paragraphs.forEach((p, i) => {
    // Numbers that come from the job post (salary, team size) are fine to repeat.
    const nums = newNumbers(p, masterText + " " + jobText);
    const tools = findSkills(p, { strict: true }).filter((t) => !allowed.has(t.toLowerCase()));
    if (nums.length) warnings.push({ where: `Paragraph ${i + 1}`, message: `Mentions numbers not in your resume: ${nums.join(", ")}` });
    if (tools.length) warnings.push({ where: `Paragraph ${i + 1}`, message: `Mentions skills you have not listed: ${tools.join(", ")}` });
  });
  return warnings;
}
