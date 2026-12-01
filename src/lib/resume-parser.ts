import { BadRequestError } from "@/lib/errors";
import {
  type AllowedResumeMimeType,
  DOCX_MIME_TYPE,
  type ExtractedResumeSkill,
  MAX_RESUME_FILE_SIZE_BYTES,
  PDF_MIME_TYPE,
  type SkillSectionSource,
} from "@/lib/resume-types";
import { COMPILED_SKILLS, skillMatchesText } from "@/lib/skills-dictionary";

export {
  type AllowedResumeMimeType,
  DOCX_MIME_TYPE,
  type ExtractedResumeSkill,
  MAX_RESUME_FILE_SIZE_BYTES,
  PDF_MIME_TYPE,
  type SkillSectionSource,
};

export interface ParsedResumeResult {
  parsedText: string;
  skills: ExtractedResumeSkill[];
  estimatedYears: number | null;
  detectedRoles: string[];
  wordCount: number;
}

export interface ValidatedResumeFile {
  mimeType: AllowedResumeMimeType;
  extension: "pdf" | "docx";
}

const PDF_MAGIC_BYTES = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const DOCX_MAGIC_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // PK\x03\x04

const SECTION_PRIORITY: Record<SkillSectionSource, number> = {
  experience: 3,
  skills_section: 2,
  general: 1,
};

const ROLE_PATTERNS: Array<{ canonical: string; patterns: RegExp[] }> = [
  {
    canonical: "Staff Software Engineer",
    patterns: [/\bstaff\s+(?:software\s+)?engineer\b/i, /\bprincipal\s+(?:software\s+)?engineer\b/i],
  },
  {
    canonical: "Senior Software Engineer",
    patterns: [/\bsenior\s+software\s+(?:engineer|developer)\b/i, /\bsde[\s-]*(?:ii|iii|2|3)\b/i],
  },
  {
    canonical: "Software Engineer",
    patterns: [/\bsoftware\s+(?:engineer|developer)\b/i, /\bsde(?:\b|[\s-]*1|\s*i\b)/i],
  },
  {
    canonical: "Backend Engineer",
    patterns: [/\bback[\s-]?end\s+(?:engineer|developer)\b/i],
  },
  {
    canonical: "Frontend Engineer",
    patterns: [/\bfront[\s-]?end\s+(?:engineer|developer)\b/i],
  },
  {
    canonical: "Full Stack Engineer",
    patterns: [/\bfull[\s-]?stack\s+(?:engineer|developer)\b/i],
  },
  {
    canonical: "Data Engineer",
    patterns: [/\bdata\s+engineer\b/i],
  },
  {
    canonical: "DevOps Engineer",
    patterns: [/\bdevops\s+engineer\b/i],
  },
  {
    canonical: "Site Reliability Engineer",
    patterns: [/\bsite\s+reliability\s+engineer\b/i, /\bsre\b/i],
  },
  {
    canonical: "Platform Engineer",
    patterns: [/\bplatform\s+engineer\b/i],
  },
  {
    canonical: "Cloud Engineer",
    patterns: [/\bcloud\s+(?:engineer|architect)\b/i],
  },
  {
    canonical: "Machine Learning Engineer",
    patterns: [/\bmachine\s+learning\s+engineer\b/i, /\bml\s+engineer\b/i],
  },
  {
    canonical: "AI Engineer",
    patterns: [/\bai\s+engineer\b/i, /\bgenerative\s+ai\s+engineer\b/i],
  },
  {
    canonical: "Data Scientist",
    patterns: [/\bdata\s+scientist\b/i],
  },
  {
    canonical: "Mobile Engineer",
    patterns: [
      /\bmobile\s+(?:engineer|developer)\b/i,
      /\bandroid\s+(?:engineer|developer)\b/i,
      /\bios\s+(?:engineer|developer)\b/i,
    ],
  },
  {
    canonical: "QA Engineer",
    patterns: [/\bqa\s+(?:engineer|automation\s+engineer)\b/i, /\bsdet\b/i],
  },
  {
    canonical: "Security Engineer",
    patterns: [/\bsecurity\s+engineer\b/i],
  },
  {
    canonical: "Tech Lead",
    patterns: [/\btech(?:nical)?\s+lead\b/i],
  },
  {
    canonical: "Engineering Manager",
    patterns: [/\bengineering\s+manager\b/i],
  },
];

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

