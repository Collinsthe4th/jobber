/**
 * Community and niche sources: Hacker News "Who is hiring?", We Work Remotely, Working Nomads
 * and Reddit hiring communities. Only posts with a direct application link or email are kept.
 */
import type { NormalizedJob, SourceQuery } from "./types.ts";
import { SourceError } from "./types.ts";
import { fetchJson, fetchText } from "./http.ts";
import { buildJob } from "./build.ts";
import { decodeEntities, extractApplyEmail, extractLinks, htmlToText, pickApplyLink, toIsoDate } from "./text.ts";

/** Turns "jobs [at] acme [dot] com" into a normal address so it can be found. */
export function deobfuscateEmails(text: string): string {
  return text
    .replace(/\s*[[(<{]\s*at\s*[\])>}]\s*/gi, "@")
    .replace(/\s+at\s+(?=[a-z0-9-]+\s*[[(<{]\s*dot\s*[\])>}])/gi, "@")
    .replace(/\s*[[(<{]\s*dot\s*[\])>}]\s*/gi, ".");
}

const ROLE_WORDS = /engineer|developer|designer|manager|analyst|scientist|lead|head|director|architect|product|data|marketing|sales|support|writer|recruiter|ops|devops|sre|qa|intern|specialist|consultant|administrator|accountant/i;

// ---------------------------------------------------------------------------
// Hacker News "Ask HN: Who is hiring?" (official Algolia HN API, no key)
// ---------------------------------------------------------------------------
interface HnItem {
  id: number;
  title?: string;
  text?: string | null;
  author?: string;
  created_at?: string;
  children?: HnItem[];
}

/** Reads one "Company | Role | Location | ..." comment. Exported for tests. */
export function parseHnComment(c: HnItem): NormalizedJob | null {
  if (!c.text || c.author === "whoishiring") return null;
  const html = c.text;
  const plain = deobfuscateEmails(htmlToText(html));
  const firstLine = plain.split("\n")[0].trim();
  const parts = firstLine.split("|").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null; // Not in the standard format, usually a reply or a question.

  const company = parts[0].replace(/\s*\((yc|ycombinator)[^)]*\)/i, "").trim().slice(0, 120);
  const title = (parts.slice(1).find((p) => ROLE_WORDS.test(p) && p.length < 120) ?? "Multiple roles").trim();
  const locationParts = parts.slice(1).filter((p) => p !== title && /remote|onsite|on-site|hybrid|worldwide|anywhere|global|[A-Z][a-z]+,\s*[A-Z]/i.test(p));
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => decodeEntities(m[1]));
  const links = [...new Set([...hrefs, ...extractLinks(plain)])].filter((l) => !/news\.ycombinator\.com/.test(l));
  const applyUrl = pickApplyLink(links) ?? links[0] ?? null;
  const applyEmail = extractApplyEmail(plain);
  if (!applyUrl && !applyEmail) return null;

  return buildJob(
    "hn",
    {
      sourceJobId: String(c.id),
      url: `https://news.ycombinator.com/item?id=${c.id}`,
      applyUrl,
      applyEmail,
      title,
      company,
      companyLogo: null,
      location: locationParts.join(" · ") || null,
      remote: /remote/i.test(firstLine),
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      salaryText: parts.find((p) => /[$€£₦]\s?\d|\d+k\b/i.test(p)) ?? null,
      description: plain,
      tags: [],
      postedAt: toIsoDate(c.created_at),
      expiresAt: null,
    },
    { locations: locationParts.length ? locationParts : [] },
  );
}

async function fetchHn(): Promise<NormalizedJob[]> {
  const search: { hits: { objectID: string; title: string; created_at_i: number }[] } = await fetchJson(
    "Hacker News",
    "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=6",
  );
  const thread = search.hits.find((h) => /who is hiring/i.test(h.title));
  if (!thread) return [];
  // Threads open on the first weekday of each month. Older than ~6 weeks means a new one is missing.
  if (Date.now() / 1000 - thread.created_at_i > 45 * 86_400) return [];
  const item: HnItem = await fetchJson("Hacker News", `https://hn.algolia.com/api/v1/items/${thread.objectID}`, { timeoutMs: 30_000 });
  return (item.children ?? []).map(parseHnComment).filter((j): j is NormalizedJob => j !== null);
}

