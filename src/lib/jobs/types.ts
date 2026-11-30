export type Eligibility = "nigeria" | "global" | "africa" | "emea" | "restricted" | "unknown";

export const ELIGIBILITY_LABELS: Record<Eligibility, string> = {
  nigeria: "Nigeria",
  global: "Worldwide",
  africa: "Africa",
  emea: "EMEA",
  restricted: "Restricted",
  unknown: "Unclear",
};

export type SourceId =
  | "himalayas"
  | "jobicy"
  | "remotive"
  | "remoteok"
  | "arbeitnow"
  | "greenhouse"
  | "lever"
  | "ashby"
  | "hn"
  | "wwr"
  | "workingnomads"
  | "reddit"
  | "url";

/** A job listing after it has been mapped from a source's own format. */
export interface NormalizedJob {
  source: SourceId;
  sourceJobId: string | null;
  url: string;
  applyUrl: string | null;
  title: string;
  company: string;
  companyLogo: string | null;
  location: string | null;
  remote: boolean;
  eligibility: Eligibility;
  eligibilityNote: string | null;
  employmentType: string | null;
  seniority: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: string | null;
  salaryText: string | null;
  /** Plain text, already converted from HTML. */
  description: string;
  tags: string[];
  postedAt: string | null;
  expiresAt: string | null;
  /** An email address the posting asks applications to be sent to, if any. */
  applyEmail?: string | null;
}

export interface SourceQuery {
  keywords: string[];
  postedWithinDays: number;
  /** Rough cap on how many listings to pull from one source. */
  limit: number;
}

export interface CompanyBoard {
  ats: "greenhouse" | "lever" | "ashby";
  slug: string;
}

export class SourceError extends Error {
  readonly source: string;
  readonly status: number | null;
  readonly blocked: boolean;
  constructor(source: string, message: string, status: number | null = null) {
    super(message);
    this.name = "SourceError";
    this.source = source;
    this.status = status;
    // 401, 403 and 429 usually mean the site is refusing automated access or rate limiting us.
    this.blocked = status === 401 || status === 403 || status === 429;
  }
}
