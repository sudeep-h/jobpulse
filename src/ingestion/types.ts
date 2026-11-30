import { z } from "zod";

export const ATS_PROVIDERS = ["GREENHOUSE", "LEVER", "ASHBY"] as const;
export type SupportedAtsProvider = (typeof ATS_PROVIDERS)[number];

export const WORK_MODES = ["REMOTE", "HYBRID", "ONSITE", "UNKNOWN"] as const;
export type NormalizedWorkMode = (typeof WORK_MODES)[number];

export const EMPLOYMENT_TYPES = [
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
  "INTERNSHIP",
  "FREELANCE",
  "UNSPECIFIED",
] as const;
export type NormalizedEmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export interface JobSourceConfig {
  id: string;
  companyId: string;
  companyName: string;
  provider: SupportedAtsProvider;
  boardIdentifier: string;
  feedUrl: string;
  careersUrl?: string | null;
}

export interface RawATSJob {
  externalJobId: string;
  title: string;
  location: string;
  secondaryLocations?: string[];
  descriptionText: string;
  descriptionHtml?: string | null;
  jobUrl: string;
  applyUrl: string;
  department?: string | null;
  team?: string | null;
  office?: string | null;
  employmentTypeRaw?: string | null;
  workplaceTypeRaw?: string | null;
  isRemoteHint?: boolean | null;
  publishedAt: Date | null;
  updatedAt?: Date | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryInterval?: string | null;
}

export interface ATSAdapter {
  readonly provider: SupportedAtsProvider;
  fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]>;
}

export const extractedSkillSchema = z.object({
  skillName: z.string().min(1),
  normalizedSkill: z.string().min(1),
  category: z.string().min(1),
  isRequired: z.boolean().default(true),
  weight: z.number().positive().default(1.0),
});

export type ExtractedSkill = z.infer<typeof extractedSkillSchema>;

/** Canonical normalized job schema matching the Prisma `jobs` table. */
export const normalizedJobInputSchema = z.object({
  externalId: z.string().trim().min(1),
  fingerprint: z.string().trim().min(1),
  title: z.string().trim().min(1),
  normalizedTitle: z.string().trim().min(1),
  department: z.string().trim().nullable(),
  team: z.string().trim().nullable(),
  office: z.string().trim().nullable(),
  locationRaw: z.string().trim().min(1),
  city: z.string().trim().nullable(),
  state: z.string().trim().nullable(),
  country: z.string().trim().min(1),
  workMode: z.enum(WORK_MODES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  experienceMinYears: z.number().min(0).max(50).nullable(),
  experienceMaxYears: z.number().min(0).max(50).nullable(),
  salaryMin: z.number().int().nonnegative().nullable(),
  salaryMax: z.number().int().nonnegative().nullable(),
  salaryMinInr: z.number().int().nonnegative().nullable(),
  salaryMaxInr: z.number().int().nonnegative().nullable(),
  salaryCurrency: z.string().trim().min(1).nullable(),
  salaryInterval: z.string().trim().min(1).nullable(),
  jobUrl: z.url(),
  applyUrl: z.url(),
  descriptionText: z.string(),
  publishedAt: z.date().nullable(),
  contentHash: z.string().trim().min(1),
  skills: z.array(extractedSkillSchema),
});

export type NormalizedJobInput = z.infer<typeof normalizedJobInputSchema>;
