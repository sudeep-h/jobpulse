import type { AtsProvider, WorkMode } from "@prisma/client";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { z } from "zod";
import { MARKET_INTELLIGENCE_CACHE_TAG } from "@/lib/intelligence/service";
import {
  jobsFilterSchema,
  queryActiveJobs,
  type JobsFilterInput,
  type PaginatedJobsResult,
} from "@/lib/jobs-query";
import { getPrisma } from "@/lib/prisma";

export const COMPANIES_CACHE_TAG = "companies";

export const companiesQuerySchema = z.object({
  q: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(100).optional(),
  ),
});

export interface CompanyDirectoryItem {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  careersUrl: string | null;
  headquartersCity: string | null;
  indiaHubs: string[];
  industry: string | null;
  providers: AtsProvider[];
  activeJobsCount: number;
  hiringLocations: Array<{ location: string; count: number }>;
  topSkills: Array<{ skill: string; count: number }>;
}

export interface CompanyDetailResult {
  company: {
    id: string;
    name: string;
    slug: string;
    websiteUrl: string | null;
    careersUrl: string | null;
    headquartersCity: string | null;
    indiaHubs: string[];
    industry: string | null;
    isVerified: boolean;
  };
  sources: Array<{
    id: string;
    provider: AtsProvider;
    boardIdentifier: string;
    verificationStatus: string;
    lastSyncedAt: string | null;
  }>;
  metrics: {
    activeJobsCount: number;
    indiaJobsCount: number;
    hiringLocations: Array<{ location: string; count: number }>;
    topSkills: Array<{ skill: string; normalizedSkill: string; count: number }>;
    workModeDistribution: {
      remote: number;
      hybrid: number;
      onsite: number;
      unknown: number;
    };
    salaryStats: {
      disclosedCount: number;
      minSalary: number | null;
      maxSalary: number | null;
      currencies: string[];
    };
  };
  openings: PaginatedJobsResult;
}

/**
 * List all companies that currently have active ingested jobs,
 * calculating real locations and top demanded skills directly from PostgreSQL.
 */
