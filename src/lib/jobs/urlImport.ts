/**
 * Imports a single job from a link the user pastes. Most career sites (and every major ATS)
 * embed the job as schema.org JobPosting JSON-LD for Google Jobs, so we read that first.
 * This is one request made on the user's behalf, not crawling.
 */
import type { NormalizedJob } from "./types.ts";
import { SourceError } from "./types.ts";
import { fetchText } from "./http.ts";
import { buildJob, salaryText } from "./build.ts";
import { decodeEntities, htmlToText, toIsoDate, toNumber } from "./text.ts";

type Json = Record<string, unknown>;

function findJobPosting(node: unknown): Json | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findJobPosting(n);
      if (hit) return hit;
    }
    return null;
  }
  const obj = node as Json;
  const type = obj["@type"];
  if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return obj;
  if (obj["@graph"]) return findJobPosting(obj["@graph"]);
  return null;
}

export function extractJsonLdJobPosting(html: string): Json | null {
  const blocks = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, raw] of blocks) {
    try {
      const hit = findJobPosting(JSON.parse(raw.trim()));
      if (hit) return hit;
    } catch {
      // Some sites ship broken JSON-LD. Skip it and keep looking.
    }
  }
  return null;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

function placeName(loc: unknown): string | null {
  if (!loc || typeof loc !== "object") return str(loc);
  const l = loc as Json;
  const addr = (l.address ?? l) as Json;
  if (typeof addr === "string") return addr;
  const country = addr.addressCountry;
  const countryName = typeof country === "object" && country ? str((country as Json).name) : str(country);
  return [str(addr.addressLocality), str(addr.addressRegion), countryName ?? str(l.name)].filter(Boolean).join(", ") || null;
}

export function jobFromJsonLd(posting: Json, pageUrl: string): NormalizedJob {
  const org = posting.hiringOrganization as Json | string | undefined;
  const company = typeof org === "string" ? org : str(org?.name) ?? new URL(pageUrl).hostname.replace(/^www\./, "");
  const logo = typeof org === "object" ? str(org?.logo) : null;

  const jobLocations = ([] as unknown[]).concat(posting.jobLocation ?? []).map(placeName).filter((x): x is string => !!x);
  const applicantLocations = ([] as unknown[])
    .concat(posting.applicantLocationRequirements ?? [])
    .map(placeName)
    .filter((x): x is string => !!x);
  const remote = posting.jobLocationType === "TELECOMMUTE" || applicantLocations.length > 0;
  const eligibilityLocations = applicantLocations.length ? applicantLocations : remote ? [] : jobLocations;

  const salary = posting.baseSalary as Json | undefined;
  const value = (salary?.value ?? {}) as Json;
  const min = toNumber(value.minValue ?? value.value);
  const max = toNumber(value.maxValue);
  const currency = str(salary?.currency);
  const period = str(value.unitText)?.toLowerCase() ?? null;

  const employmentType = ([] as unknown[]).concat(posting.employmentType ?? []).filter((x): x is string => typeof x === "string");

  return buildJob(
    "url",
    {
      sourceJobId: str((posting.identifier as Json | undefined)?.value) ?? null,
      url: str(posting.url) ?? pageUrl,
      applyUrl: str(posting.url) ?? pageUrl,
      title: decodeEntities(str(posting.title) ?? "Untitled role"),
      company: decodeEntities(company),
      companyLogo: logo,
      location: (applicantLocations.length ? applicantLocations : jobLocations).join("; ") || (remote ? "Remote" : null),
      remote,
      employmentType: employmentType.join(", ").replace(/_/g, " ").toLowerCase() || null,
      salaryMin: min,
      salaryMax: max,
      salaryCurrency: currency,
      salaryPeriod: period,
      salaryText: salaryText(min, max, currency, period),
      description: htmlToText(str(posting.description)),
      tags: [],
      postedAt: toIsoDate(posting.datePosted),
      expiresAt: toIsoDate(posting.validThrough),
    },
    // A remote JobPosting with no applicant location requirement is open to everyone, per Google's spec.
    { locations: eligibilityLocations, emptyMeansWorldwide: remote },
  );
}

export interface UrlImportResult {
  job: NormalizedJob | null;
  /** Page text, so the AI fallback can extract the job when there is no structured data. */
  pageText: string;
  pageTitle: string | null;
}

export async function importFromUrl(rawUrl: string): Promise<UrlImportResult> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SourceError("link", "That does not look like a valid link");
  }
  if (!/^https?:$/.test(url.protocol)) throw new SourceError("link", "Only http and https links are supported");
  if (/(^|\.)linkedin\.com$|(^|\.)indeed\.|(^|\.)glassdoor\./i.test(url.hostname)) {
    throw new SourceError(
      "link",
      "This site does not allow automated access. Open the job and copy the description into the manual form instead.",
    );
  }
  const html = await fetchText(url.hostname, url.toString(), { headers: { Accept: "text/html" } });
  const posting = extractJsonLdJobPosting(html);
  const pageTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null;
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  return {
    job: posting ? jobFromJsonLd(posting, url.toString()) : null,
    pageText: htmlToText(body).slice(0, 20_000),
    pageTitle: pageTitle ? decodeEntities(pageTitle) : null,
  };
}