// ---------------------------------------------------------------------------
// We Work Remotely (public RSS)
// ---------------------------------------------------------------------------
function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  if (!m) return "";
  return m[1].replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "").trim();
}

/** Splits an RSS feed into items. Exported for tests. */
export function parseRssItems(xml: string): Record<string, string>[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(([, item]) => ({
    title: decodeEntities(tag(item, "title")),
    link: tag(item, "link"),
    guid: tag(item, "guid"),
    region: decodeEntities(tag(item, "region")),
    country: decodeEntities(tag(item, "country")),
    category: decodeEntities(tag(item, "category")),
    type: decodeEntities(tag(item, "type")),
    description: tag(item, "description"),
    pubDate: tag(item, "pubDate"),
    expires: tag(item, "expires_at"),
    logo: item.match(/<media:content[^>]*url="([^"]+)"/i)?.[1] ?? "",
  }));
}

async function fetchWwr(q: SourceQuery): Promise<NormalizedJob[]> {
  const xml = await fetchText("We Work Remotely", "https://weworkremotely.com/remote-jobs.rss", { timeoutMs: 30_000 });
  return parseRssItems(xml)
    .slice(0, Math.max(q.limit, 150))
    .map((it) => {
      const [company, ...rest] = it.title.split(":");
      const description = htmlToText(decodeEntities(it.description));
      const applyUrl = pickApplyLink(extractLinks(description)) ?? it.link;
      return buildJob(
        "wwr",
        {
          sourceJobId: it.guid || it.link,
          url: it.link,
          applyUrl,
          title: rest.join(":").trim() || it.title,
          company: company.trim(),
          companyLogo: it.logo || null,
          location: it.region || it.country || null,
          remote: true,
          employmentType: it.type || null,
          salaryMin: null,
          salaryMax: null,
          salaryCurrency: null,
          salaryPeriod: null,
          salaryText: null,
          description,
          tags: [it.category].filter(Boolean),
          postedAt: toIsoDate(it.pubDate),
          expiresAt: toIsoDate(it.expires),
        },
        { locations: [it.region, it.country] },
      );
    });
}

// ---------------------------------------------------------------------------
// Working Nomads (public JSON)
// ---------------------------------------------------------------------------
interface NomadJob {
  url: string;
  title: string;
  description?: string;
  company_name: string;
  category_name?: string;
  tags?: string | string[];
  location?: string;
  pub_date?: string;
}

async function fetchWorkingNomads(q: SourceQuery): Promise<NormalizedJob[]> {
  const data: NomadJob[] = await fetchJson("Working Nomads", "https://www.workingnomads.com/api/exposed_jobs/", { timeoutMs: 30_000 });
  return data.slice(0, Math.max(q.limit, 150)).map((j) =>
    buildJob(
      "workingnomads",
      {
        sourceJobId: j.url,
        url: j.url,
        applyUrl: j.url,
        title: j.title,
        company: j.company_name,
        companyLogo: null,
        location: j.location ?? null,
        remote: true,
        employmentType: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryPeriod: null,
        salaryText: null,
        description: htmlToText(j.description),
        tags: [...(Array.isArray(j.tags) ? j.tags : (j.tags ?? "").split(",")), j.category_name ?? ""],
        postedAt: toIsoDate(j.pub_date),
        expiresAt: null,
      },
      { locations: [j.location] },
    ),
  );
}

// ---------------------------------------------------------------------------
// Reddit hiring communities (official Data API, app-only OAuth)
// ---------------------------------------------------------------------------
export const REDDIT_SUBREDDITS = ["forhire", "remotejs", "jobbit", "RemoteJobs", "hiring", "techjobs", "WorkOnline", "remotework"];

interface RedditPost {
  id: string;
  title: string;
  selftext?: string;
  url?: string;
  permalink: string;
  author: string;
  subreddit: string;
  link_flair_text?: string | null;
  created_utc: number;
  is_self: boolean;
}

export function redditConfigured() {
  return !!(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET);
}

