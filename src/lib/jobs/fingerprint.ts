import { createHash } from "node:crypto";
import { simplify } from "./text.ts";

const COMPANY_SUFFIXES = /\b(inc|llc|ltd|limited|gmbh|corp|corporation|co|plc|sa|bv|ag|technologies|technology|labs)\b/g;
const TITLE_NOISE = /\b(remote|hybrid|full time|part time|contract|m f d|f m d|w m d)\b/g;

export function normalizeCompany(company: string): string {
  return simplify(company).replace(/\./g, " ").replace(COMPANY_SUFFIXES, "").replace(/\s+/g, " ").trim();
}

export function normalizeTitle(title: string): string {
  return simplify(title)
    .replace(/\./g, " ")
    .replace(TITLE_NOISE, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Same company + same title = same job, whichever board it was found on.
 * Location is left out on purpose because boards describe remote locations differently.
 */
export function jobFingerprint(job: { company: string; title: string }): string {
  const key = `${normalizeCompany(job.company)}|${normalizeTitle(job.title)}`;
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}
