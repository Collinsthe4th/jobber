import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyEligibility } from "../src/lib/jobs/eligibility.ts";
import { htmlToText, toIsoDate } from "../src/lib/jobs/text.ts";
import { jobFingerprint } from "../src/lib/jobs/fingerprint.ts";
import { filterJobs, parseKeywords, detectSeniority } from "../src/lib/jobs/filter.ts";
import { extractJsonLdJobPosting, jobFromJsonLd } from "../src/lib/jobs/urlImport.ts";
import type { NormalizedJob } from "../src/lib/jobs/types.ts";

test("worldwide locations are global", () => {
  assert.equal(classifyEligibility({ locations: ["Worldwide"] }).eligibility, "global");
  assert.equal(classifyEligibility({ locations: ["Anywhere in the World"] }).eligibility, "global");
});

test("Nigeria, Africa and EMEA are detected", () => {
  assert.equal(classifyEligibility({ locations: ["USA, Nigeria"] }).eligibility, "nigeria");
  assert.equal(classifyEligibility({ locations: ["Lagos"] }).eligibility, "nigeria");
  assert.equal(classifyEligibility({ locations: ["Remote - Africa"] }).eligibility, "africa");
  assert.equal(classifyEligibility({ locations: ["West Africa"] }).eligibility, "africa");
  assert.equal(classifyEligibility({ locations: ["EMEA"] }).eligibility, "emea");
});

test("other African countries and regions without Nigeria are restricted", () => {
  assert.equal(classifyEligibility({ locations: ["South Africa"] }).eligibility, "restricted");
  assert.equal(classifyEligibility({ locations: ["Nairobi, Kenya"] }).eligibility, "restricted");
  assert.equal(classifyEligibility({ locations: ["East Africa"] }).eligibility, "restricted");
  assert.equal(classifyEligibility({ locations: ["Africa; South Africa"] }).eligibility, "africa");
});

test("a description can mark a vague job as Nigeria only", () => {
  const r = classifyEligibility({ locations: ["Hybrid"], description: "This role is only available to candidates located in Nigeria." });
  assert.equal(r.eligibility, "nigeria");
});

test("country limited jobs are restricted", () => {
  assert.equal(classifyEligibility({ locations: ["USA"] }).eligibility, "restricted");
  assert.equal(classifyEligibility({ locations: ["Anywhere in the US"] }).eligibility, "restricted");
  assert.equal(classifyEligibility({ locations: ["Europe"] }).eligibility, "restricted");
  assert.equal(classifyEligibility({ locations: ["Remote (UK)"] }).eligibility, "restricted");
});

test("empty Himalayas restrictions mean worldwide, but timezones can still restrict", () => {
  assert.equal(classifyEligibility({ locations: [], emptyMeansWorldwide: true }).eligibility, "global");
  assert.equal(
    classifyEligibility({ locations: [], emptyMeansWorldwide: true, timezoneOffsets: [-8, -7, -5] }).eligibility,
    "restricted",
  );
  assert.equal(
    classifyEligibility({ locations: [], emptyMeansWorldwide: true, timezoneOffsets: [-1, 0, 1, 2] }).eligibility,
    "global",
  );
});

test("description blockers override a worldwide label", () => {
  const r = classifyEligibility({
    locations: ["Worldwide"],
    description: "You must be authorized to work in the United States.",
  });
  assert.equal(r.eligibility, "restricted");
  assert.match(r.note ?? "", /authorized to work/);
});

test("description can open an unclear location", () => {
  const r = classifyEligibility({ locations: ["Remote"], description: "We hire globally and pay in USD." });
  assert.equal(r.eligibility, "global");
});

test("'join us' in a location-free description does not count as US", () => {
  assert.equal(classifyEligibility({ locations: ["Worldwide"], description: "Come join us!" }).eligibility, "global");
});

test("htmlToText keeps bullets and decodes escaped HTML", () => {
  assert.equal(htmlToText("<p>Hello &amp; welcome</p><ul><li>One</li><li>Two</li></ul>"), "Hello & welcome\n\n- One\n- Two");
  assert.equal(htmlToText("&lt;p&gt;Escaped&lt;/p&gt;"), "Escaped");
});

