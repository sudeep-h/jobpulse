import { Prisma, type AtsProvider, type JobStatus, type WorkMode } from "@prisma/client";
import { cache } from "react";
import { z } from "zod";
import { ATS_PROVIDERS } from "@/ingestion/types";
import { computeJobPulseSignals, STALE_AGE_HOURS } from "@/lib/intelligence/pulse";
import type { JobPulseDto } from "@/lib/intelligence/types";
import { getPrisma } from "@/lib/prisma";

export const EXPERIENCE_BANDS = ["0-2", "2-5", "5-8", "8+"] as const;
export const DATE_POSTED_WINDOWS = ["24h", "7d", "30d"] as const;
export const FRESHNESS_WINDOWS = ["6h", "24h", "7d"] as const;
export const JOB_SORT_OPTIONS = ["newest", "match", "verified", "company"] as const;

const optionalBooleanParam = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
  }
  return value;
}, z.boolean().optional());

const optionalTrimmedString = (maxLength: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(maxLength).optional(),
  );

export const jobsFilterSchema = z
  .object({
    q: optionalTrimmedString(120),
    location: optionalTrimmedString(80),
    city: optionalTrimmedString(60),
    country: optionalTrimmedString(60),
    workMode: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.enum(["REMOTE", "HYBRID", "ONSITE", "UNKNOWN"]).optional(),
    ),
    provider: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.enum(ATS_PROVIDERS).optional(),
    ),
    skill: optionalTrimmedString(60),
    company: optionalTrimmedString(80),
    experience: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.enum(EXPERIENCE_BANDS).optional(),
    ),
    datePosted: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.enum(DATE_POSTED_WINDOWS).optional(),
    ),
    freshness: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.enum(FRESHNESS_WINDOWS).optional(),
    ),
    hideGhostRisk: optionalBooleanParam,
    hasSalary: optionalBooleanParam,
    sort: z.preprocess(
      (v) => (v === "" || v === undefined ? "newest" : v),
      z.enum(JOB_SORT_OPTIONS),
    ),
    page: z.coerce.number().int().min(1).max(500).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .transform((parsed) => ({
    q: parsed.q,
    location: parsed.location ?? parsed.city,
    country: parsed.country,
    workMode: parsed.workMode,
    provider: parsed.provider,
    skill: parsed.skill,
    company: parsed.company,
    experience: parsed.experience,
    datePosted: parsed.datePosted,
    freshness: parsed.freshness,
    hideGhostRisk: parsed.hideGhostRisk,
    hasSalary: parsed.hasSalary,
    sort: parsed.sort,
    page: parsed.page,
    pageSize: parsed.pageSize ?? parsed.limit ?? 20,
  }));

export type JobsFilterInput = z.infer<typeof jobsFilterSchema>;
export type JobSortOption = (typeof JOB_SORT_OPTIONS)[number];

export interface PublicJobItem {
  id: string;
  title: string;
  companyName: string;
  companySlug: string;
  companyCareersUrl: string | null;
  provider: AtsProvider;
  locationRaw: string;
  city: string | null;
  country: string;
  workMode: WorkMode;
  employmentType: string;
  department: string | null;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
  jobUrl: string;
  applyUrl: string;
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastVerifiedAt: string | null;
  pulse: JobPulseDto;
  skills: string[];
  totalSkillCount: number;
}

export interface JobFacetCounts {
  locations: Array<{ value: string; count: number }>;
  skills: Array<{ value: string; count: number }>;
  companies: Array<{ slug: string; name: string; count: number }>;
  workModes: Array<{ value: WorkMode; count: number }>;
}

export interface PaginatedJobsResult {
  jobs: PublicJobItem[];
  totalCount: number;
  total: number;
  page: number;
  pageSize: number;
  limit: number;
  totalPages: number;
  facets: JobFacetCounts;
}

