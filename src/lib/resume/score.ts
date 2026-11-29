import type { JobForTailoring, ResumeData, SkillLevel, TailorSettings } from "./types.ts";
import { canonicalSkill, findSkills, jobSkills, yearsRequired } from "./skills.ts";

const LEVEL_WEIGHT: Record<SkillLevel, number> = { expert: 1, proficient: 0.8, familiar: 0.45 };

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};

/** Reads "Jan 2022", "2022-01", "01/2022" or "2022". Returns a month index (year * 12 + month). */
export function parseMonth(value: string | undefined, now = new Date(), isEnd = false): number | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (/present|current|now|ongoing|date/.test(v)) return now.getFullYear() * 12 + now.getMonth();
  let m = v.match(/([a-z]{3,9})\.?\s+(\d{4})/);
  if (m && MONTHS[m[1].slice(0, 4)] !== undefined) return Number(m[2]) * 12 + MONTHS[m[1].slice(0, 4)];
  if (m && MONTHS[m[1].slice(0, 3)] !== undefined) return Number(m[2]) * 12 + MONTHS[m[1].slice(0, 3)];
  m = v.match(/(\d{4})[-/](\d{1,2})/);
  if (m) return Number(m[1]) * 12 + Number(m[2]) - 1;
  m = v.match(/(\d{1,2})[-/](\d{4})/);
  if (m) return Number(m[2]) * 12 + Number(m[1]) - 1;
  m = v.match(/(\d{4})/);
  // A bare year as an end date means the end of that year.
  if (m) return Number(m[1]) * 12 + (isEnd ? 11 : 0);
  return null;
}

/** Total years of work experience from the resume dates, with overlapping roles counted once. */
export function experienceYears(resume: ResumeData, now = new Date()): number {
  const ranges = resume.experience
    .map((e) => [parseMonth(e.start, now), parseMonth(e.end ?? "present", now, true)] as const)
    .filter((r): r is readonly [number, number] => r[0] !== null && r[1] !== null && r[1] >= r[0])
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let curStart = -1;
  let curEnd = -1;
  for (const [s, e] of ranges) {
    if (s > curEnd) {
      if (curEnd >= 0) total += curEnd - curStart + 1;
      curStart = s;
      curEnd = e;
    } else curEnd = Math.max(curEnd, e);
  }
  if (curEnd >= 0) total += curEnd - curStart + 1;
  return Math.round((total / 12) * 10) / 10;
}

export interface UserSkill {
  name: string;
  level: SkillLevel;
  /** True when the skill came only from the settings, not from the resume text. */
  settingsOnly: boolean;
}

/** Combines resume skills with the settings. Settings levels win. Resume-only skills count as proficient. */
export function userSkills(resume: ResumeData, settings: TailorSettings): UserSkill[] {
  const map = new Map<string, UserSkill>();
  const resumeText = [
    resume.skills.join(", "),
    ...resume.experience.flatMap((e) => e.bullets.map((b) => b.text)),
    ...resume.projects.flatMap((p) => [p.description ?? "", (p.tech ?? []).join(", "), ...p.bullets.map((b) => b.text)]),
  ].join("\n");
  const fromResume = new Set([...resume.skills.map(canonicalSkill), ...findSkills(resumeText)]);
  for (const s of fromResume) map.set(s.toLowerCase(), { name: s, level: "proficient", settingsOnly: false });
  for (const s of settings.skills) {
    const name = canonicalSkill(s.name);
    const key = name.toLowerCase();
    map.set(key, { name, level: s.level, settingsOnly: !map.has(key) });
  }
  return [...map.values()];
}

export interface MatchBreakdown {
  score: number;
  label: "Strong" | "Good" | "Fair" | "Low";
  matched: { name: string; level: SkillLevel; required: boolean }[];
  missingRequired: string[];
  missingPreferred: string[];
  yearsRequired: number | null;
  yearsYouHave: number;
  titleMatch: number;
  eligibility: string;
  notes: string[];
}

const TITLE_STOP = new Set(["senior", "junior", "lead", "staff", "principal", "remote", "mid", "level", "sr", "jr", "the", "and", "of", "i", "ii", "iii"]);
const titleWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !TITLE_STOP.has(w));

/**
 * An estimate of how well the resume fits the job, from 0 to 100. It is not a hiring
 * probability. It combines skill coverage, years of experience, title similarity and
 * whether the user can apply from their region.
 */
export function scoreMatch(job: JobForTailoring, resume: ResumeData, settings: TailorSettings): MatchBreakdown {
  const { required, preferred } = jobSkills(job);
  const skills = userSkills(resume, settings);
  const byKey = new Map(skills.map((s) => [s.name.toLowerCase(), s]));

  const matched: MatchBreakdown["matched"] = [];
  let got = 0;
  let possible = 0;
  for (const [list, weight, isReq] of [
    [required, 1, true],
    [preferred, 0.4, false],
  ] as const) {
    for (const name of list) {
      possible += weight;
      const have = byKey.get(name.toLowerCase());
      if (have) {
        got += weight * LEVEL_WEIGHT[have.level];
        matched.push({ name, level: have.level, required: isReq });
      }
    }
  }
  // With no recognisable skills in the posting, fall back to a neutral middle value.
  const skillScore = possible > 0 ? got / possible : 0.5;

  const yrsNeeded = yearsRequired(job.description);
  const yrsHave = settings.yearsExperience ?? experienceYears(resume);
  const yearsScore = yrsNeeded === null ? 0.8 : Math.min(1, yrsHave / yrsNeeded);

  const jobWords = new Set(titleWords(job.title));
  const candidateTitles = [settings.targetRole ?? "", resume.basics.headline ?? "", ...resume.experience.slice(0, 3).map((e) => e.title)];
  const titleMatch = jobWords.size
    ? Math.max(0, ...candidateTitles.map((t) => titleWords(t).filter((w) => jobWords.has(w)).length / jobWords.size))
    : 0.5;

  const eligibilityFactor =
    job.eligibility === "restricted" ? 0.2 : job.eligibility === "unknown" ? 0.75 : 1;

  const raw = 0.55 * skillScore + 0.25 * yearsScore + 0.2 * titleMatch;
  const score = Math.round(Math.max(0, Math.min(1, raw * eligibilityFactor)) * 100);

  const notes: string[] = [];
  if (yrsNeeded !== null && yrsHave < yrsNeeded) notes.push(`The job asks for ${yrsNeeded}+ years and you have about ${yrsHave}.`);
  if (job.eligibility === "restricted") notes.push("This job looks limited to a region you are not in.");
  if (job.eligibility === "unknown") notes.push("The job does not say clearly where applicants can be based.");
  for (const m of matched) if (m.level === "familiar" && m.required) notes.push(`${m.name} is required and you marked it as Familiar.`);
  if (possible === 0) notes.push("No recognisable skills were found in the posting, so the skill part of the score is neutral.");

  const missingRequired = required.filter((s) => !byKey.has(s.toLowerCase()));
  const missingPreferred = preferred.filter((s) => !byKey.has(s.toLowerCase()));

  return {
    score,
    label: score >= 75 ? "Strong" : score >= 55 ? "Good" : score >= 35 ? "Fair" : "Low",
    matched,
    missingRequired,
    missingPreferred,
    yearsRequired: yrsNeeded,
    yearsYouHave: yrsHave,
    titleMatch: Math.round(titleMatch * 100) / 100,
    eligibility: job.eligibility ?? "unknown",
    notes,
  };
}
