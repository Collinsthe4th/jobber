import { z } from "zod";
import type { CoverLetter, ResumeData, TailorSettings, TailoredResume } from "./types";

const str = z.string().trim();
const optStr = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => (v && v.trim() ? v.trim() : undefined));
const bullet = z.object({ id: str.default(""), text: str.min(1) });

export const resumeSchema = z.object({
  basics: z.object({
    name: str.default(""),
    headline: optStr,
    email: optStr,
    phone: optStr,
    location: optStr,
    links: z.array(z.object({ label: str.default("Link"), url: str })).default([]),
    summary: optStr,
  }),
  skills: z.array(str).default([]),
  experience: z
    .array(
      z.object({
        id: str.default(""),
        company: str.default(""),
        title: str.default(""),
        location: optStr,
        start: optStr,
        end: optStr,
        bullets: z.array(bullet).default([]),
      }),
    )
    .default([]),
  projects: z
    .array(
      z.object({
        id: str.default(""),
        name: str.default("Project"),
        link: optStr,
        description: optStr,
        tech: z.array(str).default([]),
        bullets: z.array(bullet).default([]),
      }),
    )
    .default([]),
  education: z
    .array(
      z.object({
        id: str.default(""),
        institution: str.default(""),
        qualification: optStr,
        field: optStr,
        start: optStr,
        end: optStr,
        details: optStr,
      }),
    )
    .default([]),
  certifications: z.array(z.object({ id: str.default(""), name: str, issuer: optStr, date: optStr })).default([]),
});

export function parseResumeData(value: unknown): ResumeData {
  return resumeSchema.parse(value) as ResumeData;
}

export const settingsSchema = z.object({
  yearsExperience: z.coerce.number().min(0).max(60).nullable().default(null),
  skills: z.array(z.object({ name: str.min(1), level: z.enum(["expert", "proficient", "familiar"]) })).default([]),
  targetRole: z.string().trim().nullable().default(null),
  tone: z.enum(["concise", "detailed"]).default("concise"),
  layout: z.enum(["chronological", "skills_first"]).default("chronological"),
  includeProjects: z.boolean().default(true),
  extraInstructions: z.string().trim().max(1000).nullable().default(null),
});

export function settingsFromRow(row: Record<string, unknown> | null): TailorSettings {
  if (!row) return settingsSchema.parse({});
  return settingsSchema.parse({
    yearsExperience: row.years_experience ?? null,
    skills: row.skills ?? [],
    targetRole: row.target_role ?? null,
    tone: row.tone ?? "concise",
    layout: row.layout ?? "chronological",
    includeProjects: row.include_projects ?? true,
    extraInstructions: row.extra_instructions ?? null,
  });
}

const tailoredBullet = z.object({ sourceId: str, text: z.string().default("") });

/** Shape the AI is asked to return when tailoring. Facts are filled back in from the master resume. */
export const aiTailorSchema = z.object({
  summary: z.string().default(""),
  skills: z.array(str).default([]),
  experience: z.array(z.object({ sourceId: str, bullets: z.array(tailoredBullet).default([]) })).default([]),
  projects: z.array(z.object({ sourceId: str, bullets: z.array(tailoredBullet).default([]) })).default([]),
});
export type AiTailorDraft = z.infer<typeof aiTailorSchema>;

export const coverLetterSchema = z.object({
  recipient: z.string().default("Hiring Team"),
  greeting: z.string().default("Dear Hiring Team,"),
  paragraphs: z.array(z.string().min(1)).min(1).max(6),
  closing: z.string().default("Kind regards,"),
  signature: z.string().default(""),
});

export function parseCoverLetter(value: unknown): CoverLetter {
  return coverLetterSchema.parse(value);
}

/** The tailored resume as stored and edited by the user. */
const tailoredItemBullets = z.array(z.object({ sourceId: z.string(), text: z.string() }));
export const tailoredResumeSchema = z.object({
  basics: resumeSchema.shape.basics,
  skills: z.array(z.string()),
  experience: z.array(
    z.object({
      sourceId: z.string(),
      company: z.string(),
      title: z.string(),
      location: optStr,
      start: optStr,
      end: optStr,
      bullets: tailoredItemBullets,
    }),
  ),
  projects: z.array(
    z.object({
      sourceId: z.string(),
      name: z.string(),
      link: optStr,
      description: optStr,
      tech: z.array(z.string()).default([]),
      bullets: tailoredItemBullets,
    }),
  ),
  education: resumeSchema.shape.education,
  certifications: resumeSchema.shape.certifications,
  layout: z.enum(["chronological", "skills_first"]).default("chronological"),
});

export function parseTailoredResume(value: unknown): TailoredResume {
  return tailoredResumeSchema.parse(value) as TailoredResume;
}
