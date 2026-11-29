export interface Bullet {
  id: string;
  text: string;
}

export interface Link {
  label: string;
  url: string;
}

export interface ExperienceItem {
  id: string;
  company: string;
  title: string;
  location?: string;
  start?: string;
  end?: string;
  bullets: Bullet[];
}

export interface ProjectItem {
  id: string;
  name: string;
  link?: string;
  description?: string;
  tech?: string[];
  bullets: Bullet[];
}

export interface EducationItem {
  id: string;
  institution: string;
  qualification?: string;
  field?: string;
  start?: string;
  end?: string;
  details?: string;
}

export interface CertificationItem {
  id: string;
  name: string;
  issuer?: string;
  date?: string;
}

/** The structured form of a master resume. Every item and bullet has a stable id. */
export interface ResumeData {
  basics: {
    name: string;
    headline?: string;
    email?: string;
    phone?: string;
    location?: string;
    links?: Link[];
    summary?: string;
  };
  skills: string[];
  experience: ExperienceItem[];
  projects: ProjectItem[];
  education: EducationItem[];
  certifications: CertificationItem[];
}

export type SkillLevel = "expert" | "proficient" | "familiar";

export interface SkillSetting {
  name: string;
  level: SkillLevel;
}

export interface TailorSettings {
  yearsExperience: number | null;
  skills: SkillSetting[];
  targetRole: string | null;
  tone: "concise" | "detailed";
  layout: "chronological" | "skills_first";
  includeProjects: boolean;
  extraInstructions: string | null;
}

export interface JobForTailoring {
  title: string;
  company: string;
  description: string;
  tags: string[];
  seniority?: string | null;
  eligibility?: string;
}

/** A tailored resume. Each item and bullet points back to the master resume it came from. */
export interface TailoredResume {
  basics: ResumeData["basics"];
  skills: string[];
  experience: (Omit<ExperienceItem, "id" | "bullets"> & { sourceId: string; bullets: { sourceId: string; text: string }[] })[];
  projects: (Omit<ProjectItem, "id" | "bullets"> & { sourceId: string; bullets: { sourceId: string; text: string }[] })[];
  education: EducationItem[];
  certifications: CertificationItem[];
  layout: TailorSettings["layout"];
}

export interface CoverLetter {
  recipient: string;
  greeting: string;
  paragraphs: string[];
  closing: string;
  signature: string;
}

export const emptyResume = (): ResumeData => ({
  basics: { name: "", links: [] },
  skills: [],
  experience: [],
  projects: [],
  education: [],
  certifications: [],
});

export const defaultSettings = (): TailorSettings => ({
  yearsExperience: null,
  skills: [],
  targetRole: null,
  tone: "concise",
  layout: "chronological",
  includeProjects: true,
  extraInstructions: null,
});
