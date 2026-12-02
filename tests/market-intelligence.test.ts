import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => unknown) => fn,
  revalidateTag: vi.fn(),
}));

import { getMarketIntelligence } from "@/lib/intelligence/service";
import { buildAndPersistMarketSnapshot } from "@/lib/intelligence/snapshot-builder";

function makeIntelligencePrisma(options?: {
  withSalaries?: boolean;
  existingSnapshotPayload?: unknown;
}) {
  const now = new Date("2026-12-02T12:00:00.000Z");
  const jobs = [
    {
      id: "j1",
      companyId: "c1",
      workMode: "HYBRID",
      city: "Bengaluru",
      country: "India",
      experienceMinYears: 2,
      experienceMaxYears: 5,
      salaryMin: options?.withSalaries ? 2_000_000 : null,
      salaryMax: options?.withSalaries ? 3_000_000 : null,
      salaryMinInr: options?.withSalaries ? 2_000_000 : null,
      salaryMaxInr: options?.withSalaries ? 3_000_000 : null,
      salaryCurrency: options?.withSalaries ? "INR" : null,
      salaryInterval: options?.withSalaries ? "YEARLY" : null,
      firstSeenAt: new Date("2026-12-02T09:00:00.000Z"), // 3h ago -> just_opened
      repostCount: 0,
      company: { id: "c1", name: "Razorpay", slug: "razorpay" },
      skills: [
        { skillName: "TypeScript", normalizedSkill: "typescript", category: "Language" },
        { skillName: "PostgreSQL", normalizedSkill: "postgresql", category: "Database" },
      ],
    },
    {
      id: "j2",
      companyId: "c1",
      workMode: "REMOTE",
      city: null,
      country: "India",
      experienceMinYears: 5,
      experienceMaxYears: 8,
      salaryMin: options?.withSalaries ? 3_500_000 : null,
      salaryMax: options?.withSalaries ? 4_500_000 : null,
      salaryMinInr: options?.withSalaries ? 3_500_000 : null,
      salaryMaxInr: options?.withSalaries ? 4_500_000 : null,
      salaryCurrency: options?.withSalaries ? "INR" : null,
      salaryInterval: options?.withSalaries ? "YEARLY" : null,
      firstSeenAt: new Date("2026-12-01T18:00:00.000Z"), // 18h ago
      repostCount: 0,
      company: { id: "c1", name: "Razorpay", slug: "razorpay" },
      skills: [
        { skillName: "TypeScript", normalizedSkill: "typescript", category: "Language" },
        { skillName: "Docker", normalizedSkill: "docker", category: "Cloud & DevOps" },
      ],
    },
    {
      id: "j3",
      companyId: "c2",
      workMode: "ONSITE",
      city: "Hyderabad",
      country: "India",
      experienceMinYears: 0,
      experienceMaxYears: 2,
      salaryMin: null,
      salaryMax: null,
      salaryMinInr: null,
      salaryMaxInr: null,
      salaryCurrency: null,
      salaryInterval: null,
      firstSeenAt: new Date("2026-10-01T12:00:00.000Z"), // > 45d + reposted 2x -> likely_ghost
      repostCount: 2,
      company: { id: "c2", name: "GhostCorp", slug: "ghostcorp" },
      skills: [{ skillName: "Java", normalizedSkill: "java", category: "Language" }],
    },
  ];

  const lifecycleEvents = [
    {
      jobId: "j1",
      companyId: "c1",
      eventType: "OPENED",
      createdAt: new Date("2026-12-02T09:00:00.000Z"),
      job: { firstSeenAt: new Date("2026-12-02T09:00:00.000Z") },
    },
    {
      jobId: "j2",
      companyId: "c1",
      eventType: "OPENED",
      createdAt: new Date("2026-12-01T18:00:00.000Z"),
      job: { firstSeenAt: new Date("2026-12-01T18:00:00.000Z") },
    },
    {
      jobId: "j-closed-1",
      companyId: "c1",
      eventType: "OPENED",
      createdAt: new Date("2026-11-25T12:00:00.000Z"),
      job: { firstSeenAt: new Date("2026-11-15T12:00:00.000Z") },
    },
    {
      jobId: "j-closed-1",
      companyId: "c1",
      eventType: "OPENED",
      createdAt: new Date("2026-11-26T12:00:00.000Z"),
      job: { firstSeenAt: new Date("2026-11-15T12:00:00.000Z") },
    },
    {
      jobId: "j-closed-1",
      companyId: "c1",
      eventType: "CLOSED",
      createdAt: new Date("2026-11-29T12:00:00.000Z"), // 14 days from firstSeenAt
      job: { firstSeenAt: new Date("2026-11-15T12:00:00.000Z") },
    },
    {
      jobId: "j3",
      companyId: "c2",
      eventType: "REPOSTED",
      createdAt: new Date("2026-11-28T12:00:00.000Z"),
      job: { firstSeenAt: new Date("2026-10-01T12:00:00.000Z") },
    },
  ];

  let storedSnapshot: Record<string, unknown> | null = options?.existingSnapshotPayload
    ? { payloadJson: options.existingSnapshotPayload }
    : null;

  const upsertSpy = vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
    storedSnapshot = create;
    return create;
  });

  const prisma = {
    job: {
      findMany: vi.fn(async () => jobs),
    },
    jobLifecycleEvent: {
      findMany: vi.fn(async () => lifecycleEvents),
    },
    marketSnapshot: {
      findUnique: vi.fn(async () => storedSnapshot),
      upsert: upsertSpy,
    },
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    now,
    upsertSpy,
  };
}

