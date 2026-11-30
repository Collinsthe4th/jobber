import type { Eligibility } from "./types.ts";
import { simplify } from "./text.ts";

const GLOBAL_TERMS = [
  "worldwide",
  "anywhere",
  "global",
  "globally",
  "international",
  "all countries",
  "any location",
  "any country",
  "work from anywhere",
  "remote first",
];

/** Places in Nigeria. A job here is open to Nigerian applicants, remote or on site. */
const NIGERIA_TERMS = [
  "nigeria",
  "nigerian",
  "nga",
  "lagos",
  "abuja",
  "ikeja",
  "lekki",
  "victoria island",
  "yaba",
  "port harcourt",
  "ibadan",
  "kano",
  "enugu",
  "benin city",
  "abeokuta",
  "uyo",
  "kaduna",
  "jos",
  "owerri",
  "calabar",
];

/** Regions that include Nigeria. */
const AFRICA_TERMS = ["africa", "african", "sub saharan", "west africa", "anglophone africa", "mea", "middle east and africa", "middle east & africa"];

/** Parts of Africa that leave Nigeria out. */
const OTHER_AFRICA_REGIONS = ["east africa", "southern africa", "north africa", "francophone africa", "central africa"];

/** African countries other than Nigeria. Named alone, they mean the job is closed to Nigerian applicants. */
const OTHER_AFRICAN_COUNTRIES = [
  "kenya",
  "nairobi",
  "ghana",
  "accra",
  "south africa",
  "cape town",
  "johannesburg",
  "egypt",
  "cairo",
  "morocco",
  "rwanda",
  "kigali",
  "uganda",
  "kampala",
  "tanzania",
  "ethiopia",
  "senegal",
  "dakar",
  "cameroon",
  "tunisia",
  "zambia",
  "zimbabwe",
  "botswana",
  "mauritius",
  "ivory coast",
  "cote d ivoire",
  "burkina faso",
  "congo",
  "algeria",
  "namibia",
  "malawi",
  "mozambique",
];

const EMEA_TERMS = ["emea", "europe middle east and africa", "europe middle east africa", "europe & africa", "europe and africa"];

/** Places that, when named without Africa, mean the job is closed to applicants based in Africa. */
const RESTRICTED_TERMS = [
  "us",
  "usa",
  "u.s",
  "u.s.",
  "united states",
  "america",
  "north america",
  "canada",
  "uk",
  "united kingdom",
  "england",
  "europe",
  "eu",
  "european union",
  "eea",
  "latam",
  "latin america",
  "south america",
  "apac",
  "asia",
  "india",
  "germany",
  "france",
  "spain",
  "portugal",
  "netherlands",
  "poland",
  "ireland",
  "australia",
  "new zealand",
  "brazil",
  "mexico",
  "argentina",
  "colombia",
  "philippines",
  "singapore",
  "japan",
  "israel",
  "cet",
  "est",
  "pst",
  "americas",
];

/** Phrases in a job description that rule out applicants outside a specific country. */
const DESCRIPTION_BLOCKERS: RegExp[] = [
  /\b(must|need to|required to) (be )?(located|based|reside|living|live) in (the )?(us|u\.s\.?|usa|united states|uk|united kingdom|canada|eu|europe)\b/i,
  /\b(authori[sz]ed|eligible|legally able|right) to work in (the )?(us|u\.s\.?|usa|united states|uk|united kingdom|canada)\b/i,
  /\b(us|u\.s\.) (citizens?|residents?|persons?) only\b/i,
  /\bonly (accepting|considering|open to) (applicants|candidates) (from|in|based in) (the )?(us|usa|united states|uk|canada|europe|eu)\b/i,
  /\b(active )?(security|secret|ts\/sci) clearance\b/i,
  /\bwe (are )?(unable|not able) to (sponsor|hire) (outside|internationally)/i,
];

/** Phrases in a job description that say the role is for people in Nigeria. */
const NIGERIA_DESCRIPTION = /\b(located|based|resident|living|reside) in (lagos|abuja|nigeria)\b|\bcandidates (located )?in nigeria\b|\bopen to (applicants|candidates) (in|from) nigeria\b/i;

/** Phrases in a job description that mean anyone can apply. */
const DESCRIPTION_OPENERS: RegExp[] = [
  /\b(work|hire|hiring|open to candidates|apply) from anywhere( in the world)?\b/i,
  /\banywhere in the world\b/i,
  /\bwe hire (globally|worldwide|internationally)\b/i,
  /\bopen to (candidates|applicants) (worldwide|globally|from any country)\b/i,
  /\bfully remote,? (worldwide|global)\b/i,
];

