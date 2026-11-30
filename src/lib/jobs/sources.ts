/**
 * Adapters for public remote job feeds. Every source here publishes a free JSON API meant
 * for reuse, on the condition that listings link back to the original post. We never
 * scrape sites that forbid it (LinkedIn, Indeed, Glassdoor).
 */
import type { NormalizedJob, SourceQuery } from "./types.ts";
import { fetchJson } from "./http.ts";
import { buildJob, salaryText } from "./build.ts";
import { htmlToText, toIsoDate, toNumber } from "./text.ts";
import { COMMUNITY_SOURCES } from "./communitySources.ts";

export interface SourceInfo {
  id: "himalayas" | "jobicy" | "remotive" | "remoteok" | "arbeitnow" | "hn" | "wwr" | "workingnomads" | "reddit";
  name: string;
  homepage: string;
  /** Shown next to every listing from this source, as the source's terms ask. */
  attribution: string;
  fetch: (q: SourceQuery) => Promise<NormalizedJob[]>;
}

// ---------------------------------------------------------------------------
// Himalayas: https://himalayas.app/api
// ---------------------------------------------------------------------------
interface HimalayasJob {
  title: string;
  excerpt?: string;
  companyName: string;
  companyLogo?: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  currency?: string | null;
  seniority?: string[] | string | null;
  locationRestrictions?: string[];
  timezoneRestrictions?: number[];
  categories?: string[];
  description?: string;
  pubDate?: number;
  expiryDate?: number;
  applicationLink: string;
  guid: string;
}