export interface JobDetailResult {
  id: string;
  title: string;
  department: string | null;
  team: string | null;
  office: string | null;
  locationRaw: string;
  city: string | null;
  state: string | null;
  country: string;
  workMode: WorkMode;
  employmentType: string;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryMinInr: number | null;
  salaryMaxInr: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
  jobUrl: string;
  applyUrl: string;
  descriptionText: string;
  status: JobStatus;
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastVerifiedAt: string | null;
  pulse: JobPulseDto;
  company: {
    id: string;
    name: string;
    slug: string;
    websiteUrl: string | null;
    careersUrl: string | null;
    headquartersCity: string | null;
    indiaHubs: string[];
    industry: string | null;
  };
  source: {
    provider: AtsProvider;
    boardIdentifier: string;
    verificationStatus: string;
    lastSyncedAt: string | null;
  };
  skills: Array<{
    skillName: string;
    normalizedSkill: string;
    category: string | null;
    weight: number;
  }>;
  relatedJobs: PublicJobItem[];
}

export interface DashboardStatsResult {
  totalActiveJobs: number;
  indiaJobs: number;
  remoteJobs: number;
  hybridJobs: number;
  onsiteJobs: number;
  jobsWithSalary: number;
  verifiedBoardsCount: number;
  lastSyncedAt: string | null;
  topCities: Array<{ city: string; count: number }>;
  topSkills: Array<{ skill: string; count: number }>;
  providerBreakdown: Array<{ provider: string; count: number }>;
  topCompanies: Array<{ name: string; slug: string; activeJobs: number }>;
}

/**
 * Build a database-level Prisma `where` filter for active jobs.
 * Searches across title, company name, location, and extracted skills.
 */
export function buildJobsWhereClause(
  filters: Partial<
    Pick<
      JobsFilterInput,
      | "q"
      | "location"
      | "country"
      | "workMode"
      | "provider"
      | "skill"
      | "company"
      | "experience"
      | "datePosted"
      | "freshness"
      | "hideGhostRisk"
      | "hasSalary"
    >
  >,
  now = new Date(),
): Prisma.JobWhereInput {
  const andClauses: Prisma.JobWhereInput[] = [{ status: "ACTIVE" }];

  if (filters.q) {
    const query = filters.q;
    andClauses.push({
      OR: [
        { title: { contains: query, mode: "insensitive" } },
        { locationRaw: { contains: query, mode: "insensitive" } },
        { city: { contains: query, mode: "insensitive" } },
        { country: { contains: query, mode: "insensitive" } },
        { company: { name: { contains: query, mode: "insensitive" } } },
        {
          skills: {
            some: {
              OR: [
                { skillName: { contains: query, mode: "insensitive" } },
                { normalizedSkill: { contains: query.toLowerCase() } },
              ],
            },
          },
        },
      ],
    });
  }

  if (filters.country && filters.country.toLowerCase() !== "all") {
    andClauses.push({ country: { equals: filters.country, mode: "insensitive" } });
  }

  if (filters.location) {
    const loc = filters.location;
    andClauses.push({
      OR: [
        { city: { equals: loc, mode: "insensitive" } },
        { locationRaw: { contains: loc, mode: "insensitive" } },
      ],
    });
  }

  if (filters.workMode) {
    andClauses.push({ workMode: filters.workMode });
  }

  if (filters.provider) {
    andClauses.push({ jobSource: { provider: filters.provider } });
  }

  if (filters.company) {
    andClauses.push({
      company: {
        OR: [{ slug: filters.company }, { id: filters.company }],
      },
    });
  }

  if (filters.skill) {
    andClauses.push({
      skills: {
        some: {
          OR: [
            { normalizedSkill: { equals: filters.skill.toLowerCase() } },
            { skillName: { equals: filters.skill, mode: "insensitive" } },
          ],
        },
      },
    });
  }

  if (filters.experience) {
    const bounds: Record<(typeof EXPERIENCE_BANDS)[number], { min: number; max: number | null }> = {
      "0-2": { min: 0, max: 2 },
      "2-5": { min: 2, max: 5 },
      "5-8": { min: 5, max: 8 },
      "8+": { min: 8, max: null },
    };
    const band = bounds[filters.experience];
    andClauses.push({
      OR: [
        band.max !== null
          ? {
              AND: [
                { experienceMinYears: { lte: band.max } },
                {
                  OR: [
                    { experienceMaxYears: { gte: band.min } },
                    { experienceMaxYears: null },
                  ],
                },
              ],
            }
          : {
              OR: [
                { experienceMinYears: { gte: band.min } },
                { experienceMaxYears: { gte: band.min } },
              ],
            },
      ],
    });
  }

  if (filters.datePosted) {
    const hoursMap: Record<(typeof DATE_POSTED_WINDOWS)[number], number> = {
      "24h": 24,
      "7d": 24 * 7,
      "30d": 24 * 30,
    };
    const cutoff = new Date(now.getTime() - hoursMap[filters.datePosted] * 3_600_000);
    andClauses.push({
      OR: [
        { publishedAt: { gte: cutoff } },
        { AND: [{ publishedAt: null }, { firstSeenAt: { gte: cutoff } }] },
      ],
    });
  }

  if (filters.hasSalary === true) {
    andClauses.push({
      OR: [{ salaryMin: { not: null } }, { salaryMax: { not: null } }],
    });
  }

  if (filters.freshness) {
    const freshnessHoursMap: Record<(typeof FRESHNESS_WINDOWS)[number], number> = {
      "6h": 6,
      "24h": 24,
      "7d": 24 * 7,
    };
    const cutoff = new Date(
      now.getTime() - freshnessHoursMap[filters.freshness] * 3_600_000,
    );
    andClauses.push({ firstSeenAt: { gte: cutoff } });
  }

  if (filters.hideGhostRisk === true) {
    const staleCutoff = new Date(now.getTime() - STALE_AGE_HOURS * 3_600_000);
    andClauses.push({
      repostCount: { lt: 2 },
      NOT: {
        AND: [
          { firstSeenAt: { lt: staleCutoff } },
          { repostCount: { gte: 1 } },
        ],
      },
    });
  }

  return andClauses.length === 1 ? andClauses[0] : { AND: andClauses };
}

