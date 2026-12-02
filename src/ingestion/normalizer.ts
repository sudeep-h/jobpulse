import { createHash } from "node:crypto";
import { extractSkillsFromText } from "@/ingestion/skills";
import {
  normalizedJobInputSchema,
  type NormalizedEmploymentType,
  type NormalizedJobInput,
  type NormalizedWorkMode,
  type RawATSJob,
} from "@/ingestion/types";

interface CityRule {
  patterns: RegExp[];
  city: string;
  state: string;
  country: string;
}

const INDIAN_CITY_RULES: CityRule[] = [
  {
    patterns: [/\bbengaluru\b/i, /\bbangalore\b/i],
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
  },
  {
    patterns: [/\bhyderabad\b/i],
    city: "Hyderabad",
    state: "Telangana",
    country: "India",
  },
  {
    patterns: [/\bpune\b/i],
    city: "Pune",
    state: "Maharashtra",
    country: "India",
  },
  {
    patterns: [/\bnavi mumbai\b/i, /\bmumbai\b/i, /\bthane\b/i],
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
  },
  {
    patterns: [/\bgurugram\b/i, /\bgurgaon\b/i],
    city: "Gurugram",
    state: "Haryana",
    country: "India",
  },
  {
    patterns: [/\bgreater noida\b/i, /\bnoida\b/i],
    city: "Noida",
    state: "Uttar Pradesh",
    country: "India",
  },
  {
    patterns: [/\bchennai\b/i, /\bmadras\b/i],
    city: "Chennai",
    state: "Tamil Nadu",
    country: "India",
  },
  {
    patterns: [/\bnew delhi\b/i, /\bdelhi\s*ncr\b/i, /\bdelhi\b/i],
    city: "New Delhi",
    state: "Delhi",
    country: "India",
  },
  {
    patterns: [/\bkolkata\b/i, /\bcalcutta\b/i],
    city: "Kolkata",
    state: "West Bengal",
    country: "India",
  },
  {
    patterns: [/\bahmedabad\b/i],
    city: "Ahmedabad",
    state: "Gujarat",
    country: "India",
  },
  {
    patterns: [/\bkochi\b/i, /\bcochin\b/i],
    city: "Kochi",
    state: "Kerala",
    country: "India",
  },
  {
    patterns: [/\bjaipur\b/i],
    city: "Jaipur",
    state: "Rajasthan",
    country: "India",
  },
  {
    patterns: [/\bindore\b/i],
    city: "Indore",
    state: "Madhya Pradesh",
    country: "India",
  },
  {
    patterns: [/\bchandigarh\b/i],
    city: "Chandigarh",
    state: "Chandigarh",
    country: "India",
  },
];

const COUNTRY_RULES: Array<{ pattern: RegExp; country: string }> = [
  { pattern: /\bindia\b/i, country: "India" },
  {
    pattern: /(?:\b(?:united states|usa|u\.s\.a\.|u\.s\.)\b|(?<![a-z])US(?![a-z]))/,
    country: "United States",
  },
  {
    pattern:
      /\b(california|new york|san francisco|seattle|austin|boston|chicago|texas|washington|massachusetts|colorado)\b/i,
    country: "United States",
  },
  { pattern: /\b(united kingdom|uk|u\.k\.|london|england)\b/i, country: "United Kingdom" },
  { pattern: /\b(canada|toronto|vancouver|montreal|ottawa)\b/i, country: "Canada" },
  { pattern: /\b(germany|berlin|munich|frankfurt|hamburg)\b/i, country: "Germany" },
  { pattern: /\bsingapore\b/i, country: "Singapore" },
  { pattern: /\b(australia|sydney|melbourne)\b/i, country: "Australia" },
  { pattern: /\b(ireland|dublin)\b/i, country: "Ireland" },
  { pattern: /\b(netherlands|amsterdam)\b/i, country: "Netherlands" },
  { pattern: /\b(france|paris)\b/i, country: "France" },
  { pattern: /\b(japan|tokyo)\b/i, country: "Japan" },
  { pattern: /\b(brazil|sao paulo|são paulo)\b/i, country: "Brazil" },
  { pattern: /\b(emea|europe)\b/i, country: "EMEA" },
  { pattern: /\b(apac|asia)\b/i, country: "APAC" },
];

