/**
 * Public job board APIs of the applicant tracking systems most startups use.
 * These endpoints are published by the ATS vendors so companies can show jobs on their own sites.
 */
import type { CompanyBoard, NormalizedJob } from "./types.ts";
import { fetchJson } from "./http.ts";
import { buildJob, salaryText } from "./build.ts";
import { htmlToText, toIsoDate, toNumber } from "./text.ts";

const isRemoteText = (s: string | null | undefined) => /remote|anywhere|worldwide|distributed/i.test(s ?? "");
const prettyName = (slug: string) => slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// Greenhouse: https://developers.greenhouse.io/job-board.html
interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  updated_at?: string;
  first_published?: string;
  content?: string;
  departments?: { name: string }[];
  company_name?: string;
}

async function fetchGreenhouse(slug: string): Promise<NormalizedJob[]> {
  const path = `/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`;
  let data: { jobs?: GreenhouseJob[] };
  try {
    data = await fetchJson(`Greenhouse (${slug})`, `https://boards-api.greenhouse.io${path}`, { retry: false });
  } catch {
    // Boards hosted on Greenhouse's EU servers are only served from the EU API.
    data = await fetchJson(`Greenhouse (${slug})`, `https://boards-api.eu.greenhouse.io${path}`);
  }
  return (data.jobs ?? []).map((j) => {
    const location = j.location?.name ?? null;
    return buildJob(
      "greenhouse",
      {
        sourceJobId: String(j.id),
        url: j.absolute_url,
        applyUrl: j.absolute_url,
        title: j.title,
        company: j.company_name ?? prettyName(slug),
        companyLogo: null,
        location,
        remote: isRemoteText(location),
        employmentType: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        salaryText: null,
        description: htmlToText(j.content),
        tags: (j.departments ?? []).map((d) => d.name),
        postedAt: toIsoDate(j.first_published ?? j.updated_at),
        expiresAt: null,
      },
      { locations: [location] },
    );
  });
}

// Lever: https://github.com/lever/postings-api
interface LeverJob {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; commitment?: string; team?: string; allLocations?: string[] };
  descriptionPlain?: string;
  description?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
  country?: string;
}

async function fetchLever(slug: string): Promise<NormalizedJob[]> {
  const data: LeverJob[] = await fetchJson(
    `Lever (${slug})`,
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  );
  return data.map((j) => {
    const locations = j.categories?.allLocations?.length ? j.categories.allLocations : [j.categories?.location];
    const lists = (j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`).join("\n\n");
    const description = [j.descriptionPlain ?? htmlToText(j.description), lists, j.additionalPlain].filter(Boolean).join("\n\n");
    const min = toNumber(j.salaryRange?.min);
    const max = toNumber(j.salaryRange?.max);
    return buildJob(
      "lever",
      {
        sourceJobId: j.id,
        url: j.hostedUrl,
        applyUrl: j.applyUrl ?? j.hostedUrl,
        title: j.text,
        company: prettyName(slug),
        companyLogo: null,
        location: locations.filter(Boolean).join(", ") || null,
        remote: j.workplaceType === "remote" || isRemoteText(locations.join(" ")),
        employmentType: j.categories?.commitment ?? null,
        salaryMin: min,
        salaryMax: max,
        salaryCurrency: j.salaryRange?.currency ?? null,
        salaryPeriod: j.salaryRange?.interval ?? null,
        salaryText: salaryText(min, max, j.salaryRange?.currency ?? null, j.salaryRange?.interval ?? null),
        description,
        tags: [j.categories?.team].filter((t): t is string => !!t),
        postedAt: toIsoDate(j.createdAt),
        expiresAt: null,
      },
      { locations },
    );
  });
}

// Ashby: https://developers.ashbyhq.com/docs/public-job-posting-api
interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  secondaryLocations?: { location: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  employmentType?: string;
  department?: string;
  team?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  jobUrl: string;
  applyUrl?: string;
  publishedAt?: string;
  compensation?: { compensationTierSummary?: string; scrapeableCompensationSalarySummary?: string };
}

async function fetchAshby(slug: string): Promise<NormalizedJob[]> {
  const data: { jobs?: AshbyJob[] } = await fetchJson(
    `Ashby (${slug})`,
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  );
  return (data.jobs ?? []).map((j) => {
    const locations = [j.location, ...(j.secondaryLocations ?? []).map((l) => l.location)];
    return buildJob(
      "ashby",
      {
        sourceJobId: j.id,
        url: j.jobUrl,
        applyUrl: j.applyUrl ?? j.jobUrl,
        title: j.title,
        company: prettyName(slug),
        companyLogo: null,
        location: locations.filter(Boolean).join(", ") || null,
        remote: !!j.isRemote || j.workplaceType === "Remote",
        employmentType: j.employmentType ?? null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        salaryText: j.compensation?.scrapeableCompensationSalarySummary ?? j.compensation?.compensationTierSummary ?? null,
        description: j.descriptionPlain ?? htmlToText(j.descriptionHtml),
        tags: [j.department, j.team].filter((t): t is string => !!t),
        postedAt: toIsoDate(j.publishedAt),
        expiresAt: null,
      },
      { locations },
    );
  });
}

export async function fetchCompanyBoard(board: CompanyBoard): Promise<NormalizedJob[]> {
  const slug = board.slug.trim();
  const jobs =
    board.ats === "greenhouse" ? await fetchGreenhouse(slug) : board.ats === "lever" ? await fetchLever(slug) : await fetchAshby(slug);
  // Company boards list office jobs too. Keep remote ones, and office jobs in Nigeria.
  return jobs.filter((j) => j.remote || j.eligibility === "nigeria");
}
