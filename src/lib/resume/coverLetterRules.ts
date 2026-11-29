import type { CoverLetter, JobForTailoring, ResumeData, TailorSettings } from "./types.ts";
import { jobTerms, relevance } from "./tailorRules.ts";
import { userSkills } from "./score.ts";

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const trimEnd = (s: string) => s.trim().replace(/[.;]+$/, "");

/**
 * A plain cover letter built only from facts in the resume and settings. Used when no AI
 * key is set. It is a starting point for the user to edit, not a finished letter.
 */
export function coverLetterWithRules(master: ResumeData, settings: TailorSettings, job: JobForTailoring): CoverLetter {
  const terms = jobTerms(job);
  const skills = userSkills(master, settings).filter((s) => terms.skills.has(s.name.toLowerCase()) && s.level !== "familiar");
  const topBullets = master.experience
    .flatMap((e) => e.bullets.map((b) => ({ e, b, score: relevance(b.text, terms) })))
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);

  const role = settings.targetRole || master.basics.headline || master.experience[0]?.title || "professional";
  const years = settings.yearsExperience;

  const paragraphs = [
    `I am applying for the ${job.title} role at ${job.company}. I am a ${role}${years ? ` with ${years} years of experience` : ""}${
      skills.length ? `, and my work centres on ${skills.slice(0, 3).map((s) => s.name).join(", ")}` : ""
    }, which matches what this role asks for.`,
    ...topBullets.map(
      ({ e, b }) => `As ${/^[aeiou]/i.test(e.title) ? "an" : "a"} ${e.title} at ${e.company}, I ${lowerFirst(trimEnd(b.text)).replace(/^(i )/, "")}.`,
    ),
    `I would welcome the chance to discuss how my experience can support ${job.company}. Thank you for your time and consideration.`,
  ];

  return {
    recipient: `Hiring Team, ${job.company}`,
    greeting: "Dear Hiring Team,",
    paragraphs,
    closing: "Kind regards,",
    signature: master.basics.name,
  };
}