/** Normalize work mode deterministically without fabricating absent metadata. */
export function normalizeWorkMode(raw: RawATSJob): NormalizedWorkMode {
  const workplace = raw.workplaceTypeRaw?.toLowerCase().trim() ?? "";
  if (workplace.includes("hybrid")) return "HYBRID";
  if (workplace.includes("remote")) return "REMOTE";
  if (workplace.includes("onsite") || workplace.includes("on-site") || workplace.includes("in-office")) {
    return "ONSITE";
  }

  if (raw.isRemoteHint === true) {
    return "REMOTE";
  }

  const locationCombined = [raw.location, ...(raw.secondaryLocations ?? [])].join(" ").toLowerCase();
  if (locationCombined.includes("hybrid")) return "HYBRID";
  if (/\b(remote|work from home|wfh|distributed|anywhere)\b/i.test(locationCombined)) {
    return "REMOTE";
  }
  if (/\b(on-site|onsite|in-office|in office)\b/i.test(locationCombined)) {
    return "ONSITE";
  }

  if (/\b(remote)\b/i.test(raw.title)) {
    return "REMOTE";
  }
  if (/\b(hybrid)\b/i.test(raw.title)) {
    return "HYBRID";
  }

  return "UNKNOWN";
}

/** Normalize employment commitment string into Prisma EmploymentType enum values. */
export function normalizeEmploymentType(
  rawType?: string | null,
  title?: string,
): NormalizedEmploymentType {
  const value = (rawType ?? "").toLowerCase().trim();
  const titleLower = (title ?? "").toLowerCase();

  if (value.includes("intern") || /\bintern(ship)?\b/i.test(titleLower)) {
    return "INTERNSHIP";
  }
  if (value.includes("full")) return "FULL_TIME";
  if (value.includes("part")) return "PART_TIME";
  if (value.includes("contract") || value.includes("temp")) return "CONTRACT";
  if (value.includes("freelance")) return "FREELANCE";

  return "UNSPECIFIED";
}

/** Normalize location strings with India-first city canonicalization. */
export function normalizeLocation(
  locationRaw: string,
  secondaryLocations: string[] = [],
): { city: string | null; state: string | null; country: string } {
  const candidates = [locationRaw, ...secondaryLocations].filter(Boolean);

  for (const candidate of candidates) {
    for (const rule of INDIAN_CITY_RULES) {
      if (rule.patterns.some((pattern) => pattern.test(candidate))) {
        return {
          city: rule.city,
          state: rule.state,
          country: rule.country,
        };
      }
    }
  }

  const combined = candidates.join(" | ");
  for (const rule of COUNTRY_RULES) {
    if (rule.pattern.test(combined)) {
      const firstSegment = locationRaw.split(",")[0]?.trim() ?? "";
      const looksLikeRemoteLabel = /^(remote|anywhere|global|unspecified)/i.test(firstSegment);
      return {
        city: looksLikeRemoteLabel || !firstSegment || firstSegment.toLowerCase() === rule.country.toLowerCase()
          ? null
          : firstSegment,
        state: null,
        country: rule.country,
      };
    }
  }

  if (/\b(remote|global|worldwide|anywhere)\b/i.test(combined)) {
    return { city: null, state: null, country: "Global" };
  }

  return { city: null, state: null, country: "Unknown" };
}

/**
 * Conservatively extract experience range in years only when explicitly stated
 * in job title or description. Returns nulls if not stated.
 */
export function extractExperienceYears(
  title: string,
  descriptionText: string,
): { minYears: number | null; maxYears: number | null } {
  const text = `${title}\n${descriptionText}`;

  const rangeMatch = text.match(
    /\b(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)?\b/i,
  );
  if (rangeMatch) {
    const min = Number.parseInt(rangeMatch[1], 10);
    const max = Number.parseInt(rangeMatch[2], 10);
    if (min >= 0 && max >= min && max <= 30) {
      return { minYears: min, maxYears: max };
    }
  }

  const plusMatch = text.match(
    /\b(\d{1,2})\s*\+\s*(?:years?|yrs?)\s+(?:of\s+)?(?:[\w\s,/]{0,30})?experience\b/i,
  );
  if (plusMatch) {
    const min = Number.parseInt(plusMatch[1], 10);
    if (min >= 0 && min <= 30) {
      return { minYears: min, maxYears: null };
    }
  }

  return { minYears: null, maxYears: null };
}

