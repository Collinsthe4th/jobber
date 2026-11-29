import "server-only";
import { aiAvailable, generateJson } from "@/lib/ai/provider";
import type { CoverLetter, JobForTailoring, ResumeData, TailorSettings, TailoredResume } from "./types";
import { parseResumeText, ensureIds } from "./heuristicParse";
import { groundTailoredResume, checkCoverLetter, type GroundingWarning } from "./grounding";
import { fitToOnePage, restoreMissingExperience, tailorWithRules } from "./tailorRules";
import { coverLetterWithRules } from "./coverLetterRules";
import { scoreMatch, userSkills, type MatchBreakdown } from "./score";
import { aiTailorSchema, parseCoverLetter, parseResumeData } from "./validate";
import { z } from "zod";

const MAX_JOB_CHARS = 9000;

// ---------------------------------------------------------------------------
// Resume parsing
// ---------------------------------------------------------------------------

const PARSE_SYSTEM = `You convert resume text into JSON. Copy the person's own words. Do not add, guess or improve anything.
If a field is not in the text, leave it out. Keep every bullet point, word for word.
Return JSON with this shape:
{"basics":{"name":"","headline":"","email":"","phone":"","location":"","links":[{"label":"","url":""}],"summary":""},
"skills":[""],
"experience":[{"company":"","title":"","location":"","start":"","end":"","bullets":[{"text":""}]}],
"projects":[{"name":"","link":"","description":"","tech":[""],"bullets":[{"text":""}]}],
"education":[{"institution":"","qualification":"","field":"","start":"","end":"","details":""}],
"certifications":[{"name":"","issuer":"","date":""}]}`;

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

/** Share of a bullet's words that appear in the original text. Low values mean the AI made it up. */
function overlap(text: string, source: Set<string>): number {
  const w = [...words(text)];
  return w.length ? w.filter((x) => source.has(x)).length / w.length : 1;
}

export interface ParseResult {
  data: ResumeData;
  method: string;
  warnings: string[];
}

export async function parseResume(text: string): Promise<ParseResult> {
  const fallback = ensureIds(parseResumeText(text));
  if (!aiAvailable()) return { data: fallback, method: "rules", warnings: [] };
  try {
    const { data, provider } = await generateJson(PARSE_SYSTEM, text.slice(0, 30_000), parseResumeData);
    const source = words(text);
    const warnings: string[] = [];
    // Drop any bullet the model invented instead of copying.
    for (const item of [...data.experience, ...data.projects]) {
      const before = item.bullets.length;
      item.bullets = item.bullets.filter((b) => overlap(b.text, source) >= 0.7);
      if (item.bullets.length < before) warnings.push(`Removed ${before - item.bullets.length} bullet(s) that were not in your file.`);
    }
    return { data: ensureIds(data), method: `ai:${provider}`, warnings };
  } catch (err) {
    return {
      data: fallback,
      method: "rules",
      warnings: [`AI parsing failed, so a simpler parser was used. Please check every section. (${(err as Error).message.slice(0, 160)})`],
    };
  }
}

// ---------------------------------------------------------------------------
// Tailoring
// ---------------------------------------------------------------------------

function tailorPrompt(master: ResumeData, settings: TailorSettings, job: JobForTailoring) {
  const skills = userSkills(master, settings).map((s) => `${s.name} (${s.level})`);
  const system = `You tailor a resume to a job. Strict rules:
1. Only use facts that are in the MASTER RESUME. Never invent employers, titles, dates, degrees, numbers, team sizes, tools or results.
2. You may reorder bullets, choose the most relevant ones, and reword them to use the job's terms, but each rewritten bullet must say the same thing as its source bullet.
3. Every bullet you return must include the "sourceId" of the master bullet it came from. Every job and project must include its "sourceId".
4. Only list skills from ALLOWED SKILLS. Put the skills the job asks for first. Skills marked familiar must never be described as strong or expert.
5. The summary is 2 or 3 sentences, uses only facts from the master resume, and must not claim more than the stated years of experience.
6. Keep it to one page: at most ${settings.tone === "concise" ? 4 : 6} bullets for the most recent role and fewer for older roles. Choose at most 3 projects.
7. Use plain words that applicant tracking systems can read. No tables, emojis or special symbols.
Return JSON only: {"summary":"","skills":[""],"experience":[{"sourceId":"","bullets":[{"sourceId":"","text":""}]}],"projects":[{"sourceId":"","bullets":[{"sourceId":"","text":""}]}]}`;

  const user = `JOB: ${job.title} at ${job.company}
JOB DESCRIPTION:
${job.description.slice(0, MAX_JOB_CHARS)}

TARGET ROLE: ${settings.targetRole ?? "same as the job"}
YEARS OF EXPERIENCE: ${settings.yearsExperience ?? "use only what the dates show"}
TONE: ${settings.tone}
${settings.includeProjects ? "" : "Do not include projects.\n"}${settings.extraInstructions ? `USER NOTES: ${settings.extraInstructions}\n` : ""}
ALLOWED SKILLS: ${skills.join(", ")}

MASTER RESUME (JSON):
${JSON.stringify({ summary: master.basics.summary, headline: master.basics.headline, experience: master.experience, projects: master.projects, skills: master.skills })}`;
  return { system, user };
}