/** Validate file size, declared MIME type, filename extension, and magic bytes. */
export function validateResumeFile(
  buffer: Buffer,
  mimeType: string,
  fileName?: string,
): ValidatedResumeFile {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError("Uploaded resume file is empty.");
  }

  if (buffer.length > MAX_RESUME_FILE_SIZE_BYTES) {
    throw new BadRequestError("Resume file exceeds the 4 MB maximum upload size.");
  }

  const normalizedMime = mimeType.trim().toLowerCase();
  const normalizedName = (fileName ?? "").trim().toLowerCase();

  if (normalizedMime === PDF_MIME_TYPE) {
    if (normalizedName && normalizedName.includes(".") && !normalizedName.endsWith(".pdf")) {
      throw new BadRequestError("File extension does not match PDF MIME type.");
    }
    if (buffer.length < PDF_MAGIC_BYTES.length || !buffer.subarray(0, 5).equals(PDF_MAGIC_BYTES)) {
      throw new BadRequestError("Invalid PDF file: magic bytes (%PDF-) verification failed.");
    }
    return { mimeType: PDF_MIME_TYPE, extension: "pdf" };
  }

  if (normalizedMime === DOCX_MIME_TYPE) {
    if (normalizedName && normalizedName.includes(".") && !normalizedName.endsWith(".docx")) {
      throw new BadRequestError("File extension does not match DOCX MIME type.");
    }
    if (buffer.length < DOCX_MAGIC_BYTES.length || !buffer.subarray(0, 4).equals(DOCX_MAGIC_BYTES)) {
      throw new BadRequestError("Invalid DOCX file: magic bytes (PK) verification failed.");
    }
    return { mimeType: DOCX_MIME_TYPE, extension: "docx" };
  }

  throw new BadRequestError("Unsupported file format. Please upload a PDF or DOCX resume.");
}