async function loadCompaniesDirectory(query?: string): Promise<CompanyDirectoryItem[]> {
  const prisma = getPrisma();

  const companies = await prisma.company.findMany({
    where: {
      jobs: { some: { status: "ACTIVE" } },
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { industry: { contains: query, mode: "insensitive" } },
              { indiaHubs: { has: query } },
            ],
          }
        : {}),
    },
    include: {
      jobSources: {
        where: { isActive: true },
        select: { provider: true },
      },
      _count: {
        select: { jobs: { where: { status: "ACTIVE" } } },
      },
    },
    orderBy: { name: "asc" },
  });

  if (companies.length === 0) {
    return [];
  }

  const companyIds = companies.map((c) => c.id);

  // Aggregate active locations and top demanded skills across all active jobs for these companies
  const [locationRows, skillRows] = await Promise.all([
    prisma.job.groupBy({
      by: ["companyId", "city", "country"],
      where: {
        companyId: { in: companyIds },
        status: "ACTIVE",
      },
      _count: { _all: true },
    }),
    prisma.$queryRaw<Array<{ company_id: string; skill_name: string; skill_count: bigint }>>`
      SELECT j.company_id, js.skill_name, COUNT(*)::bigint AS skill_count
      FROM job_skills js
      INNER JOIN jobs j ON j.id = js.job_id
      WHERE j.status = 'ACTIVE'
        AND j.company_id = ANY(${companyIds}::text[])
      GROUP BY j.company_id, js.skill_name
      ORDER BY skill_count DESC, js.skill_name ASC
    `,
  ]);

  const locationsByCompany = new Map<string, Map<string, number>>();
  for (const row of locationRows) {
    const label =
      row.city && row.country && row.country !== "Unknown"
        ? `${row.city}, ${row.country}`
        : row.country !== "Unknown"
          ? row.country
          : "Unspecified";

    let map = locationsByCompany.get(row.companyId);
    if (!map) {
      map = new Map<string, number>();
      locationsByCompany.set(row.companyId, map);
    }
    map.set(label, (map.get(label) ?? 0) + row._count._all);
  }

  const skillsByCompany = new Map<string, Array<{ skill: string; count: number }>>();
  for (const row of skillRows) {
    const list = skillsByCompany.get(row.company_id) ?? [];
    if (list.length < 4) {
      list.push({
        skill: row.skill_name,
        count: Number(row.skill_count),
      });
      skillsByCompany.set(row.company_id, list);
    }
  }

  return companies
    .map((company) => {
      const locMap = locationsByCompany.get(company.id);
      const hiringLocations = locMap
        ? Array.from(locMap.entries())
            .map(([location, count]) => ({ location, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 4)
        : [];

      const providers = Array.from(new Set(company.jobSources.map((s) => s.provider)));

      return {
        id: company.id,
        name: company.name,
        slug: company.slug,
        websiteUrl: company.websiteUrl,
        careersUrl: company.careersUrl,
        headquartersCity: company.headquartersCity,
        indiaHubs: company.indiaHubs,
        industry: company.industry,
        providers,
        activeJobsCount: company._count.jobs,
        hiringLocations,
        topSkills: skillsByCompany.get(company.id) ?? [],
      };
    })
    .sort((a, b) => b.activeJobsCount - a.activeJobsCount);
}

const getCachedCompaniesDirectory = unstable_cache(
  async (queryKey: string) => loadCompaniesDirectory(queryKey || undefined),
  ["companies-directory"],
  {
    revalidate: 300,
    tags: [COMPANIES_CACHE_TAG, MARKET_INTELLIGENCE_CACHE_TAG],
  },
);

export async function queryCompaniesDirectory(query?: string): Promise<CompanyDirectoryItem[]> {
  const normalized = query?.trim() ?? "";
  return getCachedCompaniesDirectory(normalized);
}

async function loadCompanyDetailBySlug(
  slug: string,
  normalizedFilterInput: JobsFilterInput,
): Promise<CompanyDetailResult | null> {
  const prisma = getPrisma();

  const company = await prisma.company.findUnique({
    where: { slug },
    include: {
      jobSources: {
        where: { isActive: true },
        select: {
          id: true,
          provider: true,
          boardIdentifier: true,
          verificationStatus: true,
          lastSyncedAt: true,
        },
      },
    },
  });

  if (!company) {
    return null;
  }

  const [
    activeJobsCount,
    indiaJobsCount,
    workModeGroups,
    locationGroups,
    topSkillRows,
    salaryAggregate,
    salaryCurrencies,
    openings,
  ] = await Promise.all([
    prisma.job.count({ where: { companyId: company.id, status: "ACTIVE" } }),
    prisma.job.count({
      where: { companyId: company.id, status: "ACTIVE", country: "India" },
    }),
    prisma.job.groupBy({
      by: ["workMode"],
      where: { companyId: company.id, status: "ACTIVE" },
      _count: { _all: true },
    }),
    prisma.job.groupBy({
      by: ["city", "country"],
      where: { companyId: company.id, status: "ACTIVE" },
      _count: { _all: true },
      orderBy: { _count: { city: "desc" } },
    }),
    prisma.$queryRaw<
      Array<{ skill_name: string; normalized_skill: string; skill_count: bigint }>
    >`
      SELECT js.skill_name, js.normalized_skill, COUNT(*)::bigint AS skill_count
      FROM job_skills js
      INNER JOIN jobs j ON j.id = js.job_id
      WHERE j.status = 'ACTIVE'
        AND j.company_id = ${company.id}
      GROUP BY js.skill_name, js.normalized_skill
      ORDER BY skill_count DESC, js.skill_name ASC
      LIMIT 12
    `,
    prisma.job.aggregate({
      where: {
        companyId: company.id,
        status: "ACTIVE",
        OR: [{ salaryMin: { not: null } }, { salaryMax: { not: null } }],
      },
      _count: { _all: true },
      _min: { salaryMin: true },
      _max: { salaryMax: true },
    }),
    prisma.job.findMany({
      where: {
        companyId: company.id,
        status: "ACTIVE",
        salaryCurrency: { not: null },
      },
      distinct: ["salaryCurrency"],
      select: { salaryCurrency: true },
    }),
    queryActiveJobs(normalizedFilterInput),
  ]);

  const modeMap = new Map<WorkMode, number>(
    workModeGroups.map((g) => [g.workMode, g._count._all]),
  );

  const locationTotals = new Map<string, number>();
  for (const row of locationGroups) {
    const label =
      row.city && row.country && row.country !== "Unknown"
        ? `${row.city}, ${row.country}`
        : row.country !== "Unknown"
          ? row.country
          : "Unspecified";
    locationTotals.set(label, (locationTotals.get(label) ?? 0) + row._count._all);
  }

  return {
    company: {
      id: company.id,
      name: company.name,
      slug: company.slug,
      websiteUrl: company.websiteUrl,
      careersUrl: company.careersUrl,
      headquartersCity: company.headquartersCity,
      indiaHubs: company.indiaHubs,
      industry: company.industry,
      isVerified: company.isVerified,
    },
    sources: company.jobSources.map((s) => ({
      id: s.id,
      provider: s.provider,
      boardIdentifier: s.boardIdentifier,
      verificationStatus: s.verificationStatus,
      lastSyncedAt: s.lastSyncedAt ? s.lastSyncedAt.toISOString() : null,
    })),
    metrics: {
      activeJobsCount,
      indiaJobsCount,
      hiringLocations: Array.from(locationTotals.entries())
        .map(([location, count]) => ({ location, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12),
      topSkills: topSkillRows.map((row) => ({
        skill: row.skill_name,
        normalizedSkill: row.normalized_skill,
        count: Number(row.skill_count),
      })),
      workModeDistribution: {
        remote: modeMap.get("REMOTE") ?? 0,
        hybrid: modeMap.get("HYBRID") ?? 0,
        onsite: modeMap.get("ONSITE") ?? 0,
        unknown: (modeMap.get("UNKNOWN") ?? 0) + (modeMap.get("UNSPECIFIED") ?? 0),
      },
      salaryStats: {
        disclosedCount: salaryAggregate._count._all,
        minSalary:
          salaryAggregate._count._all > 0 ? salaryAggregate._min.salaryMin : null,
        maxSalary:
          salaryAggregate._count._all > 0 ? salaryAggregate._max.salaryMax : null,
        currencies: salaryCurrencies
          .map((c) => c.salaryCurrency)
          .filter((c): c is string => Boolean(c)),
      },
    },
    openings,
  };
}

const getCachedCompanyDetailBySlug = unstable_cache(
  async (slug: string, filterJson: string) =>
    loadCompanyDetailBySlug(slug, JSON.parse(filterJson) as JobsFilterInput),
  ["company-detail-by-slug"],
  {
    revalidate: 300,
    tags: [COMPANIES_CACHE_TAG, MARKET_INTELLIGENCE_CACHE_TAG],
  },
);

/**
 * Fetch detailed intelligence and active openings for a single company by slug.
 */
export const queryCompanyDetailBySlug = cache(
  async (
    slug: string,
    rawFilters?: Partial<Record<string, string | string[] | undefined>>,
  ): Promise<CompanyDetailResult | null> => {
    const normalizedFilterInput: JobsFilterInput = jobsFilterSchema.parse({
      q: typeof rawFilters?.q === "string" ? rawFilters.q : undefined,
      location: typeof rawFilters?.location === "string" ? rawFilters.location : undefined,
      workMode: typeof rawFilters?.workMode === "string" ? rawFilters.workMode : undefined,
      skill: typeof rawFilters?.skill === "string" ? rawFilters.skill : undefined,
      sort: typeof rawFilters?.sort === "string" ? rawFilters.sort : "newest",
      page: typeof rawFilters?.page === "string" ? rawFilters.page : 1,
      pageSize: 20,
      company: slug,
    });

    return getCachedCompanyDetailBySlug(slug, JSON.stringify(normalizedFilterInput));
  },
);
