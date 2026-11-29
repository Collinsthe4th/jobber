import { test } from "node:test";
import assert from "node:assert/strict";
import { findSkills, jobSkills, yearsRequired, canonicalSkill } from "../src/lib/resume/skills.ts";
import { experienceYears, scoreMatch } from "../src/lib/resume/score.ts";
import { groundTailoredResume, newNumbers, checkCoverLetter } from "../src/lib/resume/grounding.ts";
import { tailorWithRules, estimateLines, ONE_PAGE_LINES, restoreMissingExperience } from "../src/lib/resume/tailorRules.ts";
import { coverLetterWithRules } from "../src/lib/resume/coverLetterRules.ts";
import { parseResumeText } from "../src/lib/resume/heuristicParse.ts";
import { defaultSettings, type ResumeData, type TailorSettings } from "../src/lib/resume/types.ts";

const master: ResumeData = {
  basics: { name: "Ada Obi", headline: "Data Engineer", email: "ada@example.com", summary: "Data engineer who builds reliable pipelines." },
  skills: ["Python", "SQL", "Apache Airflow", "Docker", "Power BI"],
  experience: [
    {
      id: "e1",
      company: "Datafied",
      title: "Data Engineering Intern",
      start: "Jan 2025",
      end: "Jun 2025",
      bullets: [
        { id: "b1", text: "Built Airflow pipelines in Python that loaded 2M rows a day into PostgreSQL" },
        { id: "b2", text: "Created Power BI dashboards for the sales team" },
        { id: "b3", text: "Wrote SQL checks that cut data errors by 30%" },
      ],
    },
    {
      id: "e2",
      company: "Campus IT",
      title: "IT Assistant",
      start: "2023",
      end: "2024",
      bullets: [{ id: "b4", text: "Supported 200 staff with laptop and network issues" }],
    },
  ],
  projects: [
    { id: "p1", name: "Turbulence forecaster", tech: ["PyTorch"], bullets: [{ id: "b5", text: "Trained an LSTM on flight data" }] },
  ],
  education: [{ id: "d1", institution: "MIVA Open University", qualification: "BSc Computer Science" }],
  certifications: [],
};

const settings: TailorSettings = {
  ...defaultSettings(),
  yearsExperience: 1.5,
  skills: [
    { name: "Python", level: "expert" },
    { name: "Kubernetes", level: "familiar" },
  ],
  targetRole: "Data Engineer",
};

const job = {
  title: "Data Engineer",
  company: "Paystack",
  description:
    "Requirements\n- 3+ years of experience as a data engineer\n- Python and SQL\n- Apache Airflow and dbt\n- Docker, Kubernetes\nNice to have\n- Snowflake",
  tags: [],
  eligibility: "global",
};

test("skills are found with aliases and word boundaries", () => {
  assert.deepEqual(findSkills("We use ReactJS, Node and Postgres"), ["React", "Node.js", "PostgreSQL"]);
  assert.ok(!findSkills("Come join us at a great company").includes("R"));
  assert.equal(canonicalSkill("k8s"), "Kubernetes");
});

test("job skills split into required and preferred", () => {
  const s = jobSkills(job);
  assert.ok(s.required.includes("dbt"));
  assert.ok(s.required.includes("Kubernetes"));
  assert.deepEqual(s.preferred, ["Snowflake"]);
});

test("years required is read from the description", () => {
  assert.equal(yearsRequired("You have 3+ years of experience with Python"), 3);
  assert.equal(yearsRequired("2-4 years professional experience"), 2);
  assert.equal(yearsRequired("Founded 10 years ago"), null);
});

test("experience years merge overlapping roles", () => {
  const years = experienceYears(master, new Date("2026-01-01"));
  assert.ok(years > 2 && years < 3, `got ${years}`);
});

test("match score reports gaps and familiar skills", () => {
  const m = scoreMatch(job, master, settings);
  assert.ok(m.score > 0 && m.score < 100);
  assert.ok(m.missingRequired.includes("dbt"));
  assert.ok(!m.missingRequired.includes("Kubernetes"));
  assert.ok(m.notes.some((n) => n.includes("Kubernetes") && n.includes("Familiar")));
  assert.ok(m.notes.some((n) => n.includes("3+ years")));
  const restricted = scoreMatch({ ...job, eligibility: "restricted" }, master, settings);
  assert.ok(restricted.score < m.score);
});

test("newNumbers catches invented metrics", () => {
  assert.deepEqual(newNumbers("Cut errors by 45%", "Cut errors by 30%"), ["45%"]);
  assert.deepEqual(newNumbers("Loaded 2M rows daily", "loaded 2M rows a day"), []);
});

