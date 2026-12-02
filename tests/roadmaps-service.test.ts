import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockGetOrComputeJobMatch, mockTx } = vi.hoisted(() => {
  const tx = {
    learningRoadmap: {
      create: vi.fn(),
      delete: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    learningRoadmapItem: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
  };

  return {
    mockTx: tx,
    mockPrisma: {
      user: {
        findUnique: vi.fn(),
      },
      resumeVersion: {
        findUnique: vi.fn(),
        findFirst: vi.fn(),
      },
      job: {
        findUnique: vi.fn(),
      },
      learningRoadmap: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
    mockGetOrComputeJobMatch: vi.fn(),
  };
});

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

vi.mock("@/lib/matching/service", () => ({
  getOrComputeJobMatch: mockGetOrComputeJobMatch,
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    isGeminiConfigured: () => false,
  };
});

import { resolveCurriculumForSkill } from "@/lib/roadmaps/curriculum-catalog";
import {
  createOrGetJobRoadmap,
  createOrGetSkillRoadmap,
  updateRoadmapItemStatus,
} from "@/lib/roadmaps/service";

describe("Roadmap Curriculum Catalog & Domain Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue({ id: "user-1" });
  });

  it("selects transferable bridge curriculum and fallback template for unlisted skills", () => {
    const bridgeModule = resolveCurriculumForSkill("PostgreSQL", {
      bridgeFromSkill: "MongoDB",
    });
    expect(bridgeModule.skillName).toBe("PostgreSQL");
    expect(bridgeModule.bridgeFromSkill).toBe("MongoDB");
    expect(bridgeModule.title).toContain("MongoDB");
    expect(bridgeModule.estimatedHours).toBe(7);
    expect(bridgeModule.resources.length).toBeGreaterThanOrEqual(2);

    const fallbackModule = resolveCurriculumForSkill("DuckDB");
    expect(fallbackModule.skillName).toBe("DuckDB");
    expect(fallbackModule.bridgeFromSkill).toBeNull();
    expect(fallbackModule.estimatedHours).toBe(8);
    expect(fallbackModule.suggestedProject).toContain("DuckDB");
    expect(fallbackModule.resources.length).toBe(3);
  });

  it("orders job roadmap items cleanly as P0_REQUIRED -> P1_TRANSFERABLE -> P2_PREFERRED", async () => {
    mockPrisma.resumeVersion.findFirst.mockResolvedValue({
      id: "rv-1",
      resumeId: "res-1",
      label: "Backend v1",
      extractedSkills: [
        { name: "Node.js", source: "experience" },
        { name: "MongoDB", source: "experience" },
      ],
    });
    mockPrisma.learningRoadmap.findFirst.mockResolvedValue(null);
    mockPrisma.job.findUnique.mockResolvedValue({
      id: "job-1",
      title: "Senior Backend Engineer",
      company: { name: "Razorpay" },
    });
    mockGetOrComputeJobMatch.mockResolvedValue({
      resume: { id: "rv-1", label: "Backend v1", isDefault: true },
      match: {
        overallScore: 62,
        tier: "good",
        categoryScores: {
          requiredSkills: 50,
          preferredSkills: 0,
          experience: 100,
          role: 90,
          location: 100,
        },
        requiredSkillsWeight: 50,
        preferredSkillsWeight: 15,
        matchedSkills: ["Node.js"],
        partialSkills: [{ jobSkill: "PostgreSQL", resumeSkill: "MongoDB" }],
        missingRequiredSkills: ["Docker"],
        missingPreferredSkills: ["Redis"],
        requiredSkillsCount: 3,
        preferredSkillsCount: 1,
        experienceSummary: "Good experience fit",
        reasons: ["Covers 2 of 3 required skills."],
      },
      aiAnalysis: null,
      aiGeneratedAt: null,
      aiQuota: { used: 0, limit: 10, remaining: 10 },
      aiConfigured: false,
    });

    mockTx.learningRoadmap.create.mockImplementation(async ({ data }) => {
      const now = new Date("2026-12-02T10:00:00.000Z");
      return {
        id: "rm-1",
        userId: data.userId,
        resumeId: data.resumeId,
        resumeVersionId: data.resumeVersionId,
        jobId: data.jobId,
        targetSkill: data.targetSkill,
        title: data.title,
        targetRole: data.targetRole,
        summary: data.summary,
        totalEstimatedHours: data.totalEstimatedHours,
        completionPercent: 0,
        aiEnrichedAt: null,
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
        job: {
          id: "job-1",
          title: "Senior Backend Engineer",
          locationRaw: "Bengaluru, India",
          workMode: "HYBRID",
          company: { name: "Razorpay", slug: "razorpay" },
        },
        resumeVersion: { id: "rv-1", label: "Backend v1" },
        items: data.items.create.map(
          (item: Record<string, unknown>, idx: number) => ({
            id: `item-${idx + 1}`,
            roadmapId: "rm-1",
            userId: data.userId,
            skillName: item.skillName,
            normalizedSkill: item.normalizedSkill,
            priority: item.priority,
            priorityOrder: item.priorityOrder,
            sortOrder: item.sortOrder,
            title: item.title,
            description: item.description,
            bridgeFromSkill: item.bridgeFromSkill,
            suggestedProject: item.suggestedProject,
            resourcesJson: item.resourcesJson,
            estimatedHours: item.estimatedHours,
            resourceTitle: item.resourceTitle,
            resourceUrl: item.resourceUrl,
            rationale: item.rationale,
            status: "NOT_STARTED",
            completedAt: null,
            createdAt: now,
            updatedAt: now,
          }),
        ),
      };
    });

    const roadmap = await createOrGetJobRoadmap("user-1", { jobId: "job-1" });

    expect(roadmap.items).toHaveLength(3);
    expect(roadmap.items.map((i) => i.priority)).toEqual([
      "P0_REQUIRED",
      "P1_TRANSFERABLE",
      "P2_PREFERRED",
    ]);
    expect(roadmap.items.map((i) => i.skillName)).toEqual([
      "Docker",
      "PostgreSQL",
      "Redis",
    ]);
    expect(roadmap.items[1].bridgeFromSkill).toBe("MongoDB");
    expect(roadmap.totalEstimatedHours).toBe(8 + 7 + 8);
  });

  it("creates a compact interview-prep module when the resume matches 100% of skills", async () => {
    mockPrisma.resumeVersion.findFirst.mockResolvedValue({
      id: "rv-1",
      resumeId: "res-1",
      label: "Backend v1",
      extractedSkills: [{ name: "Node.js", source: "experience" }],
    });
    mockPrisma.learningRoadmap.findFirst.mockResolvedValue(null);
    mockPrisma.job.findUnique.mockResolvedValue({
      id: "job-perfect",
      title: "Staff Node.js Engineer",
      company: { name: "Zerodha" },
    });
    mockGetOrComputeJobMatch.mockResolvedValue({
      resume: { id: "rv-1", label: "Backend v1", isDefault: true },
      match: {
        overallScore: 95,
        tier: "strong",
        categoryScores: {
          requiredSkills: 100,
          preferredSkills: 100,
          experience: 100,
          role: 90,
          location: 100,
        },
        requiredSkillsWeight: 65,
        preferredSkillsWeight: 0,
        matchedSkills: ["Node.js"],
        partialSkills: [],
        missingRequiredSkills: [],
        missingPreferredSkills: [],
        requiredSkillsCount: 1,
        preferredSkillsCount: 0,
        experienceSummary: "Strong fit",
        reasons: ["Covers 1 of 1 required skills."],
      },
      aiAnalysis: null,
      aiGeneratedAt: null,
      aiQuota: { used: 0, limit: 10, remaining: 10 },
      aiConfigured: false,
    });

    mockTx.learningRoadmap.create.mockImplementation(async ({ data }) => {
      const now = new Date("2026-12-02T10:00:00.000Z");
      return {
        id: "rm-perfect",
        userId: data.userId,
        resumeId: data.resumeId,
        resumeVersionId: data.resumeVersionId,
        jobId: data.jobId,
        targetSkill: null,
        title: data.title,
        targetRole: data.targetRole,
        summary: data.summary,
        totalEstimatedHours: data.totalEstimatedHours,
        completionPercent: 0,
        aiEnrichedAt: null,
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
        job: {
          id: "job-perfect",
          title: "Staff Node.js Engineer",
          locationRaw: "Bengaluru",
          workMode: "HYBRID",
          company: { name: "Zerodha", slug: "zerodha" },
        },
        resumeVersion: { id: "rv-1", label: "Backend v1" },
        items: data.items.create.map((item: Record<string, unknown>, idx: number) => ({
          id: `item-${idx + 1}`,
          roadmapId: "rm-perfect",
          userId: data.userId,
          ...item,
          status: "NOT_STARTED",
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        })),
      };
    });

    const roadmap = await createOrGetJobRoadmap("user-1", { jobId: "job-perfect" });
    expect(roadmap.items).toHaveLength(1);
    expect(roadmap.items[0].skillName).toBe("Interview Preparation");
    expect(roadmap.items[0].priority).toBe("P0_REQUIRED");
  });

  it("deduplicates existing skill roadmaps and builds bridge + capstone when creating new", async () => {
    mockPrisma.resumeVersion.findFirst.mockResolvedValue({
      id: "rv-1",
      resumeId: "res-1",
      label: "Backend v1",
      extractedSkills: [{ name: "Docker", source: "experience" }],
    });
    mockPrisma.learningRoadmap.findFirst.mockResolvedValue(null);

    mockTx.learningRoadmap.create.mockImplementation(async ({ data }) => {
      const now = new Date("2026-12-02T10:00:00.000Z");
      return {
        id: "rm-k8s",
        userId: data.userId,
        resumeId: data.resumeId,
        resumeVersionId: data.resumeVersionId,
        jobId: null,
        targetSkill: data.targetSkill,
        title: data.title,
        targetRole: data.targetRole,
        summary: data.summary,
        totalEstimatedHours: data.totalEstimatedHours,
        completionPercent: 0,
        aiEnrichedAt: null,
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
        job: null,
        resumeVersion: { id: "rv-1", label: "Backend v1" },
        items: data.items.create.map((item: Record<string, unknown>, idx: number) => ({
          id: `item-${idx + 1}`,
          roadmapId: "rm-k8s",
          userId: data.userId,
          ...item,
          status: "NOT_STARTED",
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        })),
      };
    });

    const created = await createOrGetSkillRoadmap("user-1", { targetSkill: "Kubernetes" });
    expect(created.targetSkill).toBe("Kubernetes");
    expect(created.items).toHaveLength(2);
    expect(created.items[0].priority).toBe("P1_TRANSFERABLE");
    expect(created.items[0].bridgeFromSkill).toBe("Docker");
    expect(created.items[1].title).toContain("Capstone");

    // Second call with existing row returns cached roadmap without creating a duplicate
    mockPrisma.learningRoadmap.findFirst.mockResolvedValue({
      id: "rm-k8s",
      userId: "user-1",
      resumeId: "res-1",
      resumeVersionId: "rv-1",
      jobId: null,
      targetSkill: "Kubernetes",
      title: created.title,
      targetRole: "Kubernetes",
      summary: created.summary,
      totalEstimatedHours: created.totalEstimatedHours,
      completionPercent: 0,
      aiEnrichedAt: null,
      status: "ACTIVE",
      createdAt: new Date("2026-12-02T10:00:00.000Z"),
      updatedAt: new Date("2026-12-02T10:00:00.000Z"),
      job: null,
      resumeVersion: { id: "rv-1", label: "Backend v1" },
      items: [],
    });

    const deduped = await createOrGetSkillRoadmap("user-1", { targetSkill: "k8s" });
    expect(deduped.id).toBe("rm-k8s");
    expect(mockTx.learningRoadmap.create).toHaveBeenCalledTimes(1);
  });

  it("atomically updates item status, completedAt, and recalculates completionPercent", async () => {
    const now = new Date("2026-12-02T12:00:00.000Z");
    mockTx.learningRoadmap.findUnique.mockResolvedValue({ id: "rm-1", userId: "user-1" });
    mockTx.learningRoadmapItem.findUnique.mockResolvedValue({
      id: "item-1",
      roadmapId: "rm-1",
      userId: "user-1",
      skillName: "Docker",
      normalizedSkill: "docker",
      priority: "P0_REQUIRED",
      priorityOrder: 0,
      sortOrder: 0,
      title: "Docker",
      description: "Learn Docker",
      bridgeFromSkill: null,
      suggestedProject: "Containerize app",
      resourcesJson: [],
      estimatedHours: 8,
      status: "NOT_STARTED",
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    mockTx.learningRoadmapItem.update.mockResolvedValue({
      id: "item-1",
      roadmapId: "rm-1",
      userId: "user-1",
      skillName: "Docker",
      normalizedSkill: "docker",
      priority: "P0_REQUIRED",
      priorityOrder: 0,
      sortOrder: 0,
      title: "Docker",
      description: "Learn Docker",
      bridgeFromSkill: null,
      suggestedProject: "Containerize app",
      resourcesJson: [],
      estimatedHours: 8,
      status: "COMPLETED",
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    mockTx.learningRoadmapItem.findMany.mockResolvedValue([
      { status: "COMPLETED", estimatedHours: 8 },
      { status: "NOT_STARTED", estimatedHours: 12 },
    ]);
    mockTx.learningRoadmap.update.mockResolvedValue({});

    const result = await updateRoadmapItemStatus("user-1", "rm-1", "item-1", "COMPLETED");

    expect(result.completionPercent).toBe(50);
    expect(result.completedItems).toBe(1);
    expect(result.totalItems).toBe(2);
    expect(result.remainingEstimatedHours).toBe(12);
    expect(result.item.status).toBe("COMPLETED");
    expect(result.item.completedAt).not.toBeNull();
    expect(mockTx.learningRoadmap.update).toHaveBeenCalledWith({
      where: { id: "rm-1" },
      data: { completionPercent: 50, status: "ACTIVE" },
    });
  });
});
