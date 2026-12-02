import type { Prisma, PrismaClient } from "@prisma/client";
import { computeJobPulseSignals } from "@/lib/intelligence/pulse";
import type {
  CityDemandDto,
  CompanyHealthStatus,
  CompanyVelocityDto,
  ExperienceBandDto,
  MarketIntelligenceDto,
  PostingVelocityPointDto,
  SalaryBandInsightDto,
  SalaryInsightDto,
  SkillDemandDto,
  WorkModeSplitDto,
} from "@/lib/intelligence/types";
import { getPrisma } from "@/lib/prisma";

export const LATEST_SNAPSHOT_KEY = "latest";
const VELOCITY_DAYS = 14;
const LIFECYCLE_LOOKBACK_DAYS = 90;

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return roundOneDecimal(sorted[mid]);
  }
  return roundOneDecimal((sorted[mid - 1] + sorted[mid]) / 2);
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const NON_CITY_REGION_LABEL_RE =
  /\b(india|asean|apac|emea|anywhere|global|unspecified)\b/i;

function normalizeIndiaLocationBucket(job: {
  city: string | null;
  country: string;
  workMode: string;
}): string | null {
  if (job.country.trim().toLowerCase() !== "india") {
    return null;
  }
  const trimmedCity = job.city?.trim();
  if (trimmedCity && !NON_CITY_REGION_LABEL_RE.test(trimmedCity)) {
    return trimmedCity;
  }
  if (job.workMode === "REMOTE") {
    return "Remote";
  }
  return null;
}

function classifyExperienceBand(
  minYears: number | null,
  maxYears: number | null,
): ExperienceBandDto["band"] {
  const anchor = minYears ?? maxYears;
  if (anchor === null || anchor === undefined) return "unspecified";
  if (anchor < 2) return "0-2";
  if (anchor < 5) return "2-5";
  if (anchor < 8) return "5-8";
  return "8+";
}

function extractAnnualLpa(job: {
  salaryMin: number | null;
  salaryMax: number | null;
  salaryMinInr: number | null;
  salaryMaxInr: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
}): { minLpa: number; medianLpa: number; maxLpa: number } | null {
  const isInr =
    job.salaryCurrency?.toUpperCase() === "INR" ||
    job.salaryMinInr !== null ||
    job.salaryMaxInr !== null;

  if (!isInr) return null;

  const rawMin = job.salaryMinInr ?? job.salaryMin;
  const rawMax = job.salaryMaxInr ?? job.salaryMax;
  const low = rawMin ?? rawMax;
  const high = rawMax ?? rawMin;

  if (low === null || high === null || low <= 0 || high <= 0) {
    return null;
  }

  const multiplier = job.salaryInterval?.toUpperCase() === "MONTHLY" ? 12 : 1;
  const annualLow = low * multiplier;
  const annualHigh = high * multiplier;

  // Guard against malformed non-annual INR figures (< ₹1,00,000/yr)
  if (annualLow < 100_000 || annualHigh < 100_000) {
    return null;
  }

  const minLpa = roundOneDecimal(annualLow / 100_000);
  const maxLpa = roundOneDecimal(annualHigh / 100_000);
  const medianLpa = roundOneDecimal((minLpa + maxLpa) / 2);

  return { minLpa, medianLpa, maxLpa };
}

/**
 * Compute all India IT market intelligence metrics from active jobs, skills, companies,
 * and lifecycle events, and persist them into `market_snapshots` (`snapshotKey: 'latest'`).
 * Stateless and decoupled from Next.js request/cookie context.
 */
