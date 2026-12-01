import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockPrisma,
  mockIsGeminiConfigured,
  mockRunAiDeepAnalysis,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    resumeVersion: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    userProfile: {
      findUnique: vi.fn(),
    },
    job: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    resumeJobMatch: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
  },
  mockIsGeminiConfigured: vi.fn(),
  mockRunAiDeepAnalysis: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => {}),
  };
});

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    isGeminiConfigured: mockIsGeminiConfigured,
  };
});

vi.mock("@/lib/matching/ai-analyzer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/matching/ai-analyzer")>();
  return {
    ...actual,
    runAiDeepAnalysis: mockRunAiDeepAnalysis,
  };
});

import { GET as getJobMatchRoute } from "@/app/api/jobs/[id]/match/route";
import { POST as postAiMatchRoute } from "@/app/api/jobs/[id]/match/ai/route";
import { POST as postBatchMatchRoute } from "@/app/api/matches/batch/route";

function makeResumeVersion(userId = "user-1") {
  return {
    id: "res-ver-1",
    userId,
    label: "Backend Node.js",
    isDefault: true,
    extractedSkills: [
      { name: "Node.js", source: "experience" },
      { name: "PostgreSQL", source: "experience" },
    ],
    totalExperienceYears: 4,
    detectedRoles: ["Backend Engineer"],
    extractedText: "Backend Engineer with 4 years of Node.js and PostgreSQL.",
  };
}

function makeJob(id = "job-1") {
  return {
    id,
    title: "Backend Engineer",
    locationRaw: "Bengaluru, India",
    city: "Bengaluru",
    country: "India",
    workMode: "HYBRID",
    experienceMinYears: 3,
    experienceMaxYears: 6,
    descriptionText: "Requirements:\n- Node.js, PostgreSQL",
    company: { name: "Acme India" },
    skills: [
      { skillName: "Node.js", isRequired: true },
      { skillName: "PostgreSQL", isRequired: true },
    ],
  };
}

describe("Matching API Routes (/api/jobs/[id]/match*, /api/matches/batch)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsGeminiConfigured.mockReturnValue(true);
  });

  it("returns 401 and Cache-Control: private, no-store on all matching routes when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const getRes = await getJobMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match"),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("Cache-Control")).toBe("private, no-store");

    const aiRes = await postAiMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match/ai", { method: "POST" }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(aiRes.status).toBe(401);
    expect(aiRes.headers.get("Cache-Control")).toBe("private, no-store");

    const batchRes = await postBatchMatchRoute(
      new NextRequest("http://localhost:3000/api/matches/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: ["job-1"] }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(batchRes.status).toBe(401);
    expect(batchRes.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("enforces 403 cross-user isolation when accessing another user's resumeVersionId", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-attacker", email: "attacker@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    mockPrisma.resumeVersion.findUnique.mockResolvedValue(makeResumeVersion("user-victim"));

    const getRes = await getJobMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match?resumeVersionId=res-ver-1"),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(getRes.status).toBe(403);
    expect(getRes.headers.get("Cache-Control")).toBe("private, no-store");

    const aiRes = await postAiMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeVersionId: "res-ver-1" }),
      }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(aiRes.status).toBe(403);
    expect(mockRunAiDeepAnalysis).not.toHaveBeenCalled();

    const batchRes = await postBatchMatchRoute(
      new NextRequest("http://localhost:3000/api/matches/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: ["job-1"], resumeVersionId: "res-ver-1" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(batchRes.status).toBe(403);
  });

  it("validates batch size (1..50) and returns lightweight summaries with private, no-store", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    const emptyRes = await postBatchMatchRoute(
      new NextRequest("http://localhost:3000/api/matches/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: [] }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(emptyRes.status).toBe(400);

    const tooManyIds = Array.from({ length: 51 }, (_, i) => `job-${i}`);
    const overRes = await postBatchMatchRoute(
      new NextRequest("http://localhost:3000/api/matches/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: tooManyIds }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(overRes.status).toBe(400);

    mockPrisma.resumeVersion.findFirst.mockResolvedValueOnce(makeResumeVersion("user-1"));
    mockPrisma.job.findMany.mockResolvedValueOnce([makeJob("job-1")]);
    mockPrisma.userProfile.findUnique.mockResolvedValueOnce(null);

    const okRes = await postBatchMatchRoute(
      new NextRequest("http://localhost:3000/api/matches/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: ["job-1"] }),
      }),
      { params: Promise.resolve({}) },
    );
    const body = (await okRes.json()) as {
      resumeId: string;
      matches: Array<{ jobId: string; overallScore: number; matchedCount: number; totalRequired: number }>;
    };

    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body.resumeId).toBe("res-ver-1");
    expect(body.matches[0]).toMatchObject({
      jobId: "job-1",
      overallScore: 100,
      matchedCount: 2,
      totalRequired: 2,
    });
  });

  it("enforces daily AI cap (10/day), reuses cached AI without burning quota, and degrades gracefully when Gemini is unconfigured", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    mockPrisma.resumeVersion.findFirst.mockResolvedValue(makeResumeVersion("user-1"));
    mockPrisma.resumeVersion.findUnique.mockResolvedValue(makeResumeVersion("user-1"));
    mockPrisma.job.findUnique.mockResolvedValue(makeJob("job-1"));
    mockPrisma.userProfile.findUnique.mockResolvedValue(null);
    mockPrisma.resumeJobMatch.upsert.mockResolvedValue({ id: "match-1" });

    // 1) Graceful degradation when Gemini is unconfigured
    mockIsGeminiConfigured.mockReturnValue(false);
    mockPrisma.resumeJobMatch.findUnique.mockResolvedValue(null);
    mockPrisma.resumeJobMatch.count.mockResolvedValue(0);

    const getWhileUnconfigured = await getJobMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match"),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(getWhileUnconfigured.status).toBe(200);
    const getBody = (await getWhileUnconfigured.json()) as { aiConfigured: boolean };
    expect(getBody.aiConfigured).toBe(false);

    const aiWhileUnconfigured = await postAiMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match/ai", { method: "POST" }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(aiWhileUnconfigured.status).toBe(503);
    expect(aiWhileUnconfigured.headers.get("Cache-Control")).toBe("private, no-store");

    // 2) Daily cap reached (10/10) -> 429
    mockIsGeminiConfigured.mockReturnValue(true);
    mockPrisma.resumeJobMatch.count.mockResolvedValue(10);

    const cappedRes = await postAiMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match/ai", { method: "POST" }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(cappedRes.status).toBe(429);
    expect(mockRunAiDeepAnalysis).not.toHaveBeenCalled();

    // 3) Cached AI analysis returns 200 without calling Gemini even when quota is 10/10
    mockPrisma.resumeJobMatch.findUnique.mockResolvedValue({
      id: "match-1",
      aiAnalysisJson: {
        fitVerdict: "Strong Fit",
        contextualAdjustment: 3,
        verifiedStrengths: [
          { point: "Production Node.js & Postgres", resumeEvidence: "4 years of Node.js" },
        ],
        implicitGaps: [],
        resumeTailoringTips: ["Quantify API throughput metrics."],
      },
      aiGeneratedAt: new Date("2026-12-01T12:00:00.000Z"),
    });

    const cachedRes = await postAiMatchRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/match/ai", { method: "POST" }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(cachedRes.status).toBe(200);
    expect(mockRunAiDeepAnalysis).not.toHaveBeenCalled();
  });
});
