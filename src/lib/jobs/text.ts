const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  hellip: "...",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: "-",
  middot: "-",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Turns job description HTML into readable plain text with line breaks and bullet points kept. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  let s = html;
  // Some APIs (Greenhouse) send escaped HTML, so decode once before stripping tags.
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    // Some sites (Hacker News) start paragraphs with <p> and never close them.
    .replace(/<p(\s[^>]*)?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/li>/gi, "")
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr|section)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  return s
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .filter((line, i, arr) => line !== "" || (i > 0 && arr[i - 1] !== ""))
    .join("\n")
    .trim();
}

export function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Lowercase, strip punctuation, collapse spaces. Used for matching and fingerprints. */
export function simplify(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9+#.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function toIsoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  let d: Date;
  if (typeof value === "number") {
    // Treat small numbers as Unix seconds and large ones as milliseconds.
    d = new Date(value < 1e12 ? value * 1000 : value);
  } else if (typeof value === "string" && /^\d+$/.test(value)) {
    const n = Number(value);
    d = new Date(n < 1e12 ? n * 1000 : n);
  } else if (typeof value === "string") {
    // "2026-11-28 10:00:00" is not valid ISO in every runtime, so add the T.
    d = new Date(/^\d{4}-\d{2}-\d{2} \d/.test(value) ? value.replace(" ", "T") + "Z" : value);
  } else {
    return null;
  }
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const NOT_FOR_APPLYING = /^(no-?reply|donotreply|privacy|legal|dpo|gdpr|abuse|security|press|media|billing|accounts?)@/i;

/**
 * Finds the address a posting asks applications to go to. Emails near words such as "apply",
 * "CV" or "resume" win, and addresses such as privacy@ or noreply@ are skipped.
 */
export function extractApplyEmail(text: string, applyUrl?: string | null): string | null {
  const mailto = applyUrl?.match(/^mailto:([^?]+)/i)?.[1];
  if (mailto) return decodeURIComponent(mailto).toLowerCase();
  const candidates: { email: string; score: number }[] = [];
  for (const m of text.matchAll(EMAIL_RE)) {
    const email = m[0].replace(/\.$/, "").toLowerCase();
    if (NOT_FOR_APPLYING.test(email) || /example\.(com|org)$/.test(email)) continue;
    const around = text.slice(Math.max(0, (m.index ?? 0) - 120), (m.index ?? 0) + 40).toLowerCase();
    const score = /apply|application|cv|resume|résumé|send|submit|interested|portfolio/.test(around) ? 2 : 0;
    candidates.push({ email, score: score + (/^(jobs|careers|hiring|recruit|hr|talent|apply)/.test(email) ? 1 : 0) });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.score ? candidates[0].email : null;
}

/** All http(s) links in a block of text, in order. */
export function extractLinks(text: string): string[] {
  return [...new Set([...text.matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)].map((m) => m[0].replace(/[.,;:!?]+$/, "")))];
}

/** Link that most likely leads to the application form. */
export function pickApplyLink(links: string[]): string | null {
  const apply = links.find((l) =>
    /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters|breezy\.hr|recruitee|teamtailor|bamboohr|jobvite|personio|workday|careers|\/jobs?\b|\/apply|forms\.gle|docs\.google\.com\/forms|typeform/i.test(l),
  );
  return apply ?? null;
}