test("toIsoDate handles seconds, milliseconds and space separated dates", () => {
  assert.equal(toIsoDate(1700000000), "2023-11-14T22:13:20.000Z");
  assert.equal(toIsoDate(1700000000000), "2023-11-14T22:13:20.000Z");
  assert.equal(toIsoDate("2026-11-28 10:00:00"), "2026-11-28T10:00:00.000Z");
  assert.equal(toIsoDate("not a date"), null);
});

test("fingerprint ignores company suffixes and title noise", () => {
  assert.equal(
    jobFingerprint({ company: "Acme Inc.", title: "Senior Data Engineer (Remote)" }),
    jobFingerprint({ company: "ACME", title: "Senior Data Engineer - Remote" }),
  );
  assert.notEqual(
    jobFingerprint({ company: "Acme", title: "Data Engineer" }),
    jobFingerprint({ company: "Acme", title: "Data Analyst" }),
  );
});

test("seniority detection", () => {
  assert.equal(detectSeniority("Senior Backend Engineer"), "senior");
  assert.equal(detectSeniority("Junior Data Analyst"), "junior");
  assert.equal(detectSeniority("Staff Engineer"), "lead");
  assert.equal(detectSeniority("Data Engineer"), "mid");
});

const job = (over: Partial<NormalizedJob>): NormalizedJob => ({
  source: "remotive",
  sourceJobId: "1",
  url: "https://example.com/1",
  applyUrl: null,
  title: "Data Engineer",
  company: "Acme",
  companyLogo: null,
  location: "Worldwide",
  remote: true,
  eligibility: "global",
  eligibilityNote: null,
  employmentType: null,
  seniority: "mid",
  salaryMin: null,
  salaryMax: null,
  salaryCurrency: null,
  salaryPeriod: null,
  salaryText: null,
  description: "We use Python and Airflow.",
  tags: [],
  postedAt: new Date().toISOString(),
  expiresAt: null,
  ...over,
});

test("filterJobs applies keywords, eligibility, age and exclusions", () => {
  const now = new Date();
  const jobs = [
    job({ title: "Data Engineer" }),
    job({ title: "Data Engineer", eligibility: "restricted" }),
    job({ title: "Sales Manager", description: "Sell things" }),
    job({ title: "Data Engineer", postedAt: new Date(now.getTime() - 40 * 86_400_000).toISOString() }),
    job({ title: "Senior Data Engineer Intern" }),
  ];
  const { kept, dropped } = filterJobs(jobs, {
    keywords: parseKeywords("data engineer, airflow"),
    excludeKeywords: ["intern"],
    eligibility: ["global", "africa", "emea"],
    postedWithinDays: 14,
    now,
  });
  assert.equal(kept.length, 1);
  assert.ok(dropped.find((d) => d.reason === "too old"));
  assert.ok(dropped.find((d) => d.reason.startsWith("eligibility")));
});

test("JSON-LD JobPosting is read from a page", () => {
  const html = `<html><head><script type="application/ld+json">
  {"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"X"},{
    "@type":"JobPosting","title":"Analytics Engineer","datePosted":"2026-11-20",
    "description":"&lt;p&gt;Build dbt models&lt;/p&gt;","hiringOrganization":{"@type":"Organization","name":"Datafy"},
    "jobLocationType":"TELECOMMUTE",
    "baseSalary":{"@type":"MonetaryAmount","currency":"USD","value":{"minValue":60000,"maxValue":80000,"unitText":"YEAR"}}
  }]}</script></head><body></body></html>`;
  const posting = extractJsonLdJobPosting(html);
  assert.ok(posting);
  const j = jobFromJsonLd(posting, "https://jobs.example.com/1");
  assert.equal(j.title, "Analytics Engineer");
  assert.equal(j.company, "Datafy");
  assert.equal(j.eligibility, "global");
  assert.equal(j.description, "Build dbt models");
  assert.equal(j.salaryText, "USD 60k-80k / year");
});
