import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    job: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      aggregate: vi.fn(),
    },
    jobSkill: {
      groupBy: vi.fn(),
    },
    company: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
}));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
  revalidateTag: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

import { GET as getCompanyBySlugRoute } from "@/app/api/companies/[slug]/route";
import { GET as getJobByIdRoute } from "@/app/api/jobs/[id]/route";
import { GET as getJobsRoute } from "@/app/api/jobs/route";

describe("Jobs & Companies API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/jobs returns paginated totalCount, totalPages, and facet counts", async () => {
    mockPrisma.job.count.mockResolvedValueOnce(45);
    mockPrisma.job.findMany.mockResolvedValueOnce([
      {
        id: "job-1",
        title: "Senior Backend Engineer",
        locationRaw: "Bengaluru, India",
        city: "Bengaluru",
        country: "India",
        workMode: "HYBRID",
        employmentType: "FULL_TIME",
        department: "Engineering",
        experienceMinYears: 3,
        experienceMaxYears: 6,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryInterval: null,
        jobUrl: "https://jobs.lever.co/meesho/job-1",
        applyUrl: "https://jobs.lever.co/meesho/job-1/apply",
        publishedAt: new Date("2026-11-28T00:00:00.000Z"),
        firstSeenAt: new Date("2026-11-29T00:00:00.000Z"),
        lastSeenAt: new Date("2026-11-30T00:00:00.000Z"),
        lastVerifiedAt: new Date("2026-11-30T00:00:00.000Z"),
        company: {
          name: "Meesho",
          slug: "meesho",
          careersUrl: "https://jobs.lever.co/meesho",
        },
        jobSource: { provider: "LEVER" },
        skills: [{ skillName: "Go" }, { skillName: "PostgreSQL" }],
        _count: { skills: 2 },
      },
    ]);
    mockPrisma.job.groupBy
      .mockResolvedValueOnce([{ city: "Bengaluru", _count: { _all: 45 } }])
      .mockResolvedValueOnce([{ workMode: "HYBRID", _count: { _all: 45 } }]);
    mockPrisma.jobSkill.groupBy.mockResolvedValueOnce([
      { skillName: "Go", _count: { _all: 30 } },
    ]);
    mockPrisma.company.findMany.mockResolvedValueOnce([
      { slug: "meesho", name: "Meesho", _count: { jobs: 45 } },
    ]);

    const req = new NextRequest("http://localhost:3000/api/jobs?page=2&pageSize=20");
    const res = await getJobsRoute(req, { params: Promise.resolve({}) });
    const body = (await res.json()) as {
      totalCount: number;
      totalPages: number;
      page: number;
      pageSize: number;
      jobs: Array<{ id: string }>;
      facets: { locations: Array<{ value: string; count: number }> };
    };

    expect(res.status).toBe(200);
    expect(body.totalCount).toBe(45);
    expect(body.totalPages).toBe(3);
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(20);
    expect(body.jobs).toHaveLength(1);
    expect(body.facets.locations).toEqual([{ value: "Bengaluru", count: 45 }]);
  });

  it("GET /api/jobs/[id] returns 200 with job details & related jobs, and 404 when missing", async () => {
    mockPrisma.job.findUnique.mockResolvedValueOnce({
      id: "job-10",
      companyId: "comp-1",
      title: "Staff Platform Engineer",
      department: "Platform",
      team: "Core",
      office: "Bengaluru",
      locationRaw: "Bengaluru, India",
      city: "Bengaluru",
      state: "Karnataka",
      country: "India",
      workMode: "HYBRID",
      employmentType: "FULL_TIME",
      experienceMinYears: 5,
      experienceMaxYears: 8,
      salaryMin: null,
      salaryMax: null,
      salaryMinInr: null,
      salaryMaxInr: null,
      salaryCurrency: null,
      salaryInterval: null,
      jobUrl: "https://jobs.lever.co/meesho/job-10",
      applyUrl: "https://jobs.lever.co/meesho/job-10/apply",
      descriptionText: "Build scalable Kubernetes platforms.",
      status: "ACTIVE",
      publishedAt: new Date("2026-11-29T00:00:00.000Z"),
      firstSeenAt: new Date("2026-11-29T00:00:00.000Z"),
      lastSeenAt: new Date("2026-11-30T00:00:00.000Z"),
      lastVerifiedAt: new Date("2026-11-30T00:00:00.000Z"),
      company: {
        id: "comp-1",
        name: "Meesho",
        slug: "meesho",
        websiteUrl: "https://www.meesho.io",
        careersUrl: "https://jobs.lever.co/meesho",
        headquartersCity: "Bengaluru",
        indiaHubs: ["Bengaluru"],
        industry: "E-Commerce",
      },
      jobSource: {
        provider: "LEVER",
        boardIdentifier: "meesho",
        verificationStatus: "VERIFIED",
        lastSyncedAt: new Date("2026-11-30T00:00:00.000Z"),
      },
      skills: [
        {
          skillName: "Kubernetes",
          normalizedSkill: "kubernetes",
          category: "Cloud & DevOps",
          weight: 1.0,
        },
      ],
    });
    mockPrisma.job.findMany.mockResolvedValueOnce([]);

    const okRes = await getJobByIdRoute(new NextRequest("http://localhost:3000/api/jobs/job-10"), {
      params: Promise.resolve({ id: "job-10" }),
    });
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { id: string; company: { slug: string } };
    expect(okBody.id).toBe("job-10");
    expect(okBody.company.slug).toBe("meesho");

    mockPrisma.job.findUnique.mockResolvedValueOnce(null);
    const missingRes = await getJobByIdRoute(
      new NextRequest("http://localhost:3000/api/jobs/non-existent"),
      { params: Promise.resolve({ id: "non-existent" }) },
    );
    expect(missingRes.status).toBe(404);
  });

  it("GET /api/companies/[slug] calculates real aggregations and returns 404 when missing", async () => {
    mockPrisma.company.findUnique.mockResolvedValueOnce({
      id: "comp-meesho",
      name: "Meesho",
      slug: "meesho",
      websiteUrl: "https://www.meesho.io",
      careersUrl: "https://jobs.lever.co/meesho",
      headquartersCity: "Bengaluru",
      indiaHubs: ["Bengaluru"],
      industry: "E-Commerce",
      isVerified: true,
      jobSources: [
        {
          id: "src-1",
          provider: "LEVER",
          boardIdentifier: "meesho",
          verificationStatus: "VERIFIED",
          lastSyncedAt: new Date("2026-11-30T00:00:00.000Z"),
        },
      ],
    });

    mockPrisma.job.count
      .mockResolvedValueOnce(12) // activeJobsCount
      .mockResolvedValueOnce(11) // indiaJobsCount
      .mockResolvedValueOnce(12); // queryActiveJobs totalCount

    mockPrisma.job.groupBy
      .mockResolvedValueOnce([
        { workMode: "ONSITE", _count: { _all: 9 } },
        { workMode: "HYBRID", _count: { _all: 3 } },
      ])
      .mockResolvedValueOnce([
        { city: "Bengaluru", country: "India", _count: { _all: 11 } },
        { city: null, country: "Global", _count: { _all: 1 } },
      ])
      // Facets inside queryActiveJobs:
      .mockResolvedValueOnce([{ city: "Bengaluru", _count: { _all: 11 } }])
      .mockResolvedValueOnce([
        { workMode: "ONSITE", _count: { _all: 9 } },
        { workMode: "HYBRID", _count: { _all: 3 } },
      ]);

    mockPrisma.$queryRaw.mockResolvedValueOnce([
      { skill_name: "Java", normalized_skill: "java", skill_count: BigInt(7) },
      { skill_name: "Kafka", normalized_skill: "kafka", skill_count: BigInt(5) },
    ]);

    mockPrisma.job.aggregate.mockResolvedValueOnce({
      _count: { _all: 0 },
      _min: { salaryMin: null },
      _max: { salaryMax: null },
    });
    mockPrisma.job.findMany
      .mockResolvedValueOnce([]) // salaryCurrencies
      .mockResolvedValueOnce([]); // queryActiveJobs rows

    mockPrisma.jobSkill.groupBy.mockResolvedValueOnce([
      { skillName: "Java", _count: { _all: 7 } },
    ]);
    mockPrisma.company.findMany.mockResolvedValueOnce([
      { slug: "meesho", name: "Meesho", _count: { jobs: 12 } },
    ]);

    const res = await getCompanyBySlugRoute(
      new NextRequest("http://localhost:3000/api/companies/meesho"),
      { params: Promise.resolve({ slug: "meesho" }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      metrics: {
        activeJobsCount: number;
        indiaJobsCount: number;
        workModeDistribution: { onsite: number; hybrid: number; remote: number };
        topSkills: Array<{ skill: string; count: number }>;
        salaryStats: { disclosedCount: number; minSalary: number | null };
      };
    };

    expect(body.metrics.activeJobsCount).toBe(12);
    expect(body.metrics.indiaJobsCount).toBe(11);
    expect(body.metrics.workModeDistribution).toMatchObject({
      onsite: 9,
      hybrid: 3,
      remote: 0,
    });
    expect(body.metrics.topSkills[0]).toMatchObject({ skill: "Java", count: 7 });
    expect(body.metrics.salaryStats.disclosedCount).toBe(0);
    expect(body.metrics.salaryStats.minSalary).toBeNull();

    mockPrisma.company.findUnique.mockResolvedValueOnce(null);
    const notFoundRes = await getCompanyBySlugRoute(
      new NextRequest("http://localhost:3000/api/companies/unknown-co"),
      { params: Promise.resolve({ slug: "unknown-co" }) },
    );
    expect(notFoundRes.status).toBe(404);
  });
});