/** Normalize extracted plain text while preserving line structure for section detection. */
export function normalizeResumeText(rawText: string): string {
  return rawText
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function classifySectionHeading(line: string): SkillSectionSource | "education" | null {
  const cleaned = line
    .replace(/^[\-*•·#]+\s*/, "")
    .replace(/[:\-–—\s]+$/, "")
    .trim();

  if (!cleaned || cleaned.length > 55 || /[,.;]/.test(cleaned)) {
    return null;
  }

  if (
    /^(?:(?:work|professional|industry|relevant)\s+)?experience$|^employment(?:\s+history)?$|^work\s+history$|^career\s+history$/i.test(
      cleaned,
    )
  ) {
    return "experience";
  }

  if (
    /^(?:(?:technical|core|key)\s+)?skills$|^core\s+competencies$|^tech(?:nical)?\s+stack$|^technologies$|^tools\s*(?:&|and)\s*technologies$|^programming\s+languages$/i.test(
      cleaned,
    )
  ) {
    return "skills_section";
  }

  if (/^education(?:al)?(?:\s+background)?$|^academics?$/i.test(cleaned)) {
    return "education";
  }

  if (
    /^(?:professional\s+)?summary$|^profile$|^about(?:\s+me)?$|^projects?$|^personal\s+projects$|^certifications?$|^awards?$|^publications?$|^achievements?$/i.test(
      cleaned,
    )
  ) {
    return "general";
  }

  return null;
}

function parseMonthYear(rawMonth: string | undefined, rawYear: string): number {
  const year = Number(rawYear);
  let month = 0;
  if (rawMonth) {
    const trimmed = rawMonth.trim().toLowerCase();
    if (/^\d{1,2}$/.test(trimmed)) {
      month = Math.min(11, Math.max(0, Number(trimmed) - 1));
    } else if (trimmed in MONTH_MAP) {
      month = MONTH_MAP[trimmed];
    }
  }
  return year * 12 + month;
}

/**
 * Estimate total years of professional experience deterministically from
 * explicit year mentions and non-education employment date ranges.
 */
export function estimateExperienceYears(
  text: string,
  referenceDate: Date = new Date(),
): number | null {
  let explicitMaxYears = 0;
  const explicitPatterns = [
    /\b(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[a-z/+&-]+){0,3}\s+experience\b/gi,
    /\bexperience\s*(?:of|:)?\s*(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b/gi,
    /\b(\d{1,2}(?:\.\d)?)\+\s*(?:years?|yrs?)\b/gi,
  ];

  for (const pattern of explicitPatterns) {
    for (const match of text.matchAll(pattern)) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value > 0 && value <= 45) {
        explicitMaxYears = Math.max(explicitMaxYears, value);
      }
    }
  }

  // Split into non-education lines for date range calculation so degree dates don't inflate work years
  const lines = text.split("\n");
  let inEducation = false;
  const candidateLines: string[] = [];
  for (const line of lines) {
    const heading = classifySectionHeading(line);
    if (heading === "education") {
      inEducation = true;
      continue;
    }
    if (heading !== null) {
      inEducation = false;
    }
    if (!inEducation) {
      candidateLines.push(line);
    }
  }

  const candidateText = candidateLines.join("\n");
  const currentMonths = referenceDate.getUTCFullYear() * 12 + referenceDate.getUTCMonth();

  const dateRangePattern =
    /(?:(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\d{1,2})\s*[/-]?\s*)?((?:19|20)\d{2})\s*(?:-|–|—|to)\s*(?:(present|current|now|till\s*date)|(?:(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\d{1,2})\s*[/-]?\s*)?((?:19|20)\d{2}))/gi;

  const intervals: Array<[number, number]> = [];
  for (const match of candidateText.matchAll(dateRangePattern)) {
    const startMonth = match[1];
    const startYear = match[2];
    const isPresent = match[3];
    const endMonth = match[4];
    const endYear = match[5];
    if (!startYear) continue;

    const startMonths = parseMonthYear(startMonth, startYear);
    let endMonths: number;
    if (isPresent) {
      endMonths = currentMonths;
    } else if (endYear) {
      // When only years are provided (e.g., 2020 - 2022), count through end of endYear if no month given
      endMonths = endMonth
        ? parseMonthYear(endMonth, endYear) + 1
        : Number(endYear) * 12;
    } else {
      continue;
    }

    if (endMonths > startMonths && endMonths - startMonths <= 45 * 12) {
      intervals.push([startMonths, Math.min(endMonths, currentMonths + 1)]);
    }
  }

  let rangeYears = 0;
  if (intervals.length > 0) {
    intervals.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const [start, end] = intervals[i];
      const prev = merged[merged.length - 1];
      if (start <= prev[1]) {
        prev[1] = Math.max(prev[1], end);
      } else {
        merged.push([start, end]);
      }
    }

    const totalMonths = merged.reduce((sum, [start, end]) => sum + (end - start), 0);
    rangeYears = Math.round((totalMonths / 12) * 10) / 10;
  }

  const best = Math.max(explicitMaxYears, rangeYears);
  return best > 0 ? Math.round(best * 10) / 10 : null;
}

/** Deterministically detect canonical IT roles mentioned in resume text. */
export function detectRolesFromText(text: string): string[] {
  const detected: string[] = [];
  for (const role of ROLE_PATTERNS) {
    if (role.patterns.some((pattern) => pattern.test(text))) {
      detected.push(role.canonical);
    }
  }
  return detected;
}

/** Analyze normalized resume text into canonical skills with section context, years, roles, and word count. */
export function analyzeResumeText(
  rawText: string,
  referenceDate: Date = new Date(),
): ParsedResumeResult {
  const parsedText = normalizeResumeText(rawText);
  const lines = parsedText.split("\n");

  const sectionBuckets: Record<SkillSectionSource, string[]> = {
    experience: [],
    skills_section: [],
    general: [],
  };

  let currentSection: SkillSectionSource = "general";
  for (const line of lines) {
    const heading = classifySectionHeading(line);
    if (heading === "education") {
      currentSection = "general";
      continue;
    }
    if (heading !== null) {
      currentSection = heading;
      continue;
    }
    sectionBuckets[currentSection].push(line);
  }

  const experienceText = sectionBuckets.experience.join("\n");
  const skillsSectionText = sectionBuckets.skills_section.join("\n");
  const generalText = sectionBuckets.general.join("\n");

  const skillsMap = new Map<string, ExtractedResumeSkill>();
  const orderedSources: Array<[SkillSectionSource, string]> = [
    ["experience", experienceText],
    ["skills_section", skillsSectionText],
    ["general", generalText],
  ];

  for (const [source, bucketText] of orderedSources) {
    if (!bucketText) continue;
    for (const skill of COMPILED_SKILLS) {
      if (!skillMatchesText(skill, bucketText)) continue;
      const existing = skillsMap.get(skill.name);
      if (!existing || SECTION_PRIORITY[source] > SECTION_PRIORITY[existing.source]) {
        skillsMap.set(skill.name, { name: skill.name, source });
      }
    }
  }

  const wordCount = parsedText ? parsedText.split(/\s+/).filter(Boolean).length : 0;

  return {
    parsedText,
    skills: Array.from(skillsMap.values()),
    estimatedYears: estimateExperienceYears(parsedText, referenceDate),
    detectedRoles: detectRolesFromText(parsedText),
    wordCount,
  };
}

/** Extract plain text from a validated PDF or DOCX buffer. */
export async function extractTextFromResumeBuffer(
  buffer: Buffer,
  mimeType: AllowedResumeMimeType,
): Promise<string> {
  if (mimeType === PDF_MIME_TYPE) {
    try {
      const { extractText } = await import("unpdf");
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      const rawText = Array.isArray(result.text) ? result.text.join("\n") : (result.text ?? "");
      const normalized = normalizeResumeText(rawText);
      if (!normalized) {
        throw new BadRequestError(
          "No readable text was found in this PDF. Please upload a text-based PDF or DOCX.",
        );
      }
      return normalized;
    } catch (error) {
      if (error instanceof BadRequestError) throw error;
      throw new BadRequestError("Unable to parse the uploaded PDF file.");
    }
  }

  try {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    const normalized = normalizeResumeText(result.value ?? "");
    if (!normalized) {
      throw new BadRequestError(
        "No readable text was found in this DOCX file. Please upload a non-empty resume.",
      );
    }
    return normalized;
  } catch (error) {
    if (error instanceof BadRequestError) throw error;
    throw new BadRequestError("Unable to parse the uploaded DOCX file.");
  }
}

/** Validate, extract text, and parse skills/experience/roles from a resume buffer. */
export async function parseResumeBuffer(
  buffer: Buffer,
  mimeType: string,
  fileName?: string,
): Promise<ParsedResumeResult & ValidatedResumeFile> {
  const validated = validateResumeFile(buffer, mimeType, fileName);
  const text = await extractTextFromResumeBuffer(buffer, validated.mimeType);
  const parsed = analyzeResumeText(text);
  return {
    ...validated,
    ...parsed,
  };
}