const redditUserAgent = () => `web:jobber:v1.0 (by /u/${process.env.REDDIT_USERNAME || "jobber_app"})`;

/** Reads one hiring post. Returns null for "for hire" posts and posts without a way to apply. Exported for tests. */
export function parseRedditPost(p: RedditPost): NormalizedJob | null {
  const flair = (p.link_flair_text ?? "").toLowerCase();
  const isHiring = /\[\s*hiring\s*\]/i.test(p.title) || flair.includes("hiring");
  if (!isHiring || /\[\s*for hire\s*\]/i.test(p.title) || flair.includes("for hire")) return null;

  const body = deobfuscateEmails(htmlToText(decodeEntities(p.selftext ?? "")));
  const links = [...(!p.is_self && p.url ? [p.url] : []), ...extractLinks(body)].filter((l) => !/reddit\.com|redd\.it|imgur\.com/i.test(l));
  const applyUrl = pickApplyLink(links) ?? links[0] ?? null;
  const applyEmail = extractApplyEmail(body);
  if (!applyUrl && !applyEmail) return null; // "DM me" posts have no direct way to apply.

  const cleanTitle = p.title.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
  const company = cleanTitle.match(/\b(?:at|@)\s+([A-Z][\w&.\- ]{1,40})/)?.[1]?.trim() ?? `u/${p.author}`;
  const where = p.title.match(/\(([^)]*(remote|onsite|hybrid|worldwide|anywhere|us|uk|eu|europe|africa|nigeria)[^)]*)\)/i)?.[1] ?? null;

  return buildJob(
    "reddit",
    {
      sourceJobId: p.id,
      url: `https://www.reddit.com${p.permalink}`,
      applyUrl,
      applyEmail,
      title: cleanTitle.slice(0, 160) || "Hiring post",
      company,
      companyLogo: null,
      location: where,
      remote: /remote|anywhere|worldwide/i.test(`${p.title} ${body.slice(0, 500)}`),
      employmentType: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryPeriod: null,
      salaryText: cleanTitle.match(/[$€£₦]\s?[\d,.]+(?:\s?[-–]\s?[$€£₦]?\s?[\d,.]+)?\s*(?:\/\s?\w+|per \w+)?/)?.[0] ?? null,
      description: body,
      tags: [`r/${p.subreddit}`],
      postedAt: toIsoDate(p.created_utc),
      expiresAt: null,
    },
    { locations: [where] },
  );
}

async function fetchReddit(): Promise<NormalizedJob[]> {
  if (!redditConfigured()) throw new SourceError("Reddit", "Reddit is not set up yet (add REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET)");
  const auth = Buffer.from(`${process.env.REDDIT_CLIENT_ID}:${process.env.REDDIT_CLIENT_SECRET}`).toString("base64");
  const tokenRes = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded", "User-Agent": redditUserAgent() },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(15_000),
  });
  if (!tokenRes.ok) throw new SourceError("Reddit", `Reddit refused the API keys (HTTP ${tokenRes.status})`, tokenRes.status);
  const { access_token } = (await tokenRes.json()) as { access_token: string };

  const data: { data?: { children?: { data: RedditPost }[] } } = await fetchJson(
    "Reddit",
    `https://oauth.reddit.com/r/${REDDIT_SUBREDDITS.join("+")}/new?limit=100&raw_json=1`,
    { headers: { Authorization: `Bearer ${access_token}`, "User-Agent": redditUserAgent() } },
  );
  return (data.data?.children ?? []).map((c) => parseRedditPost(c.data)).filter((j): j is NormalizedJob => j !== null);
}

export const COMMUNITY_SOURCES = {
  hn: { name: "Hacker News", homepage: "https://news.ycombinator.com", fetch: (_q: SourceQuery) => fetchHn() },
  wwr: { name: "We Work Remotely", homepage: "https://weworkremotely.com", fetch: fetchWwr },
  workingnomads: { name: "Working Nomads", homepage: "https://www.workingnomads.com", fetch: fetchWorkingNomads },
  reddit: { name: "Reddit", homepage: "https://www.reddit.com", fetch: (_q: SourceQuery) => fetchReddit() },
} as const;