test("grounding keeps master facts and rejects invented claims", () => {
  const { resume, warnings } = groundTailoredResume(
    {
      basics: { name: "Ada", summary: "Data engineer with 5 years of experience in Snowflake." },
      skills: ["Python", "Snowflake", "SQL"],
      experience: [
        {
          sourceId: "e1",
          company: "Google",
          title: "Senior Engineer",
          bullets: [
            { sourceId: "b1", text: "Built Airflow pipelines in Python loading 2M rows a day" },
            { sourceId: "b3", text: "Wrote SQL checks that cut data errors by 60%" },
            { sourceId: "b2", text: "Created Power BI and dbt dashboards" },
            { sourceId: "zzz", text: "Led a team of 10" },
          ],
        },
        { sourceId: "e9", company: "Fake Co", title: "CTO", bullets: [] },
      ],
      projects: [],
    },
    master,
    settings,
  );
  assert.equal(resume.experience.length, 1);
  assert.equal(resume.experience[0].company, "Datafied");
  assert.equal(resume.experience[0].title, "Data Engineering Intern");
  assert.equal(resume.experience[0].bullets[0].text, "Built Airflow pipelines in Python loading 2M rows a day");
  assert.equal(resume.experience[0].bullets[1].text, "Wrote SQL checks that cut data errors by 30%");
  assert.equal(resume.experience[0].bullets[2].text, "Created Power BI dashboards for the sales team");
  assert.equal(resume.experience[0].bullets.length, 3);
  assert.ok(!resume.skills.includes("Snowflake"));
  assert.equal(resume.basics.summary, master.basics.summary);
  assert.equal(resume.basics.name, "Ada Obi");
  assert.ok(warnings.length >= 5);
});

test("rule-based tailoring puts relevant skills first and fits one page", () => {
  const r = tailorWithRules(master, settings, job);
  assert.equal(r.skills[0], "Python");
  assert.ok(r.skills.includes("Kubernetes"), "familiar skill the job asks for is kept");
  assert.ok(r.skills.indexOf("Kubernetes") > r.skills.indexOf("SQL"), "familiar skill goes after stronger ones");
  assert.ok(estimateLines(r) <= ONE_PAGE_LINES);
  assert.equal(r.experience[0].bullets[0].sourceId, "b1");
});

test("long resumes are trimmed to one page", () => {
  const long: ResumeData = structuredClone(master);
  for (let i = 0; i < 6; i++) {
    long.experience.push({
      id: `x${i}`,
      company: `Company ${i}`,
      title: "Analyst",
      bullets: Array.from({ length: 6 }, (_, j) => ({ id: `x${i}b${j}`, text: `Did a long piece of analysis work number ${j} that took a lot of words to describe properly here` })),
    });
  }
  const r = tailorWithRules(long, { ...settings, tone: "detailed" }, job);
  assert.ok(estimateLines(r) <= ONE_PAGE_LINES, `lines ${estimateLines(r)}`);
  assert.equal(r.experience.length, long.experience.length, "no job is removed");
});

test("missing roles are restored after an AI draft", () => {
  const r = tailorWithRules(master, settings, job);
  const cut = { ...r, experience: r.experience.slice(0, 1) };
  assert.equal(restoreMissingExperience(cut, master).experience.length, 2);
});

test("rule-based cover letter only uses resume facts", () => {
  const letter = coverLetterWithRules(master, settings, job);
  assert.match(letter.paragraphs[0], /Data Engineer role at Paystack/);
  assert.deepEqual(checkCoverLetter(letter.paragraphs, master, settings, job.description), []);
  const bad = checkCoverLetter(["I increased revenue by 80% using Snowflake."], master, settings, job.description);
  assert.equal(bad.length, 2);
});

test("heuristic parser reads sections, roles and bullets", () => {
  const text = `Ada Obi
Data Engineer
ada@example.com | +234 801 234 5678 | linkedin.com/in/adaobi

SUMMARY
Data engineer who builds pipelines.

EXPERIENCE
Data Engineering Intern, Datafied
Jan 2025 - Jun 2025
• Built Airflow pipelines in Python
• Created Power BI dashboards
IT Assistant at Campus IT  2023 - 2024
- Supported staff

EDUCATION
MIVA Open University
BSc Computer Science

SKILLS
Languages: Python, SQL | Tools: Docker, Airflow`;
  const r = parseResumeText(text);
  assert.equal(r.basics.name, "Ada Obi");
  assert.equal(r.basics.headline, "Data Engineer");
  assert.equal(r.basics.email, "ada@example.com");
  assert.equal(r.experience.length, 2);
  assert.equal(r.experience[0].company, "Datafied");
  assert.equal(r.experience[0].start, "Jan 2025");
  assert.equal(r.experience[0].bullets.length, 2);
  assert.equal(r.experience[1].title, "IT Assistant");
  assert.equal(r.experience[1].company, "Campus IT");
  assert.equal(r.experience[1].end, "2024");
  assert.equal(r.education[0].institution, "MIVA Open University");
  assert.ok(r.skills.includes("Python") && r.skills.includes("Docker"));
});
