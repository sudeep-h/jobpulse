import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockPrisma,
  mockIsGeminiConfigured,
  mockCallGeminiJson,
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
    },
    resumeJobMatch: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
  },
  mockIsGeminiConfigured: vi.fn(),
  mockCallGeminiJson: vi.fn(),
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

vi.mock("@/lib/gemini", () => ({
  callGeminiJson: mockCallGeminiJson,
}));

import {
  GET as getApplyKitRoute,
  POST as postApplyKitRoute,
} from "@/app/api/jobs/[id]/apply-kit/route";

function makeResumeVersion(userId = "user-1") {
  return {
    id: "rv-1",
    userId,
    label: "Backend Resume",
    isDefault: true,
    extractedSkills: [
      { name: "Node.js", source: "experience" },
      { name: "PostgreSQL", source: "experience" },
    ],
    totalExperienceYears: 4,
    detectedRoles: ["Backend Engineer"],
    extractedText: "- Built Node.js microservices backed by PostgreSQL handling 50k rpm.",
  };
}

function makeJob(id = "job-1") {
  return {
    id,
    title: "Senior Backend Engineer",
    locationRaw: "Bengaluru, India",
    city: "Bengaluru",
    country: "India",
    workMode: "HYBRID",
    experienceMinYears: 3,
    experienceMaxYears: 6,
    descriptionText: "Requirements:\n- Node.js, PostgreSQL, Docker",
    company: { name: "Acme India" },
    skills: [
      { skillName: "Node.js", isRequired: true },
      { skillName: "PostgreSQL", isRequired: true },
      { skillName: "Docker", isRequired: true },
    ],
  };
}

const VALID_KIT = {
  bulletDiffs: [
    {
      originalBullet: "Built Node.js microservices backed by PostgreSQL handling 50k rpm.",
      suggestedBullet:
        "Architected high-throughput Node.js and PostgreSQL services sustaining 50k rpm.",
      targetSkill: "Node.js",
      rationale: "Highlights verified production throughput aligned with backend ownership.",
    },
  ],
  referralDm: {
    subject: "Referral request: Senior Backend Engineer at Acme India",
    message:
      "Hi! I noticed Acme India is hiring a Senior Backend Engineer. I bring 4 years of Node.js and PostgreSQL production experience and am available in 30 days. Would appreciate a quick look!",
  },
  recruiterPitch:
    "Backend engineer with 4 years of Node.js and PostgreSQL scale experience excited about Acme India's platform team.",
  checklist: [
    "Highlight your Node.js and PostgreSQL services near the top.",
    "Prepare Docker containerization examples before the technical screen.",
  ],
};