/** Build deterministic database-level ordering for job results. */
export function buildJobsOrderBy(sort: JobSortOption): Prisma.JobOrderByWithRelationInput[] {
  switch (sort) {
    case "verified":
      return [
        { lastVerifiedAt: { sort: "desc", nulls: "last" } },
        { lastSeenAt: "desc" },
      ];
    case "company":
      return [
        { company: { name: "asc" } },
        { publishedAt: { sort: "desc", nulls: "last" } },
        { firstSeenAt: "desc" },
      ];
    case "newest":
    case "match":
    default:
      return [
        { publishedAt: { sort: "desc", nulls: "last" } },
        { firstSeenAt: "desc" },
      ];
  }
}

function mapJobRowToPublicItem(row: {
  id: string;
  title: string;
  locationRaw: string;
  city: string | null;
  country: string;
  workMode: WorkMode;
  employmentType: string;
  department: string | null;
  experienceMinYears: number | null;
  experienceMaxYears: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
  jobUrl: string;
  applyUrl: string;
  publishedAt: Date | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  lastVerifiedAt: Date | null;
  repostCount?: number;
  company: { name: string; slug: string; careersUrl: string | null };
  jobSource: { provider: AtsProvider };
  skills: Array<{ skillName: string }>;
  _count?: { skills: number };
}): PublicJobItem {
  return {
    id: row.id,
    title: row.title,
    companyName: row.company.name,
    companySlug: row.company.slug,
    companyCareersUrl: row.company.careersUrl,
    provider: row.jobSource.provider,
    locationRaw: row.locationRaw,
    city: row.city,
    country: row.country,
    workMode: row.workMode,
    employmentType: row.employmentType,
    department: row.department,
    experienceMinYears: row.experienceMinYears,
    experienceMaxYears: row.experienceMaxYears,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    salaryCurrency: row.salaryCurrency,
    salaryInterval: row.salaryInterval,
    jobUrl: row.jobUrl,
    applyUrl: row.applyUrl,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    pulse: computeJobPulseSignals({
      firstSeenAt: row.firstSeenAt,
      repostCount: row.repostCount ?? 0,
    }),
    skills: row.skills.map((s) => s.skillName),
    totalSkillCount: row._count?.skills ?? row.skills.length,
  };
}

/**
 * Explicit description-free select for job list views, facets, and related openings.
 * Prevents pulling heavy TEXT `descriptionText` blobs over Neon egress on list pages.
 */