export async function buildAndPersistMarketSnapshot(
  ingestionRunId?: string | null,
  prismaClient?: PrismaClient,
  now: Date = new Date(),
): Promise<MarketIntelligenceDto> {
  const prisma = prismaClient ?? getPrisma();
  const fourteenDaysAgo = new Date(now.getTime() - VELOCITY_DAYS * 86_400_000);
  const ninetyDaysAgo = new Date(now.getTime() - LIFECYCLE_LOOKBACK_DAYS * 86_400_000);

  const [openJobs, lifecycleEvents] = await Promise.all([
    prisma.job.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        companyId: true,
        workMode: true,
        city: true,
        country: true,
        experienceMinYears: true,
        experienceMaxYears: true,
        salaryMin: true,
        salaryMax: true,
        salaryMinInr: true,
        salaryMaxInr: true,
        salaryCurrency: true,
        salaryInterval: true,
        firstSeenAt: true,
        repostCount: true,
        company: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        skills: {
          select: {
            skillName: true,
            normalizedSkill: true,
            category: true,
          },
        },
      },
    }),
    prisma.jobLifecycleEvent.findMany({
      where: {
        createdAt: { gte: ninetyDaysAgo },
      },
      select: {
        jobId: true,
        companyId: true,
        eventType: true,
        createdAt: true,
        job: {
          select: {
            firstSeenAt: true,
          },
        },
      },
    }),
  ]);

  const totalOpenJobs = openJobs.length;
  const activeCompanyIds = new Set<string>();

  let justOpened6hCount = 0;
  let opened24hCount = 0;
  let opened7dCount = 0;
  let remoteOrHybridCount = 0;
  let ghostRiskCount = 0;
  let disclosedSalaryCount = 0;

  const skillCounts = new Map<
    string,
    { skillName: string; normalizedSkill: string; category: string | null; count: number }
  >();
  const cityCounts = new Map<string, number>();
  const workModeCounts = {
    REMOTE: 0,
    HYBRID: 0,
    ONSITE: 0,
    UNSPECIFIED: 0,
  };
  const expBandCounts: Record<ExperienceBandDto["band"], number> = {
    "0-2": 0,
    "2-5": 0,
    "5-8": 0,
    "8+": 0,
    unspecified: 0,
  };

  const allLpaSamples: Array<{ minLpa: number; medianLpa: number; maxLpa: number }> = [];
  const bandLpaSamples = new Map<
    ExperienceBandDto["band"],
    Array<{ minLpa: number; medianLpa: number; maxLpa: number }>
  >();

  const companyOpenStats = new Map<
    string,
    {
      id: string;
      name: string;
      slug: string;
      openJobsCount: number;
      indiaJobsCount: number;
      recentOpenedFallback14d: number;
      ghostRiskJobsCount: number;
    }
  >();

  for (const job of openJobs) {
    activeCompanyIds.add(job.companyId);

    const pulse = computeJobPulseSignals(
      { firstSeenAt: job.firstSeenAt, repostCount: job.repostCount },
      now,
    );
    if (pulse.ageHours <= 6) justOpened6hCount += 1;
    if (pulse.ageHours <= 24) opened24hCount += 1;
    if (pulse.ageHours <= 7 * 24) opened7dCount += 1;
    if (pulse.ghostRisk !== "healthy") ghostRiskCount += 1;

    const mode = String(job.workMode);
    if (mode === "REMOTE") {
      workModeCounts.REMOTE += 1;
      remoteOrHybridCount += 1;
    } else if (mode === "HYBRID") {
      workModeCounts.HYBRID += 1;
      remoteOrHybridCount += 1;
    } else if (mode === "ONSITE") {
      workModeCounts.ONSITE += 1;
    } else {
      workModeCounts.UNSPECIFIED += 1;
    }

    const indiaLocation = normalizeIndiaLocationBucket({
      city: job.city,
      country: job.country,
      workMode: mode,
    });
    if (indiaLocation) {
      cityCounts.set(indiaLocation, (cityCounts.get(indiaLocation) ?? 0) + 1);
    }

    const expBand = classifyExperienceBand(
      job.experienceMinYears,
      job.experienceMaxYears,
    );
    expBandCounts[expBand] += 1;

    if (job.salaryMin !== null || job.salaryMax !== null) {
      disclosedSalaryCount += 1;
    }

    const lpa = extractAnnualLpa(job);
    if (lpa) {
      allLpaSamples.push(lpa);
      const list = bandLpaSamples.get(expBand) ?? [];
      list.push(lpa);
      bandLpaSamples.set(expBand, list);
    }

    const seenJobSkills = new Set<string>();
    for (const s of job.skills) {
      if (seenJobSkills.has(s.normalizedSkill)) continue;
      seenJobSkills.add(s.normalizedSkill);
      const prev = skillCounts.get(s.normalizedSkill);
      if (prev) {
        prev.count += 1;
      } else {
        skillCounts.set(s.normalizedSkill, {
          skillName: s.skillName,
          normalizedSkill: s.normalizedSkill,
          category: s.category ?? null,
          count: 1,
        });
      }
    }

    const compEntry = companyOpenStats.get(job.companyId) ?? {
      id: job.company.id,
      name: job.company.name,
      slug: job.company.slug,
      openJobsCount: 0,
      indiaJobsCount: 0,
      recentOpenedFallback14d: 0,
      ghostRiskJobsCount: 0,
    };
    compEntry.openJobsCount += 1;
    if (job.country.trim().toLowerCase() === "india") {
      compEntry.indiaJobsCount += 1;
    }
    if (job.firstSeenAt.getTime() >= fourteenDaysAgo.getTime()) {
      compEntry.recentOpenedFallback14d += 1;
    }
    if (pulse.ghostRisk === "likely_ghost") {
      compEntry.ghostRiskJobsCount += 1;
    }
    companyOpenStats.set(job.companyId, compEntry);
  }

  // Build 14-day UTC velocity timeline
  const velocityMap = new Map<string, PostingVelocityPointDto>();
  for (let offset = VELOCITY_DAYS - 1; offset >= 0; offset -= 1) {
    const dayDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset),
    );
    const key = toUtcDateKey(dayDate);
    velocityMap.set(key, { date: key, opened: 0, closed: 0, reposted: 0 });
  }

  const companyOpened14d = new Map<string, number>();
  const companyClosed14d = new Map<string, number>();
  const companyCloseDurations = new Map<string, number[]>();
  let hasAnyOpenedEvents14d = false;

  for (const ev of lifecycleEvents) {
    if (ev.eventType === "CLOSED" && ev.job?.firstSeenAt) {
      const days = Math.max(
        0,
        (ev.createdAt.getTime() - ev.job.firstSeenAt.getTime()) / 86_400_000,
      );
      const list = companyCloseDurations.get(ev.companyId) ?? [];
      list.push(days);
      companyCloseDurations.set(ev.companyId, list);
    }

    if (ev.createdAt.getTime() < fourteenDaysAgo.getTime()) {
      continue;
    }

    const dateKey = toUtcDateKey(ev.createdAt);
    const bucket = velocityMap.get(dateKey);
    if (ev.eventType === "OPENED") {
      hasAnyOpenedEvents14d = true;
      if (bucket) bucket.opened += 1;
      companyOpened14d.set(ev.companyId, (companyOpened14d.get(ev.companyId) ?? 0) + 1);
    } else if (ev.eventType === "CLOSED") {
      if (bucket) bucket.closed += 1;
      companyClosed14d.set(ev.companyId, (companyClosed14d.get(ev.companyId) ?? 0) + 1);
    } else if (ev.eventType === "REPOSTED") {
      hasAnyOpenedEvents14d = true;
      if (bucket) bucket.reposted += 1;
      companyOpened14d.set(ev.companyId, (companyOpened14d.get(ev.companyId) ?? 0) + 1);
    }
  }

  // Graceful fallback for freshly initialized DBs before lifecycle events accumulate
  if (!hasAnyOpenedEvents14d) {
    for (const job of openJobs) {
      if (job.firstSeenAt.getTime() >= fourteenDaysAgo.getTime()) {
        const key = toUtcDateKey(job.firstSeenAt);
        const bucket = velocityMap.get(key);
        if (bucket) {
          bucket.opened += 1;
        }
      }
    }
  }

  const velocity14d = Array.from(velocityMap.values());

  const topSkills: SkillDemandDto[] = Array.from(skillCounts.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.skillName.localeCompare(b.skillName);
    })
    .slice(0, 15)
    .map((item) => ({
      skillName: item.skillName,
      normalizedSkill: item.normalizedSkill,
      category: item.category,
      openJobsCount: item.count,
      sharePercent:
        totalOpenJobs > 0 ? roundOneDecimal((item.count / totalOpenJobs) * 100) : 0,
    }));

  const topCities: CityDemandDto[] = Array.from(cityCounts.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .slice(0, 10)
    .map(([location, count]) => ({
      location,
      openJobsCount: count,
      sharePercent:
        totalOpenJobs > 0 ? roundOneDecimal((count / totalOpenJobs) * 100) : 0,
    }));

  const workModeMeta: Array<{
    workMode: WorkModeSplitDto["workMode"];
    label: string;
  }> = [
    { workMode: "REMOTE", label: "Remote" },
    { workMode: "HYBRID", label: "Hybrid" },
    { workMode: "ONSITE", label: "Onsite" },
    { workMode: "UNSPECIFIED", label: "Unspecified" },
  ];

  const workModeSplit: WorkModeSplitDto[] = workModeMeta.map((item) => {
    const count = workModeCounts[item.workMode];
    return {
      workMode: item.workMode,
      label: item.label,
      count,
      percent: totalOpenJobs > 0 ? roundOneDecimal((count / totalOpenJobs) * 100) : 0,
    };
  });

  const experienceBandMeta: Array<{
    band: ExperienceBandDto["band"];
    label: string;
  }> = [
    { band: "0-2", label: "0–2 yrs" },
    { band: "2-5", label: "2–5 yrs" },
    { band: "5-8", label: "5–8 yrs" },
    { band: "8+", label: "8+ yrs" },
    { band: "unspecified", label: "Unspecified" },
  ];

  const experienceBands: ExperienceBandDto[] = experienceBandMeta.map((item) => {
    const count = expBandCounts[item.band];
    return {
      band: item.band,
      label: item.label,
      count,
      percent: totalOpenJobs > 0 ? roundOneDecimal((count / totalOpenJobs) * 100) : 0,
    };
  });

  const medianSalaryLpa = computeMedian(allLpaSamples.map((s) => s.medianLpa));
  const salaryInsights: SalaryInsightDto = {
    overall:
      allLpaSamples.length > 0 && medianSalaryLpa !== null
        ? {
            minLpa: roundOneDecimal(Math.min(...allLpaSamples.map((s) => s.minLpa))),
            medianLpa: medianSalaryLpa,
            maxLpa: roundOneDecimal(Math.max(...allLpaSamples.map((s) => s.maxLpa))),
            sampleSize: allLpaSamples.length,
          }
        : null,
    byExperienceBand: experienceBandMeta.reduce<SalaryBandInsightDto[]>((acc, item) => {
      const samples = bandLpaSamples.get(item.band) ?? [];
      if (samples.length === 0) return acc;
      const med = computeMedian(samples.map((s) => s.medianLpa));
      if (med === null) return acc;
      acc.push({
        band: item.band,
        label: item.label,
        minLpa: roundOneDecimal(Math.min(...samples.map((s) => s.minLpa))),
        medianLpa: med,
        maxLpa: roundOneDecimal(Math.max(...samples.map((s) => s.maxLpa))),
        sampleSize: samples.length,
      });
      return acc;
    }, []),
  };

  const companyVelocity: CompanyVelocityDto[] = Array.from(companyOpenStats.values())
    .map((comp) => {
      const opened14d = hasAnyOpenedEvents14d
        ? (companyOpened14d.get(comp.id) ?? 0)
        : comp.recentOpenedFallback14d;
      const closed14d = companyClosed14d.get(comp.id) ?? 0;
      const netVelocity14d = opened14d - closed14d;
      const medianDaysToClose = computeMedian(companyCloseDurations.get(comp.id) ?? []);

      let healthStatus: CompanyHealthStatus = "active";
      if (
        comp.ghostRiskJobsCount > 0 &&
        (comp.ghostRiskJobsCount >= 3 ||
          comp.ghostRiskJobsCount / comp.openJobsCount >= 0.25)
      ) {
        healthStatus = "high_repost";
      } else if (netVelocity14d >= 3) {
        healthStatus = "surging";
      } else if (netVelocity14d < 0) {
        healthStatus = "cooling";
      }

      return {
        slug: comp.slug,
        name: comp.name,
        openJobsCount: comp.openJobsCount,
        indiaJobsCount: comp.indiaJobsCount,
        opened14d,
        closed14d,
        netVelocity14d,
        medianDaysToClose,
        ghostRiskJobsCount: comp.ghostRiskJobsCount,
        healthStatus,
      };
    })
    .sort((a, b) => {
      if (b.openJobsCount !== a.openJobsCount) return b.openJobsCount - a.openJobsCount;
      if (b.netVelocity14d !== a.netVelocity14d) return b.netVelocity14d - a.netVelocity14d;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 15);

  const payload: MarketIntelligenceDto = {
    snapshotKey: LATEST_SNAPSHOT_KEY,
    ingestionRunId: ingestionRunId ?? null,
    generatedAt: now.toISOString(),
    kpis: {
      totalOpenJobs,
      activeCompaniesCount: activeCompanyIds.size,
      justOpened6hCount,
      opened24hCount,
      opened7dCount,
      remoteOrHybridPercent:
        totalOpenJobs > 0
          ? roundOneDecimal((remoteOrHybridCount / totalOpenJobs) * 100)
          : 0,
      ghostRiskCount,
      disclosedSalaryCount,
      medianSalaryLpa,
    },
    velocity14d,
    topSkills,
    topCities,
    workModeSplit,
    experienceBands,
    salaryInsights,
    companyVelocity,
  };

  if (typeof prisma.marketSnapshot?.upsert === "function") {
    await prisma.marketSnapshot.upsert({
      where: { snapshotKey: LATEST_SNAPSHOT_KEY },
      create: {
        snapshotKey: LATEST_SNAPSHOT_KEY,
        ingestionRunId: ingestionRunId ?? null,
        totalOpenJobs,
        freshJobs24h: opened24hCount,
        ghostRiskCount,
        payloadJson: payload as unknown as Prisma.InputJsonValue,
        generatedAt: now,
      },
      update: {
        ingestionRunId: ingestionRunId ?? null,
        totalOpenJobs,
        freshJobs24h: opened24hCount,
        ghostRiskCount,
        payloadJson: payload as unknown as Prisma.InputJsonValue,
        generatedAt: now,
      },
    });
  }

  return payload;
}