/** Removes "South Africa", "East Africa" and similar, so only Africa-wide wording is left to match. */
function africaWide(loc: string): string {
  return loc.replace(/\b(south|east|southern|north|central|francophone) africa\b/g, " ");
}

function containsTerm(haystack: string, term: string): boolean {
  const t = simplify(term);
  if (!t) return false;
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(haystack);
}

export interface EligibilityInput {
  /** Location fields from the source, e.g. ["Worldwide"] or ["USA", "Canada"]. */
  locations: (string | null | undefined)[];
  description?: string | null;
  /** Some sources (Himalayas) use an empty restriction list to mean worldwide. */
  emptyMeansWorldwide?: boolean;
  /** UTC offsets the employer accepts, if the source gives them. */
  timezoneOffsets?: number[] | null;
}

export interface EligibilityResult {
  eligibility: Eligibility;
  note: string | null;
}

/** Nigeria is UTC+1. A timezone window within an hour of that is workable. */
const AFRICA_OFFSETS = [0, 1, 2];

export function classifyEligibility(input: EligibilityInput): EligibilityResult {
  const locs = input.locations.filter((l): l is string => !!l && l.trim() !== "");
  const loc = simplify(locs.join(" | "));
  const description = input.description ?? "";

  let result: EligibilityResult;

  if (locs.length === 0 && input.emptyMeansWorldwide) {
    result = { eligibility: "global", note: "No location restriction listed" };
  } else if (!loc) {
    result = { eligibility: "unknown", note: null };
  } else if (NIGERIA_TERMS.some((t) => containsTerm(loc, t))) {
    result = { eligibility: "nigeria", note: `Based in or open to Nigeria: ${locs.join(", ")}` };
  } else if (AFRICA_TERMS.some((t) => containsTerm(africaWide(loc), t))) {
    result = { eligibility: "africa", note: `Open across Africa: ${locs.join(", ")}` };
  } else if (EMEA_TERMS.some((t) => containsTerm(loc, t))) {
    result = { eligibility: "emea", note: `Open to EMEA: ${locs.join(", ")}` };
  } else {
    const hasGlobal = GLOBAL_TERMS.some((t) => containsTerm(loc, t));
    const restrictedHit =
      RESTRICTED_TERMS.find((t) => containsTerm(loc, t)) ??
      OTHER_AFRICAN_COUNTRIES.find((t) => containsTerm(loc, t)) ??
      OTHER_AFRICA_REGIONS.find((t) => containsTerm(loc, t));
    // "Anywhere in the US" contains "anywhere" but is still limited to one country.
    const anywhereInPlace = /\banywhere in (the )?[a-z]/.test(loc) && !/\banywhere in the world\b/.test(loc);
    if (hasGlobal && !restrictedHit && !anywhereInPlace) {
      result = { eligibility: "global", note: null };
    } else if (restrictedHit || anywhereInPlace) {
      result = { eligibility: "restricted", note: `Limited to: ${locs.join(", ")}` };
    } else {
      result = { eligibility: "unknown", note: `Location: ${locs.join(", ")}` };
    }
  }

  // Timezone limits can exclude Africa even when no country is named.
  const offsets = input.timezoneOffsets ?? [];
  if (offsets.length > 0 && !["restricted", "africa", "nigeria"].includes(result.eligibility)) {
    const overlapsAfrica = offsets.some((o) => AFRICA_OFFSETS.includes(Math.round(o)));
    if (!overlapsAfrica) {
      result = { eligibility: "restricted", note: `Timezones limited to UTC ${offsets.join(", ")}` };
    }
  }

  // The description can override a vague or missing location.
  if (description) {
    const blocker = DESCRIPTION_BLOCKERS.map((re) => description.match(re)).find(Boolean);
    if (blocker && (result.eligibility === "global" || result.eligibility === "unknown" || result.eligibility === "emea")) {
      result = { eligibility: "restricted", note: `Description says: "${blocker[0]}"` };
    } else if (result.eligibility !== "nigeria" && result.eligibility !== "restricted" && NIGERIA_DESCRIPTION.test(description)) {
      result = { eligibility: "nigeria", note: "Description says the role is for people in Nigeria" };
    } else if (result.eligibility === "unknown" && DESCRIPTION_OPENERS.some((re) => re.test(description))) {
      result = { eligibility: "global", note: "Description says the role is open worldwide" };
    }
  }

  return result;
}

/** True when a job with this eligibility should be shown to someone who accepts these groups. */
export function isEligible(eligibility: Eligibility, accepted: Eligibility[]): boolean {
  return accepted.includes(eligibility);
}