async function fetchHimalayas(q: SourceQuery): Promise<NormalizedJob[]> {
  const out: NormalizedJob[] = [];
  let cursor: string | null = null;
  // The API returns 20 jobs a page. Stop early once listings are older than the search window.
  const oldest = Date.now() / 1000 - q.postedWithinDays * 86_400;
  for (let page = 0; page < Math.ceil(q.limit / 20); page++) {
    const url = new URL("https://himalayas.app/jobs/api");
    url.searchParams.set("limit", "20");
    if (cursor) url.searchParams.set("cursor", cursor);
    const data: { jobs?: HimalayasJob[]; nextCursor?: string | null } = await fetchJson("Himalayas", url.toString());
    const jobs = data.jobs ?? [];
    for (const j of jobs) {
      const seniority = Array.isArray(j.seniority) ? j.seniority[0] : j.seniority;
      out.push(
        buildJob(
          "himalayas",
          {
            sourceJobId: j.guid,
            url: j.applicationLink || j.guid,
            applyUrl: j.applicationLink || null,
            title: j.title,
            company: j.companyName,
            companyLogo: j.companyLogo ?? null,
            location: (j.locationRestrictions ?? []).join(", ") || "Worldwide",
            remote: true,
            employmentType: j.employmentType ?? null,
            seniority: seniority ?? null,
            salaryMin: toNumber(j.minSalary),
            salaryMax: toNumber(j.maxSalary),
            salaryCurrency: j.currency ?? null,
            salaryPeriod: j.salaryPeriod ?? null,
            salaryText: salaryText(toNumber(j.minSalary), toNumber(j.maxSalary), j.currency ?? null, j.salaryPeriod ?? null),
            description: htmlToText(j.description ?? j.excerpt),
            tags: j.categories ?? [],
            postedAt: toIsoDate(j.pubDate),
            expiresAt: toIsoDate(j.expiryDate),
          },
          {
            locations: j.locationRestrictions ?? [],
            emptyMeansWorldwide: true,
            timezoneOffsets: j.timezoneRestrictions ?? null,
          },
        ),
      );
    }
    cursor = data.nextCursor ?? null;
    const lastPub = jobs.at(-1)?.pubDate ?? 0;
    if (!cursor || jobs.length === 0 || lastPub < oldest) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Jobicy: https://jobicy.com/jobs-rss-feed
// ---------------------------------------------------------------------------
interface JobicyJob {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  companyLogo?: string;
  jobIndustry?: string[] | string;
  jobType?: string[] | string;
  jobGeo?: string;
  jobLevel?: string;
  jobExcerpt?: string;
  jobDescription?: string;
  pubDate?: string;
  annualSalaryMin?: number | string;
  annualSalaryMax?: number | string;
  salaryCurrency?: string;
}

const asArray = (v: string[] | string | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

async function fetchJobicy(q: SourceQuery): Promise<NormalizedJob[]> {
  const url = new URL("https://jobicy.com/api/v2/remote-jobs");
  url.searchParams.set("count", String(Math.min(q.limit, 100)));
  // Jobicy filters by one tag at a time, so use the first keyword and filter the rest locally.
  if (q.keywords[0]) url.searchParams.set("tag", q.keywords[0]);
  const data: { jobs?: JobicyJob[] } = await fetchJson("Jobicy", url.toString());
  return (data.jobs ?? []).map((j) => {
    const min = toNumber(j.annualSalaryMin);
    const max = toNumber(j.annualSalaryMax);
    return buildJob(
      "jobicy",
      {
        sourceJobId: String(j.id),
        url: j.url,
        applyUrl: j.url,
        title: decodeTitle(j.jobTitle),
        company: j.companyName,
        companyLogo: j.companyLogo ?? null,
        location: j.jobGeo ?? null,
        remote: true,
        employmentType: asArray(j.jobType).join(", ") || null,
        seniority: j.jobLevel ?? null,
        salaryMin: min,
        salaryMax: max,
        salaryCurrency: j.salaryCurrency ?? null,
        salaryPeriod: min || max ? "annual" : null,
        salaryText: salaryText(min, max, j.salaryCurrency ?? null, min || max ? "annual" : null),
        description: htmlToText(j.jobDescription ?? j.jobExcerpt),
        tags: asArray(j.jobIndustry).map(htmlToText),
        postedAt: toIsoDate(j.pubDate),
        expiresAt: null,
      },
      { locations: [j.jobGeo] },
    );
  });
}

const decodeTitle = (t: string) => htmlToText(t) || t;

// ---------------------------------------------------------------------------
// Remotive: https://remotive.com/api-documentation
// Their terms ask for a link back and no more than a few requests a day, so results are cached.
// ---------------------------------------------------------------------------
interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  company_logo?: string;
  category?: string;
  tags?: string[];
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

async function fetchRemotive(q: SourceQuery): Promise<NormalizedJob[]> {
  const url = new URL("https://remotive.com/api/remote-jobs");
  if (q.keywords[0]) url.searchParams.set("search", q.keywords[0]);
  url.searchParams.set("limit", String(Math.min(q.limit, 200)));
  const data: { jobs?: RemotiveJob[] } = await fetchJson("Remotive", url.toString());
  return (data.jobs ?? []).map((j) =>
    buildJob(
      "remotive",
      {
        sourceJobId: String(j.id),
        url: j.url,
        applyUrl: j.url,
        title: j.title,
        company: j.company_name,
        companyLogo: j.company_logo ?? null,
        location: j.candidate_required_location ?? null,
        remote: true,
        employmentType: j.job_type?.replace(/_/g, " ") ?? null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        salaryText: j.salary?.trim() || null,
        description: htmlToText(j.description),
        tags: [...(j.tags ?? []), ...(j.category ? [j.category] : [])],
        postedAt: toIsoDate(j.publication_date),
        expiresAt: null,
      },
      { locations: [j.candidate_required_location] },
    ),
  );
}

// ---------------------------------------------------------------------------
// Remote OK: https://remoteok.com/api (first array item is their legal notice)
// ---------------------------------------------------------------------------
interface RemoteOkJob {
  id?: string;
  slug?: string;
  epoch?: number;
  date?: string;
  company?: string;
  company_logo?: string;
  position?: string;
  tags?: string[];
  description?: string;
  location?: string;
  salary_min?: number;
  salary_max?: number;
  apply_url?: string;
  url?: string;
  legal?: string;
}

async function fetchRemoteOk(q: SourceQuery): Promise<NormalizedJob[]> {
  const url = new URL("https://remoteok.com/api");
  if (q.keywords[0]) url.searchParams.set("tag", q.keywords[0].toLowerCase().replace(/\s+/g, "-"));
  const data: RemoteOkJob[] = await fetchJson("Remote OK", url.toString());
  return data
    .filter((j) => !j.legal && j.position && j.company)
    .slice(0, q.limit)
    .map((j) => {
      const min = toNumber(j.salary_min);
      const max = toNumber(j.salary_max);
      return buildJob(
        "remoteok",
        {
          sourceJobId: j.id ?? j.slug ?? null,
          url: j.url ?? `https://remoteok.com/remote-jobs/${j.slug}`,
          applyUrl: j.apply_url ?? j.url ?? null,
          title: j.position!,
          company: j.company!,
          companyLogo: j.company_logo || null,
          location: j.location || null,
          remote: true,
          employmentType: null,
          salaryMin: min,
          salaryMax: max,
          salaryCurrency: min || max ? "USD" : null,
          salaryPeriod: min || max ? "annual" : null,
          salaryText: salaryText(min, max, min || max ? "USD" : null, min || max ? "annual" : null),
          description: htmlToText(j.description),
          tags: j.tags ?? [],
          postedAt: toIsoDate(j.date ?? j.epoch),
          expiresAt: null,
        },
        { locations: [j.location] },
      );
    });
}

// ---------------------------------------------------------------------------
// Arbeitnow: https://www.arbeitnow.com/blog/job-board-api (mostly Europe, remote only kept)
// ---------------------------------------------------------------------------
interface ArbeitnowJob {
  slug: string;
  company_name: string;
  title: string;
  description?: string;
  remote?: boolean;
  url: string;
  tags?: string[];
  job_types?: string[];
  location?: string;
  created_at?: number;
}

async function fetchArbeitnow(q: SourceQuery): Promise<NormalizedJob[]> {
  const out: NormalizedJob[] = [];
  for (let page = 1; page <= Math.min(3, Math.ceil(q.limit / 100)); page++) {
    const data: { data?: ArbeitnowJob[]; links?: { next?: string | null } } = await fetchJson(
      "Arbeitnow",
      `https://www.arbeitnow.com/api/job-board-api?page=${page}`,
    );
    for (const j of data.data ?? []) {
      if (!j.remote) continue;
      out.push(
        buildJob(
          "arbeitnow",
          {
            sourceJobId: j.slug,
            url: j.url,
            applyUrl: j.url,
            title: j.title,
            company: j.company_name,
            companyLogo: null,
            location: j.location ?? null,
            remote: true,
            employmentType: j.job_types?.join(", ") || null,
            salaryMin: null,
            salaryMax: null,
            salaryCurrency: null,
            salaryPeriod: null,
            salaryText: null,
            description: htmlToText(j.description),
            tags: j.tags ?? [],
            postedAt: toIsoDate(j.created_at),
            expiresAt: null,
          },
          // A remote job with a city listed is usually remote within that country only.
          { locations: [j.location] },
        ),
      );
    }
    if (!data.links?.next) break;
  }
  return out;
}

export const SOURCES: SourceInfo[] = [
  { id: "himalayas", name: "Himalayas", homepage: "https://himalayas.app", attribution: "Listing from Himalayas", fetch: fetchHimalayas },
  { id: "jobicy", name: "Jobicy", homepage: "https://jobicy.com", attribution: "Listing from Jobicy", fetch: fetchJobicy },
  { id: "remotive", name: "Remotive", homepage: "https://remotive.com", attribution: "Listing from Remotive", fetch: fetchRemotive },
  { id: "remoteok", name: "Remote OK", homepage: "https://remoteok.com", attribution: "Listing from Remote OK", fetch: fetchRemoteOk },
  { id: "arbeitnow", name: "Arbeitnow", homepage: "https://www.arbeitnow.com", attribution: "Listing from Arbeitnow", fetch: fetchArbeitnow },
  ...(Object.entries(COMMUNITY_SOURCES) as [keyof typeof COMMUNITY_SOURCES, (typeof COMMUNITY_SOURCES)[keyof typeof COMMUNITY_SOURCES]][]).map(
    ([id, s]) => ({ id, name: s.name, homepage: s.homepage, attribution: `Listing from ${s.name}`, fetch: s.fetch }),
  ),
];

/**
 * Company job boards of employers that hire in Nigeria, used by the home feed.
 * A board that moves or closes is reported as a failed source and skipped.
 */
export const NIGERIA_BOARDS: { ats: "greenhouse" | "lever" | "ashby"; slug: string }[] = [
  { ats: "greenhouse", slug: "moniepoint" },
  { ats: "greenhouse", slug: "paystack" },
  { ats: "greenhouse", slug: "paystackmfb" },
  { ats: "greenhouse", slug: "alxafrica" },
  { ats: "greenhouse", slug: "newglobesandbox" },
  { ats: "greenhouse", slug: "pawapay" },
  { ats: "greenhouse", slug: "clickatell18" },
  { ats: "lever", slug: "jobgether" },
];

export const SOURCE_BY_ID = Object.fromEntries(SOURCES.map((s) => [s.id, s])) as Record<SourceInfo["id"], SourceInfo>;