describe("Apply-Ready Kit API & Service (/api/jobs/[id]/apply-kit)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsGeminiConfigured.mockReturnValue(true);
    mockPrisma.userProfile.findUnique.mockResolvedValue(null);
    mockPrisma.resumeJobMatch.upsert.mockResolvedValue({ id: "match-1" });
    mockPrisma.resumeJobMatch.update.mockResolvedValue({ id: "match-1" });
  });

  it("enforces 401 unauthenticated and 403 cross-user ownership isolation", async () => {
    mockAuth.mockResolvedValue(null);
    const unauthRes = await postApplyKitRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/apply-kit", { method: "POST" }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("Cache-Control")).toBe("private, no-store");

    mockAuth.mockResolvedValue({
      user: { id: "user-attacker", email: "attacker@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.resumeVersion.findUnique.mockResolvedValue(makeResumeVersion("user-victim"));

    const forbiddenRes = await getApplyKitRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/apply-kit?resumeVersionId=rv-1"),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    expect(forbiddenRes.status).toBe(403);
    expect(mockCallGeminiJson).not.toHaveBeenCalled();
  });

  it("returns cached Apply-Ready Kit without calling Gemini or burning shared quota", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.resumeVersion.findFirst.mockResolvedValue(makeResumeVersion("user-1"));
    mockPrisma.job.findUnique.mockResolvedValue(makeJob("job-1"));
    // Even if daily quota is exhausted (5 + 5 = 10), cache hit still succeeds
    mockPrisma.resumeJobMatch.count.mockResolvedValue(5);
    mockPrisma.resumeJobMatch.findUnique.mockResolvedValue({
      id: "match-1",
      aiAnalysisJson: null,
      aiGeneratedAt: null,
      applyKitJson: VALID_KIT,
      applyKitGeneratedAt: new Date("2026-12-02T10:00:00.000Z"),
    });

    const res = await postApplyKitRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/apply-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noticePeriod: "30 days" }),
      }),
      { params: Promise.resolve({ id: "job-1" }) },
    );

    const body = (await res.json()) as {
      kit: typeof VALID_KIT;
      generatedAt: string;
    };
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body.kit.referralDm.subject).toBe(VALID_KIT.referralDm.subject);
    expect(body.generatedAt).toBe("2026-12-02T10:00:00.000Z");
    expect(mockCallGeminiJson).not.toHaveBeenCalled();
  });

  it("enforces shared daily AI quota (429) across AI analyses + Apply-Ready Kits", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.resumeVersion.findFirst.mockResolvedValue(makeResumeVersion("user-1"));
    mockPrisma.job.findUnique.mockResolvedValue(makeJob("job-1"));
    mockPrisma.resumeJobMatch.findUnique.mockResolvedValue(null);
    // 5 AI analyses + 5 Apply-Ready Kits = 10/10 shared daily quota used
    mockPrisma.resumeJobMatch.count.mockResolvedValue(5);

    const cappedRes = await postApplyKitRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/apply-kit", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "job-1" }) },
    );

    expect(cappedRes.status).toBe(429);
    expect(cappedRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mockCallGeminiJson).not.toHaveBeenCalled();
  });

  it("degrades gracefully with deterministic fallback checklist when Gemini is unconfigured, and caches fresh generation", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.resumeVersion.findFirst.mockResolvedValue(makeResumeVersion("user-1"));
    mockPrisma.resumeVersion.findUnique.mockResolvedValue(makeResumeVersion("user-1"));
    mockPrisma.job.findUnique.mockResolvedValue(makeJob("job-1"));
    mockPrisma.resumeJobMatch.findUnique.mockResolvedValue(null);
    mockPrisma.resumeJobMatch.count.mockResolvedValue(1); // 1 + 1 = 2/10 used

    // 1) Unconfigured Gemini -> returns 200 with kit: null and deterministic fallbackChecklist
    mockIsGeminiConfigured.mockReturnValue(false);
    const fallbackRes = await postApplyKitRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/apply-kit", { method: "POST" }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    const fallbackBody = (await fallbackRes.json()) as {
      kit: null;
      fallbackChecklist: string[];
      aiConfigured: boolean;
      notice: string;
    };
    expect(fallbackRes.status).toBe(200);
    expect(fallbackBody.kit).toBeNull();
    expect(fallbackBody.aiConfigured).toBe(false);
    expect(fallbackBody.fallbackChecklist.length).toBeGreaterThanOrEqual(2);
    expect(fallbackBody.notice).toContain("not configured");

    // 2) Configured Gemini -> generates, caches on ResumeJobMatch, increments quota
    mockIsGeminiConfigured.mockReturnValue(true);
    mockCallGeminiJson.mockResolvedValue({ ok: true, data: VALID_KIT });

    const generatedRes = await postApplyKitRoute(
      new NextRequest("http://localhost:3000/api/jobs/job-1/apply-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noticePeriod: "30 days" }),
      }),
      { params: Promise.resolve({ id: "job-1" }) },
    );
    const generatedBody = (await generatedRes.json()) as {
      kit: typeof VALID_KIT;
      aiQuota: { used: number; remaining: number };
    };
    expect(generatedRes.status).toBe(200);
    expect(generatedBody.kit.recruiterPitch).toBe(VALID_KIT.recruiterPitch);
    expect(generatedBody.aiQuota.used).toBe(3);
    expect(generatedBody.aiQuota.remaining).toBe(7);
    expect(mockPrisma.resumeJobMatch.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          resumeVersionId_jobId: {
            resumeVersionId: "rv-1",
            jobId: "job-1",
          },
        },
        data: expect.objectContaining({
          applyKitJson: VALID_KIT,
          applyKitGeneratedAt: expect.any(Date),
        }),
      }),
    );
  });
});
