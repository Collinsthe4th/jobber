/**
 * Reads a forwarded job email and works out what it means for the application. Pure functions,
 * so they run without AI. The AI is only asked when these rules are unsure.
 */
import { normalizeCompany, normalizeTitle } from "../jobs/fingerprint.ts";

export type Category = "acknowledged" | "interview" | "rejected" | "offer" | "other";

const RULES: { category: Exclude<Category, "other">; patterns: RegExp[] }[] = [
  {
    category: "offer",
    patterns: [/\boffer letter\b/i, /\bpleased to (extend|offer)\b/i, /\bwe('d| would) like to offer you\b/i, /\bjob offer\b/i, /\bformal offer\b/i],
  },
  {
    category: "rejected",
    patterns: [
      /\bunfortunately\b/i,
      /\bregret to inform\b/i,
      /\bnot (be )?(moving|move) forward\b/i,
      /\b(decided|chosen) to (move|proceed|go) (forward )?with (other|another)\b/i,
      /\bother candidates\b/i,
      /\bposition has (been|now been) filled\b/i,
      /\bwill not be (progressing|proceeding)\b/i,
      /\bno longer (under consideration|considering)\b/i,
      /\bnot (been )?selected\b/i,
      /\bdecided to pursue\b/i,
    ],
  },
  {
    category: "interview",
    patterns: [
      /\binterview\b/i,
      /\bschedule (a|some|your) (time|call|chat|conversation)\b/i,
      /\byour availability\b/i,
      /\bbook a (time|slot)\b/i,
      /calendly\.com|cal\.com|goodtime\.io/i,
      /\bnext (step|round)s?\b/i,
      /\bphone screen\b/i,
      /\b(technical|take[- ]home|coding) (assessment|challenge|test|exercise)\b/i,
    ],
  },
  {
    category: "acknowledged",
    patterns: [
      /\b(received|receipt of) your application\b/i,
      /\bthank(s| you) for (applying|your application|your interest)\b/i,
      /\bapplication (has been |was )?(received|submitted)\b/i,
      /\bwe('ve| have) received\b/i,
    ],
  },
];

// Stronger signals win when an email matches more than one group, for example a rejection
// that mentions "after your interview".
const PRIORITY: Exclude<Category, "other">[] = ["offer", "rejected", "interview", "acknowledged"];

export interface Classification {
  category: Category;
  confidence: number;
  /** True when the rules are unsure and the AI should be asked. */
  unsure: boolean;
}

export function classifyEmail(subject: string, text: string): Classification {
  const hay = `${subject}\n${text.slice(0, 6000)}`;
  const hits = new Map<Category, number>();
  for (const rule of RULES) {
    const n = rule.patterns.filter((re) => re.test(hay)).length;
    if (n) hits.set(rule.category, n);
  }
  if (hits.size === 0) return { category: "other", confidence: 0.3, unsure: true };
  // "If you are shortlisted we will invite you to an interview" is an acknowledgement, not an
  // invitation. So when the only interview signal is the bare word next to an acknowledgement, drop it.
  if (hits.has("acknowledged") && hits.get("interview") === 1 && /\binterview\b/i.test(hay)) {
    const conditional = /\b(if|should|once|when)\b[^.]{0,80}\binterview/i.test(hay);
    const onlyWord = RULES.find((r) => r.category === "interview")!.patterns.slice(1).every((re) => !re.test(hay));
    if (conditional || onlyWord) hits.delete("interview");
  }
  const category = PRIORITY.find((c) => hits.has(c))!;
  const strength = hits.get(category)!;
  // Several groups at once (say interview and rejection words) lowers confidence.
  const conflict = hits.size > 1 && !(hits.size === 2 && hits.has("acknowledged"));
  const confidence = Math.min(0.95, 0.55 + strength * 0.15 - (conflict ? 0.2 : 0));
  return { category, confidence: Math.round(confidence * 100) / 100, unsure: confidence < 0.6 };
}

export interface CandidateJob {
  userJobId: string;
  company: string;
  title: string;
  status: string;
  updatedAt: string;
}

export interface EmailForMatching {
  fromAddress: string;
  fromName: string;
  subject: string;
  text: string;
}

/**
 * Finds which tracked job an email is about. Company name in the sender or subject counts most,
 * then the company in the sender's domain, then the job title.
 */
export function matchJob(email: EmailForMatching, jobs: CandidateJob[]): { job: CandidateJob; score: number } | null {
  const pad = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const header = pad(`${email.fromName} ${email.subject}`);
  const body = pad(email.text.slice(0, 4000));
  const domain = (email.fromAddress.split("@")[1] ?? "").toLowerCase();

  let best: { job: CandidateJob; score: number } | null = null;
  for (const job of jobs) {
    const company = normalizeCompany(job.company);
    if (!company || company.length < 2) continue;
    let score = 0;
    if (header.includes(` ${company} `)) score += 3;
    else if (body.includes(` ${company} `)) score += 1;
    const squashed = company.replace(/\s+/g, "");
    if (squashed.length >= 3 && domain.includes(squashed)) score += 3;
    const title = normalizeTitle(job.title);
    if (title && (header.includes(` ${title} `) || body.includes(` ${title} `))) score += 2;
    // Prefer jobs the user has actually applied to when two jobs at one company tie.
    const active = ["applied", "interviewing"].includes(job.status) ? 0.5 : 0;
    const total = score + active;
    if (score >= 3 && (!best || total > best.score || (total === best.score && job.updatedAt > best.job.updatedAt))) {
      best = { job, score: total };
    }
  }
  return best;
}

const ORDER = ["new", "saved", "tailored", "applied", "interviewing", "offer", "rejected", "archived"];

/** The status an email should move a job to, or null when it should stay as it is. */
export function nextStatus(current: string, category: Category): string | null {
  const at = ORDER.indexOf(current);
  switch (category) {
    case "acknowledged":
      return at < ORDER.indexOf("applied") ? "applied" : null;
    case "interview":
      return at < ORDER.indexOf("interviewing") ? "interviewing" : null;
    case "offer":
      return current === "offer" ? null : "offer";
    case "rejected":
      return current === "rejected" || current === "offer" ? null : "rejected";
    default:
      return null;
  }
}

export interface GmailVerification {
  code: string | null;
  link: string | null;
}

/** Gmail sends a confirmation email to a new forwarding address. This pulls out its code and link. */
export function parseGmailVerification(fromAddress: string, subject: string, text: string): GmailVerification | null {
  const fromGoogle = /forwarding-noreply@google\.com$/i.test(fromAddress.trim());
  if (!fromGoogle && !/gmail forwarding confirmation/i.test(subject)) return null;
  const code = text.match(/confirmation code[:\s]+(\d{6,12})/i)?.[1] ?? subject.match(/#(\d{6,12})/)?.[1] ?? null;
  const link = text.match(/https:\/\/(?:mail-settings\.google\.com|mail\.google\.com)\/mail\/[^\s"'<>)]+/i)?.[0] ?? null;
  return { code, link };
}