export const PUBLIC_JOB_LIST_SELECT = {
  id: true,
  title: true,
  locationRaw: true,
  city: true,
  country: true,
  workMode: true,
  employmentType: true,
  department: true,
  experienceMinYears: true,
  experienceMaxYears: true,
  salaryMin: true,
  salaryMax: true,
  salaryCurrency: true,
  salaryInterval: true,
  jobUrl: true,
  applyUrl: true,
  publishedAt: true,
  firstSeenAt: true,
  lastSeenAt: true,
  lastVerifiedAt: true,
  repostCount: true,
  company: { select: { name: true, slug: true, careersUrl: true } },
  jobSource: { select: { provider: true } },
  skills: {
    orderBy: { weight: "desc" as const },
    take: 5,
    select: { skillName: true },
  },
  _count: { select: { skills: true } },
} satisfies Prisma.JobSelect;

/** Query active ingested jobs from PostgreSQL with database-level filtering, sorting, pagination, and facets. */
export async function queryActiveJobs(
  filters: JobsFilterInput,
): Promise<PaginatedJobsResult> {
  const prisma = getPrisma();
  const where = buildJobsWhereClause(filters);
  const orderBy = buildJobsOrderBy(filters.sort);
  const skip = (filters.page - 1) * filters.pageSize;

  const [
    totalCount,
    rows,
    cityFacets,
    skillFacets,
    companyFacets,
    workModeFacets,
  ] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where,
      skip,
      take: filters.pageSize,
      orderBy,
      select: PUBLIC_JOB_LIST_SELECT,
    }),
    prisma.job.groupBy({
      by: ["city"],
      where: { status: "ACTIVE", city: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { city: "desc" } },
      take: 25,
    }),
    prisma.jobSkill.groupBy({
      by: ["skillName"],
      where: { job: { status: "ACTIVE" } },
      _count: { _all: true },
      orderBy: { _count: { skillName: "desc" } },
      take: 30,
    }),
    prisma.company.findMany({
      where: { jobs: { some: { status: "ACTIVE" } } },
      select: {
        slug: true,
        name: true,
        _count: { select: { jobs: { where: { status: "ACTIVE" } } } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.job.groupBy({
      by: ["workMode"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
  ]);

  const jobs = rows.map(mapJobRowToPublicItem);
  const totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize));

  return {
    jobs,
    totalCount,
    total: totalCount,
    page: filters.page,
    pageSize: filters.pageSize,
    limit: filters.pageSize,
    totalPages,
    facets: {
      locations: cityFacets
        .filter((row): row is { city: string; _count: { _all: number } } => Boolean(row.city))
        .map((row) => ({ value: row.city, count: row._count._all })),
      skills: skillFacets.map((row) => ({
        value: row.skillName,
        count: row._count._all,
      })),
      companies: companyFacets.map((c) => ({
        slug: c.slug,
        name: c.name,
        count: c._count.jobs,
      })),
      workModes: workModeFacets.map((w) => ({
        value: w.workMode,
        count: w._count._all,
      })),
    },
  };
}

/** Fetch a single job detail record with company info, source attribution, and related company openings. */
export const getJobDetailById = cache(async (id: string): Promise<JobDetailResult | null> => {
  const prisma = getPrisma();

  const row = await prisma.job.findUnique({
    where: { id },
    include: {
      company: {
        select: {
          id: true,
          name: true,
          slug: true,
          websiteUrl: true,
          careersUrl: true,
          headquartersCity: true,
          indiaHubs: true,
          industry: true,
        },
      },
      jobSource: {
        select: {
          provider: true,
          boardIdentifier: true,
          verificationStatus: true,
          lastSyncedAt: true,
        },
      },
      skills: {
        orderBy: [{ weight: "desc" }, { skillName: "asc" }],
        select: {
          skillName: true,
          normalizedSkill: true,
          category: true,
          weight: true,
        },
      },
    },
  });

  if (!row) {
    return null;
  }

  const relatedRows = await prisma.job.findMany({
    where: {
      companyId: row.companyId,
      status: "ACTIVE",
      id: { not: row.id },
    },
    take: 6,
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { firstSeenAt: "desc" }],
    select: PUBLIC_JOB_LIST_SELECT,
  });

  return {
    id: row.id,
    title: row.title,
    department: row.department,
    team: row.team,
    office: row.office,
    locationRaw: row.locationRaw,
    city: row.city,
    state: row.state,
    country: row.country,
    workMode: row.workMode,
    employmentType: row.employmentType,
    experienceMinYears: row.experienceMinYears,
    experienceMaxYears: row.experienceMaxYears,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    salaryMinInr: row.salaryMinInr,
    salaryMaxInr: row.salaryMaxInr,
    salaryCurrency: row.salaryCurrency,
    salaryInterval: row.salaryInterval,
    jobUrl: row.jobUrl,
    applyUrl: row.applyUrl,
    descriptionText: row.descriptionText,
    status: row.status,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    pulse: computeJobPulseSignals({
      firstSeenAt: row.firstSeenAt,
      repostCount: row.repostCount ?? 0,
    }),
    company: row.company,
    source: {
      provider: row.jobSource.provider,
      boardIdentifier: row.jobSource.boardIdentifier,
      verificationStatus: row.jobSource.verificationStatus,
      lastSyncedAt: row.jobSource.lastSyncedAt ? row.jobSource.lastSyncedAt.toISOString() : null,
    },
    skills: row.skills,
    relatedJobs: relatedRows.map(mapJobRowToPublicItem),
  };
});

/** Query real aggregate dashboard metrics directly from PostgreSQL. */
export async function queryDashboardStats(): Promise<DashboardStatsResult> {
  const prisma = getPrisma();

  const [
    totalActiveJobs,
    indiaJobs,
    workModeGroups,
    jobsWithSalary,
    verifiedBoardsCount,
    latestSource,
    cityGroups,
    skillGroups,
    companyGroups,
    sourceGroups,
  ] = await Promise.all([
    prisma.job.count({ where: { status: "ACTIVE" } }),
    prisma.job.count({ where: { status: "ACTIVE", country: "India" } }),
    prisma.job.groupBy({
      by: ["workMode"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
    prisma.job.count({
      where: {
        status: "ACTIVE",
        OR: [{ salaryMin: { not: null } }, { salaryMax: { not: null } }],
      },
    }),
    prisma.jobSource.count({
      where: { isActive: true, verificationStatus: "VERIFIED" },
    }),
    prisma.jobSource.findFirst({
      where: { lastSyncedAt: { not: null } },
      orderBy: { lastSyncedAt: "desc" },
      select: { lastSyncedAt: true },
    }),
    prisma.job.groupBy({
      by: ["city"],
      where: { status: "ACTIVE", country: "India", city: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { city: "desc" } },
      take: 8,
    }),
    prisma.jobSkill.groupBy({
      by: ["skillName"],
      where: { job: { status: "ACTIVE" } },
      _count: { _all: true },
      orderBy: { _count: { skillName: "desc" } },
      take: 12,
    }),
    prisma.company.findMany({
      where: { isVerified: true },
      select: {
        name: true,
        slug: true,
        _count: {
          select: {
            jobs: { where: { status: "ACTIVE" } },
          },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.jobSource.findMany({
      where: { isActive: true, verificationStatus: "VERIFIED" },
      select: {
        provider: true,
        _count: {
          select: {
            jobs: { where: { status: "ACTIVE" } },
          },
        },
      },
    }),
  ]);

  const modeMap = new Map(workModeGroups.map((g) => [g.workMode, g._count._all]));

  const providerCounts = new Map<string, number>();
  for (const src of sourceGroups) {
    providerCounts.set(
      src.provider,
      (providerCounts.get(src.provider) ?? 0) + src._count.jobs,
    );
  }

  const topCompanies = companyGroups
    .map((c) => ({ name: c.name, slug: c.slug, activeJobs: c._count.jobs }))
    .sort((a, b) => b.activeJobs - a.activeJobs)
    .slice(0, 10);

  return {
    totalActiveJobs,
    indiaJobs,
    remoteJobs: modeMap.get("REMOTE") ?? 0,
    hybridJobs: modeMap.get("HYBRID") ?? 0,
    onsiteJobs: modeMap.get("ONSITE") ?? 0,
    jobsWithSalary,
    verifiedBoardsCount,
    lastSyncedAt: latestSource?.lastSyncedAt ? latestSource.lastSyncedAt.toISOString() : null,
    topCities: cityGroups
      .filter((c): c is { city: string; _count: { _all: number } } => Boolean(c.city))
      .map((c) => ({ city: c.city, count: c._count._all })),
    topSkills: skillGroups.map((s) => ({
      skill: s.skillName,
      count: s._count._all,
    })),
    providerBreakdown: Array.from(providerCounts.entries()).map(([provider, count]) => ({
      provider,
      count,
    })),
    topCompanies,
  };
}