export interface TailorResult {
  resume: TailoredResume;
  warnings: GroundingWarning[];
  match: MatchBreakdown;
  generator: string;
}

export async function tailorResume(master: ResumeData, settings: TailorSettings, job: JobForTailoring): Promise<TailorResult> {
  const match = scoreMatch(job, master, settings);
  const rules = (warnings: GroundingWarning[] = []): TailorResult => ({
    resume: tailorWithRules(master, settings, job),
    warnings,
    match,
    generator: "rules",
  });
  if (!aiAvailable()) return rules();

  try {
    const { system, user } = tailorPrompt(master, settings, job);
    const { data, provider } = await generateJson(system, user, (v) => aiTailorSchema.parse(v));
    const grounded = groundTailoredResume(
      { basics: { ...master.basics, summary: data.summary }, skills: data.skills, experience: data.experience as TailoredResume["experience"], projects: data.projects as TailoredResume["projects"] },
      master,
      settings,
    );
    // If the AI dropped most of the content, the rule-based version is safer.
    if (grounded.resume.experience.flatMap((e) => e.bullets).length === 0 && master.experience.some((e) => e.bullets.length)) {
      return rules([{ where: "Tailoring", message: "The AI draft lost all of your experience bullets, so the rule-based version was used." }]);
    }
    const resume = fitToOnePage(restoreMissingExperience(grounded.resume, master), job);
    return { resume, warnings: grounded.warnings, match, generator: `ai:${provider}` };
  } catch (err) {
    return rules([{ where: "Tailoring", message: `AI tailoring was not available, so your bullets were selected and ordered without rewording. (${(err as Error).message.slice(0, 140)})` }]);
  }
}

// ---------------------------------------------------------------------------
// Cover letters
// ---------------------------------------------------------------------------

export interface CoverLetterResult {
  letter: CoverLetter;
  warnings: GroundingWarning[];
  generator: string;
}

export async function writeCoverLetter(master: ResumeData, settings: TailorSettings, job: JobForTailoring): Promise<CoverLetterResult> {
  const rules = (warnings: GroundingWarning[] = []): CoverLetterResult => ({
    letter: coverLetterWithRules(master, settings, job),
    warnings,
    generator: "rules",
  });
  if (!aiAvailable()) return rules();

  const system = `You write a short cover letter (about 250 words, 3 or 4 paragraphs) for the applicant.
Strict rules: use only facts from the RESUME. Do not invent numbers, results, tools, employers or years of experience.
Do not mention skills that are not in ALLOWED SKILLS. Write in the first person, plainly, with no clichés such as "I am thrilled" or "passionate".
Mention the company and role by name and connect two or three real achievements from the resume to the job's needs.
Return JSON only: {"recipient":"","greeting":"","paragraphs":[""],"closing":"","signature":""}`;
  const user = `JOB: ${job.title} at ${job.company}
JOB DESCRIPTION:
${job.description.slice(0, MAX_JOB_CHARS)}

APPLICANT NAME: ${master.basics.name}
YEARS OF EXPERIENCE: ${settings.yearsExperience ?? "not stated"}
ALLOWED SKILLS: ${userSkills(master, settings).map((s) => `${s.name} (${s.level})`).join(", ")}
${settings.extraInstructions ? `USER NOTES: ${settings.extraInstructions}\n` : ""}
RESUME (JSON):
${JSON.stringify({ summary: master.basics.summary, experience: master.experience, projects: master.projects, education: master.education })}`;

  try {
    const { data, provider } = await generateJson(system, user, parseCoverLetter);
    const letter = { ...data, signature: master.basics.name || data.signature };
    const warnings = checkCoverLetter(letter.paragraphs, master, settings, job.description);
    return { letter, warnings, generator: `ai:${provider}` };
  } catch (err) {
    return rules([{ where: "Cover letter", message: `AI writing was not available, so a plain template was used. (${(err as Error).message.slice(0, 140)})` }]);
  }
}

// ---------------------------------------------------------------------------
// Job extraction from a page with no structured data
// ---------------------------------------------------------------------------

const extractedJobSchema = z.object({
  title: z.string().min(1),
  company: z.string().min(1),
  location: z.string().nullable().default(null),
  remote: z.boolean().default(true),
  description: z.string().min(1),
});

export async function extractJobWithAi(pageText: string, pageTitle: string | null) {
  if (!aiAvailable()) return null;
  try {
    const { data } = await generateJson(
      `You read a job posting page and return the job as JSON. Copy text from the page, do not invent anything.
"location" is where applicants may be based, exactly as the page says it (for example "Worldwide" or "USA only"), or null.
"description" is the full job description including requirements, as plain text.
Return JSON only: {"title":"","company":"","location":"","remote":true,"description":""}`,
      `PAGE TITLE: ${pageTitle ?? ""}\n\nPAGE TEXT:\n${pageText.slice(0, 15_000)}`,
      (v) => extractedJobSchema.parse(v),
    );
    return data;
  } catch {
    return null;
  }
}