export function normalizeTitleText(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Secondary normalized deduplication fingerprint:
 * (company_id, lower(title), lower(location))
 */
export function buildJobFingerprint(companyId: string, title: string, locationRaw: string): string {
  const normalizedTitle = normalizeTitleText(title);
  const normalizedLocation = locationRaw.trim().toLowerCase().replace(/\s+/g, " ");
  return `${companyId}::${normalizedTitle}::${normalizedLocation}`;
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/**
 * Deterministic SHA-256 content hash over normalized whitespace-trimmed job fields.
 * Supports both concise `{ title, normalizedLocation, description }` and full normalized payloads.
 */
export function computeJobContentHash(input: {
  title: string;
  normalizedLocation?: string;
  locationRaw?: string;
  workMode?: string;
  employmentType?: string;
  description?: string;
  descriptionText?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
}): string {
  const normalizedTitle = normalizeWhitespace(input.title);
  const normalizedLocation = normalizeWhitespace(
    input.normalizedLocation ?? input.locationRaw ?? "",
  );
  const normalizedDescription = normalizeWhitespace(
    input.description ?? input.descriptionText ?? "",
  );

  if (
    input.workMode === undefined &&
    input.employmentType === undefined &&
    input.salaryMin === undefined &&
    input.salaryMax === undefined &&
    input.salaryCurrency === undefined
  ) {
    return createHash("sha256")
      .update(
        JSON.stringify([
          normalizedTitle,
          normalizedLocation,
          normalizedDescription,
        ]),
      )
      .digest("hex");
  }

  return createHash("sha256")
    .update(
      JSON.stringify([
        normalizedTitle,
        normalizedLocation,
        input.workMode ?? "",
        input.employmentType ?? "",
        normalizedDescription,
        input.salaryMin ?? null,
        input.salaryMax ?? null,
        input.salaryCurrency ?? null,
      ]),
    )
    .digest("hex");
}

/** Normalize a RawATSJob into a validated canonical NormalizedJobInput. */
export function normalizeRawJob(raw: RawATSJob, companyId: string): NormalizedJobInput {
  const title = raw.title.trim();
  const locationRaw = raw.location.trim() || "Unspecified";
  const workMode = normalizeWorkMode(raw);
  const employmentType = normalizeEmploymentType(raw.employmentTypeRaw, title);
  const { city, state, country } = normalizeLocation(locationRaw, raw.secondaryLocations);
  const { minYears, maxYears } = extractExperienceYears(title, raw.descriptionText);
  const skills = extractSkillsFromText(title, raw.descriptionText);

  const salaryMin = raw.salaryMin ?? null;
  const salaryMax = raw.salaryMax ?? null;
  const salaryCurrency = raw.salaryCurrency ?? null;
  const salaryInterval = raw.salaryInterval ?? null;
  const isInr = salaryCurrency === "INR";

  const contentHash = computeJobContentHash({
    title,
    locationRaw,
    workMode,
    employmentType,
    descriptionText: raw.descriptionText,
    salaryMin,
    salaryMax,
    salaryCurrency,
  });

  return normalizedJobInputSchema.parse({
    externalId: raw.externalJobId.trim(),
    fingerprint: buildJobFingerprint(companyId, title, locationRaw),
    title,
    normalizedTitle: normalizeTitleText(title),
    department: raw.department ?? null,
    team: raw.team ?? null,
    office: raw.office ?? null,
    locationRaw,
    city,
    state,
    country,
    workMode,
    employmentType,
    experienceMinYears: minYears,
    experienceMaxYears: maxYears,
    salaryMin,
    salaryMax,
    salaryMinInr: isInr ? salaryMin : null,
    salaryMaxInr: isInr ? salaryMax : null,
    salaryCurrency,
    salaryInterval,
    jobUrl: raw.jobUrl,
    applyUrl: raw.applyUrl,
    descriptionText: raw.descriptionText,
    publishedAt: raw.publishedAt ?? null,
    contentHash,
    skills,
  });
}
