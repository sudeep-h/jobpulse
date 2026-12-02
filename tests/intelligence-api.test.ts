import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetMarketIntelligence, mockPrisma } = vi.hoisted(() => ({
  mockGetMarketIntelligence: vi.fn(),
  mockPrisma: {
    job: {
      count: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    jobSkill: {
      groupBy: vi.fn(),
    },
    company: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

vi.mock("@/lib/intelligence/service", () => ({
  getMarketIntelligence: mockGetMarketIntelligence,
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

import { GET as getIntelligenceRoute } from "@/app/api/intelligence/route";
import { GET as getJobsRoute } from "@/app/api/jobs/route";
import { buildJobsWhereClause, jobsFilterSchema } from "@/lib/jobs-query";

describe("Intelligence API & Jobs Pulse Filtering", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/intelligence returns public 200 DTO with public s-maxage Cache-Control", async () => {
    const mockPayload = {
      snapshotKey: "latest",
      ingestionRunId: "run-1",
      generatedAt: "2026-12-02T12:00:00.000Z",
      kpis: {
        totalOpenJobs: 120,
        activeCompaniesCount: 15,
        justOpened6hCount: 6,
        opened24hCount: 18,
        opened7dCount: 54,
        remoteOrHybridPercent: 62.5,
        ghostRiskCount: 4,
        disclosedSalaryCount: 12,
        medianSalaryLpa: 26,
      },
      velocity14d: [],
      topSkills: [],
      topCities: [],
      workModeSplit: [],
      experienceBands: [],
      salaryInsights: { overall: null, byExperienceBand: [] },
      companyVelocity: [],
    };
    mockGetMarketIntelligence.mockResolvedValue(mockPayload);

    const res = await getIntelligenceRoute(
      new NextRequest("http://localhost:3000/api/intelligence"),
      { params: Promise.resolve({}) },
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=600",
    );
    expect(body.kpis.totalOpenJobs).toBe(120);
  });

  it("parses freshness=6h and hideGhostRisk=true into jobs where clauses and attaches pulse DTOs", async () => {
    const fixedNow = new Date("2026-12-02T12:00:00.000Z");
    const parsed = jobsFilterSchema.parse({
      freshness: "6h",
      hideGhostRisk: "true",
    });
    expect(parsed.freshness).toBe("6h");
    expect(parsed.hideGhostRisk).toBe(true);

    const where = buildJobsWhereClause(parsed, fixedNow);
    const serialized = JSON.stringify(where);
    expect(serialized).toContain("2026-12-02T06:00:00.000Z");
    expect(serialized).toContain('"repostCount":{"lt":2}');
    expect(serialized).toContain('"NOT":{"AND"');

    mockPrisma.job.count.mockResolvedValueOnce(1);
    mockPrisma.job.findMany.mockResolvedValueOnce([
      {
        id: "job-fresh-1",
        title: "Staff TypeScript Engineer",
        locationRaw: "Bengaluru, India",
        city: "Bengaluru",
        country: "India",
        workMode: "HYBRID",
        employmentType: "FULL_TIME",
        department: "Engineering",
        experienceMinYears: 5,
        experienceMaxYears: 8,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryInterval: null,
        jobUrl: "https://boards.greenhouse.io/acme/jobs/1",
        applyUrl: "https://boards.greenhouse.io/acme/jobs/1#app",
        publishedAt: new Date("2026-12-02T10:00:00.000Z"),
        firstSeenAt: new Date("2026-12-02T10:00:00.000Z"),
        lastSeenAt: new Date("2026-12-02T11:30:00.000Z"),
        lastVerifiedAt: new Date("2026-12-02T11:30:00.000Z"),
        repostCount: 0,
        company: {
          name: "Acme",
          slug: "acme",
          careersUrl: "https://acme.example.com/careers",
        },
        jobSource: { provider: "GREENHOUSE" },
        skills: [{ skillName: "TypeScript" }],
        _count: { skills: 1 },
      },
    ]);
    mockPrisma.job.groupBy.mockResolvedValue([]);
    mockPrisma.jobSkill.groupBy.mockResolvedValue([]);
    mockPrisma.company.findMany.mockResolvedValue([]);

    const res = await getJobsRoute(
      new NextRequest(
        "http://localhost:3000/api/jobs?freshness=6h&hideGhostRisk=true",
      ),
      { params: Promise.resolve({}) },
    );
    const body = (await res.json()) as {
      jobs: Array<{ id: string; pulse: { ghostRisk: string; repostCount: number } }>;
    };

    expect(res.status).toBe(200);
    expect(body.jobs).toHaveLength(1);
    expect(body.jobs[0].pulse).toBeDefined();
    expect(body.jobs[0].pulse.ghostRisk).toBe("healthy");
    expect(body.jobs[0].pulse.repostCount).toBe(0);
  });
});
