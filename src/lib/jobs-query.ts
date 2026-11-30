import { Prisma, type AtsProvider, type WorkMode } from "@prisma/client";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";

export const jobsFilterSchema = z.object({
  q: z.string().trim().max(120).optional(),
  country: z.string().trim().max(60).optional(),
  city: z.string().trim().max(60).optional(),
  workMode: z.enum(["REMOTE", "HYBRID", "ONSITE", "UNKNOWN"]).optional(),
  provider: z.enum(["GREENHOUSE", "LEVER", "ASHBY"]).optional(),
  skill: z.string().trim().max(60).optional(),
  company: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(200).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type JobsFilterInput = z.infer<typeof jobsFilterSchema>;

export interface PublicJobItem {
  id: string;
  title: string;
  companyName: string;
  companySlug: string;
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
  lastSeenAt: string;
  skills: string[];
}

export interface PaginatedJobsResult {
  jobs: PublicJobItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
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

/** Query active ingested jobs from PostgreSQL with filtering and pagination. */
export async function queryActiveJobs(
  filters: JobsFilterInput,
): Promise<PaginatedJobsResult> {
  const prisma = getPrisma();

  const where: Prisma.JobWhereInput = {
    status: "ACTIVE",
  };

  if (filters.q) {
    where.OR = [
      { title: { contains: filters.q, mode: "insensitive" } },
      { descriptionText: { contains: filters.q, mode: "insensitive" } },
      { company: { name: { contains: filters.q, mode: "insensitive" } } },
    ];
  }

  if (filters.country && filters.country.toLowerCase() !== "all") {
    where.country = { equals: filters.country, mode: "insensitive" };
  }

  if (filters.city) {
    where.city = { equals: filters.city, mode: "insensitive" };
  }

  if (filters.workMode) {
    where.workMode = filters.workMode;
  }

  if (filters.provider) {
    where.jobSource = { provider: filters.provider };
  }

  if (filters.company) {
    where.company = { slug: filters.company };
  }

  if (filters.skill) {
    where.skills = {
      some: {
        OR: [
          { normalizedSkill: { equals: filters.skill.toLowerCase() } },
          { skillName: { equals: filters.skill, mode: "insensitive" } },
        ],
      },
    };
  }

  const skip = (filters.page - 1) * filters.limit;

  const [total, rows] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where,
      skip,
      take: filters.limit,
      orderBy: [{ publishedAt: "desc" }, { lastSeenAt: "desc" }],
      include: {
        company: { select: { name: true, slug: true } },
        jobSource: { select: { provider: true } },
        skills: {
          orderBy: { weight: "desc" },
          take: 8,
          select: { skillName: true },
        },
      },
    }),
  ]);

  const jobs: PublicJobItem[] = rows.map((row) => ({
    id: row.id,
    title: row.title,
    companyName: row.company.name,
    companySlug: row.company.slug,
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
    lastSeenAt: row.lastSeenAt.toISOString(),
    skills: row.skills.map((s) => s.skillName),
  }));

  return {
    jobs,
    total,
    page: filters.page,
    limit: filters.limit,
    totalPages: Math.max(1, Math.ceil(total / filters.limit)),
  };
}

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
