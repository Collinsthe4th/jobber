/**
 * Turns plain resume text into structured data without AI. It looks for common section
 * headings, bullet markers and date ranges. The result is a first draft the user then
 * checks and fixes in the resume editor.
 */
import type { ResumeData } from "./types.ts";
import { emptyResume } from "./types.ts";

const HEADINGS: [keyof ResumeData | "summary", RegExp][] = [
  ["summary", /^(professional\s+)?(summary|profile|about me|objective|career objective|personal statement)$/i],
  ["experience", /^(work\s+|professional\s+|relevant\s+)?(experience|employment( history)?|work history|career history)$/i],
  ["education", /^(education|academic background|qualifications|education & training)$/i],
  ["skills", /^((technical|core|key)\s+)?(skills|competencies|technologies|tools|skills & tools|tech stack)$/i],
  ["projects", /^(personal\s+|selected\s+|key\s+)?projects$/i],
  ["certifications", /^(certifications?|certificates|licenses( & certifications)?|courses)$/i],
];

const BULLET = /^\s*([•●▪◦‣∙·*–-]|\d+[.)])\s+/;
const DATE_RANGE =
  /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4})\s*(?:-|–|—|to)\s*((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4}|present|current|now)/i;

let counter = 0;
const id = (prefix: string) => `${prefix}${(++counter).toString(36)}`;

function headingOf(line: string): (keyof ResumeData | "summary") | null {
  const clean = line.replace(/[:|_]+$/g, "").trim();
  if (clean.length > 40) return null;
  for (const [key, re] of HEADINGS) if (re.test(clean)) return key;
  return null;
}

export function parseResumeText(text: string): ResumeData {
  counter = 0;
  const data = emptyResume();
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/\s+$/g, ""))
    .filter((l) => l.trim() !== "");

  // Header: everything before the first heading.
  const firstHeading = lines.findIndex((l) => headingOf(l) !== null);
  const header = lines.slice(0, firstHeading === -1 ? Math.min(lines.length, 5) : firstHeading);
  data.basics.name = header[0]?.trim() ?? "";
  const headerText = header.join(" | ");
  data.basics.email = headerText.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0];
  data.basics.phone = headerText.match(/\+?\d[\d\s()-]{7,}\d/)?.[0]?.trim();
  data.basics.links = [...headerText.matchAll(/(https?:\/\/[^\s|,]+|(?:www\.)?(?:linkedin\.com|github\.com)\/[^\s|,]+)/gi)].map((m) => ({
    label: /linkedin/i.test(m[0]) ? "LinkedIn" : /github/i.test(m[0]) ? "GitHub" : "Website",
    url: m[0].startsWith("http") ? m[0] : `https://${m[0]}`,
  }));
  const headline = header.slice(1).find((l) => !/@|\d{5,}|https?:|linkedin|github/i.test(l) && l.length < 80);
  if (headline) data.basics.headline = headline.trim();

  let section: (keyof ResumeData | "summary") | null = null;
  const summary: string[] = [];

  for (const raw of lines.slice(firstHeading === -1 ? header.length : firstHeading)) {
    const h = headingOf(raw);
    if (h) {
      section = h;
      continue;
    }
    const line = raw.trim();
    const isBullet = BULLET.test(raw);
    const content = line.replace(BULLET, "").trim();

    if (section === "summary") summary.push(content);
    else if (section === "skills") {
      for (const part of content.split(/[,|;•·]/)) {
        // Drop group labels such as "Languages:" or "Tools:".
        const s = part.replace(/^[^:]{1,30}:\s*/, "").trim();
        if (s && s.length < 40 && !data.skills.includes(s)) data.skills.push(s);
      }
    } else if (section === "experience") {
      let current = data.experience.at(-1);
      const date = content.match(DATE_RANGE);
      const rest = content.replace(DATE_RANGE, "").replace(/[\s|,–—-]+$/, "").trim();
      if (isBullet) {
        if (!current) {
          current = { id: id("e"), title: "", company: "", bullets: [] };
          data.experience.push(current);
        }
        current.bullets.push({ id: id("b"), text: content });
      } else if (current && current.bullets.length > 0 && /^[a-z(]/.test(content)) {
        // A wrapped line that continues the previous bullet.
        const last = current.bullets[current.bullets.length - 1];
        last.text = `${last.text} ${content}`;
      } else if (current && current.bullets.length === 0 && (!current.company || !current.start)) {
        // Still reading the header lines of the current role.
        if (date && !current.start) [current.start, current.end] = [date[1], date[2]];
        if (rest && !current.company) current.company = rest;
      } else {
        // A new role: "Title, Company  Jan 2022 - Present" or "Title at Company".
        const [a, b] = rest.split(/\s+(?:at|@|\||–|—|-)\s+|,\s+/);
        data.experience.push({
          id: id("e"),
          title: (a ?? rest).trim(),
          company: (b ?? "").trim(),
          start: date?.[1],
          end: date?.[2],
          bullets: [],
        });
      }
    } else if (section === "education") {
      const date = content.match(DATE_RANGE);
      const last = data.education.at(-1);
      if (last && (isBullet || !/(university|college|school|institute|academy|polytechnic)/i.test(content))) {
        last.details = [last.details, content].filter(Boolean).join("; ");
      } else {
        data.education.push({ id: id("d"), institution: content.replace(DATE_RANGE, "").trim(), start: date?.[1], end: date?.[2] });
      }
    } else if (section === "projects") {
      const current = data.projects.at(-1);
      if (isBullet && current) current.bullets.push({ id: id("b"), text: content });
      else data.projects.push({ id: id("p"), name: content, bullets: [] });
    } else if (section === "certifications") {
      data.certifications.push({ id: id("c"), name: content });
    }
  }

  if (summary.length) data.basics.summary = summary.join(" ");
  return data;
}

/** Gives every item and bullet a fresh id, keeping any that already exist. */
export function ensureIds(data: ResumeData): ResumeData {
  const used = new Set<string>();
  const make = (prefix: string, existing?: string) => {
    if (existing && !used.has(existing)) {
      used.add(existing);
      return existing;
    }
    let candidate: string;
    do candidate = `${prefix}${Math.random().toString(36).slice(2, 8)}`;
    while (used.has(candidate));
    used.add(candidate);
    return candidate;
  };
  return {
    ...data,
    experience: data.experience.map((e) => ({ ...e, id: make("e", e.id), bullets: e.bullets.map((b) => ({ ...b, id: make("b", b.id) })) })),
    projects: data.projects.map((p) => ({ ...p, id: make("p", p.id), bullets: p.bullets.map((b) => ({ ...b, id: make("b", b.id) })) })),
    education: data.education.map((e) => ({ ...e, id: make("d", e.id) })),
    certifications: data.certifications.map((c) => ({ ...c, id: make("c", c.id) })),
  };
}