describe("Market Intelligence Snapshot Builder & Cached Service", () => {
  it("computes accurate KPIs, skills, cities, work modes, 14d velocity, and company pulse", async () => {
    const { prisma, now, upsertSpy } = makeIntelligencePrisma({ withSalaries: false });

    const snapshot = await buildAndPersistMarketSnapshot("run-99", prisma, now);

    expect(snapshot.ingestionRunId).toBe("run-99");
    expect(snapshot.kpis).toEqual({
      totalOpenJobs: 3,
      activeCompaniesCount: 2,
      justOpened6hCount: 1,
      opened24hCount: 2,
      opened7dCount: 2,
      remoteOrHybridPercent: 66.7,
      ghostRiskCount: 1,
      disclosedSalaryCount: 0,
      medianSalaryLpa: null,
    });

    expect(snapshot.velocity14d).toHaveLength(14);
    const dec2 = snapshot.velocity14d.find((v) => v.date === "2026-12-02");
    expect(dec2?.opened).toBe(1);
    const nov28 = snapshot.velocity14d.find((v) => v.date === "2026-11-28");
    expect(nov28?.reposted).toBe(1);
    const nov29 = snapshot.velocity14d.find((v) => v.date === "2026-11-29");
    expect(nov29?.closed).toBe(1);

    expect(snapshot.topSkills[0]).toMatchObject({
      skillName: "TypeScript",
      openJobsCount: 2,
      sharePercent: 66.7,
    });
    expect(snapshot.topCities.map((c) => c.location)).toEqual([
      "Bengaluru",
      "Hyderabad",
      "Remote",
    ]);
    expect(snapshot.salaryInsights.overall).toBeNull();

    const razorpay = snapshot.companyVelocity.find((c) => c.slug === "razorpay");
    expect(razorpay).toMatchObject({
      openJobsCount: 2,
      indiaJobsCount: 2,
      opened14d: 4,
      closed14d: 1,
      netVelocity14d: 3,
      medianDaysToClose: 14,
      ghostRiskJobsCount: 0,
      healthStatus: "surging",
    });

    const ghostCorp = snapshot.companyVelocity.find((c) => c.slug === "ghostcorp");
    expect(ghostCorp).toMatchObject({
      openJobsCount: 1,
      indiaJobsCount: 1,
      ghostRiskJobsCount: 1,
      healthStatus: "high_repost",
    });

    expect(upsertSpy).toHaveBeenCalledTimes(1);
  });

  it("computes transparent INR LPA salary insights when salaries are disclosed", async () => {
    const { prisma, now } = makeIntelligencePrisma({ withSalaries: true });
    const snapshot = await buildAndPersistMarketSnapshot(null, prisma, now);

    expect(snapshot.kpis.disclosedSalaryCount).toBe(2);
    expect(snapshot.kpis.medianSalaryLpa).toBe(32.5);
    expect(snapshot.salaryInsights.overall).toEqual({
      minLpa: 20,
      medianLpa: 32.5,
      maxLpa: 45,
      sampleSize: 2,
    });
    expect(snapshot.salaryInsights.byExperienceBand).toHaveLength(2);
  });

  it("returns cached snapshot from getMarketIntelligence or builds on demand if missing", async () => {
    const existingPayload = {
      snapshotKey: "latest",
      ingestionRunId: "run-cached",
      generatedAt: "2026-12-02T11:00:00.000Z",
      kpis: {
        totalOpenJobs: 42,
        activeCompaniesCount: 5,
        justOpened6hCount: 3,
        opened24hCount: 8,
        opened7dCount: 20,
        remoteOrHybridPercent: 50,
        ghostRiskCount: 2,
        disclosedSalaryCount: 4,
        medianSalaryLpa: 28,
      },
      velocity14d: [],
      topSkills: [],
      topCities: [],
      workModeSplit: [],
      experienceBands: [],
      salaryInsights: { overall: null, byExperienceBand: [] },
      companyVelocity: [],
    };

    const cachedSetup = makeIntelligencePrisma({
      existingSnapshotPayload: existingPayload,
    });
    const fromCache = await getMarketIntelligence(cachedSetup.prisma);
    expect(fromCache.kpis.totalOpenJobs).toBe(42);
    expect(cachedSetup.upsertSpy).not.toHaveBeenCalled();

    const emptySetup = makeIntelligencePrisma({ withSalaries: false });
    const builtOnDemand = await getMarketIntelligence(emptySetup.prisma);
    expect(builtOnDemand.kpis.totalOpenJobs).toBe(3);
    expect(emptySetup.upsertSpy).toHaveBeenCalledTimes(1);
  });

  it("excludes non-India cities and unspecified locations from Top Hiring Locations in India", async () => {
    const now = new Date("2026-12-02T12:00:00.000Z");
    const mixedJobs = [
      {
        id: "in-1",
        companyId: "c1",
        workMode: "HYBRID",
        city: "Bengaluru",
        country: "India",
        experienceMinYears: 2,
        experienceMaxYears: 5,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        firstSeenAt: now,
        repostCount: 0,
        company: { id: "c1", name: "Razorpay", slug: "razorpay" },
        skills: [],
      },
      {
        id: "in-2",
        companyId: "c1",
        workMode: "REMOTE",
        city: null,
        country: "India",
        experienceMinYears: null,
        experienceMaxYears: null,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        firstSeenAt: now,
        repostCount: 0,
        company: { id: "c1", name: "Razorpay", slug: "razorpay" },
        skills: [],
      },
      {
        id: "in-unspecified",
        companyId: "c1",
        workMode: "UNKNOWN",
        city: null,
        country: "India",
        experienceMinYears: null,
        experienceMaxYears: null,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        firstSeenAt: now,
        repostCount: 0,
        company: { id: "c1", name: "Razorpay", slug: "razorpay" },
        skills: [],
      },
      {
        id: "us-1",
        companyId: "c1",
        workMode: "ONSITE",
        city: "San Francisco",
        country: "United States",
        experienceMinYears: null,
        experienceMaxYears: null,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        firstSeenAt: now,
        repostCount: 0,
        company: { id: "c1", name: "Razorpay", slug: "razorpay" },
        skills: [],
      },
      {
        id: "ie-1",
        companyId: "c1",
        workMode: "HYBRID",
        city: "Dublin",
        country: "Ireland",
        experienceMinYears: null,
        experienceMaxYears: null,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        firstSeenAt: now,
        repostCount: 0,
        company: { id: "c1", name: "Razorpay", slug: "razorpay" },
        skills: [],
      },
    ];

    const prisma = {
      job: { findMany: vi.fn(async () => mixedJobs) },
      jobLifecycleEvent: { findMany: vi.fn(async () => []) },
      marketSnapshot: {
        findUnique: vi.fn(async () => null),
        upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => create),
      },
    } as unknown as PrismaClient;

    const snapshot = await buildAndPersistMarketSnapshot(null, prisma, now);

    expect(snapshot.topCities.map((c) => c.location)).toEqual([
      "Bengaluru",
      "Remote",
    ]);
  });
});
