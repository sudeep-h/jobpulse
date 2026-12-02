import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockIsGeminiConfigured,
  mockComputeSkillRoiReport,
  mockListUserRoadmaps,
  mockCreateOrGetJobRoadmap,
  mockCreateOrGetSkillRoadmap,
  mockGetRoadmapById,
  mockDeleteRoadmap,
  mockUpdateRoadmapItemStatus,
  mockEnrichRoadmapWithAi,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockIsGeminiConfigured: vi.fn(),
  mockComputeSkillRoiReport: vi.fn(),
  mockListUserRoadmaps: vi.fn(),
  mockCreateOrGetJobRoadmap: vi.fn(),
  mockCreateOrGetSkillRoadmap: vi.fn(),
  mockGetRoadmapById: vi.fn(),
  mockDeleteRoadmap: vi.fn(),
  mockUpdateRoadmapItemStatus: vi.fn(),
  mockEnrichRoadmapWithAi: vi.fn(),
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

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    isGeminiConfigured: mockIsGeminiConfigured,
  };
});

vi.mock("@/lib/matching/skill-roi", () => ({
  computeSkillRoiReport: mockComputeSkillRoiReport,
}));

vi.mock("@/lib/roadmaps/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/roadmaps/service")>();
  return {
    ...actual,
    listUserRoadmaps: mockListUserRoadmaps,
    createOrGetJobRoadmap: mockCreateOrGetJobRoadmap,
    createOrGetSkillRoadmap: mockCreateOrGetSkillRoadmap,
    getRoadmapById: mockGetRoadmapById,
    deleteRoadmap: mockDeleteRoadmap,
    updateRoadmapItemStatus: mockUpdateRoadmapItemStatus,
  };
});

vi.mock("@/lib/roadmaps/ai-enricher", () => ({
  enrichRoadmapWithAi: mockEnrichRoadmapWithAi,
}));

import { GET as getSkillRoiRoute } from "@/app/api/matches/skill-roi/route";
import { GET as getRoadmapRoute, DELETE as deleteRoadmapRoute } from "@/app/api/roadmaps/[id]/route";
import { POST as enrichRoadmapRoute } from "@/app/api/roadmaps/[id]/enrich/route";
import { PATCH as patchItemStatusRoute } from "@/app/api/roadmaps/[id]/items/[itemId]/route";
import { GET as listRoadmapsRoute, POST as createRoadmapRoute } from "@/app/api/roadmaps/route";
import { ForbiddenError, ServiceUnavailableError } from "@/lib/errors";

function authedSession(userId = "user-1") {
  mockAuth.mockResolvedValue({
    user: { id: userId, email: `${userId}@example.com` },
    expires: "2027-01-01T00:00:00.000Z",
  });
}

describe("Roadmaps & Skill ROI API Routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsGeminiConfigured.mockReturnValue(false);
  });

  it("returns 401 and Cache-Control: private, no-store on all routes when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const roiRes = await getSkillRoiRoute(
      new NextRequest("http://localhost:3000/api/matches/skill-roi"),
      { params: Promise.resolve({}) },
    );
    expect(roiRes.status).toBe(401);
    expect(roiRes.headers.get("Cache-Control")).toBe("private, no-store");

    const listRes = await listRoadmapsRoute(
      new NextRequest("http://localhost:3000/api/roadmaps"),
      { params: Promise.resolve({}) },
    );
    expect(listRes.status).toBe(401);
    expect(listRes.headers.get("Cache-Control")).toBe("private, no-store");

    const postRes = await createRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "skill", targetSkill: "PostgreSQL" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("Cache-Control")).toBe("private, no-store");

    const detailRes = await getRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1"),
      { params: Promise.resolve({ id: "rm-1" }) },
    );
    expect(detailRes.status).toBe(401);
    expect(detailRes.headers.get("Cache-Control")).toBe("private, no-store");

    const patchRes = await patchItemStatusRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1/items/item-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: Promise.resolve({ id: "rm-1", itemId: "item-1" }) },
    );
    expect(patchRes.status).toBe(401);
    expect(patchRes.headers.get("Cache-Control")).toBe("private, no-store");

    const enrichRes = await enrichRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1/enrich", { method: "POST" }),
      { params: Promise.resolve({ id: "rm-1" }) },
    );
    expect(enrichRes.status).toBe(401);
    expect(enrichRes.headers.get("Cache-Control")).toBe("private, no-store");

    const delRes = await deleteRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "rm-1" }) },
    );
    expect(delRes.status).toBe(401);
    expect(delRes.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("enforces 403 cross-user isolation on roadmap and ROI endpoints", async () => {
    authedSession("user-attacker");
    mockComputeSkillRoiReport.mockRejectedValue(new ForbiddenError());
    mockGetRoadmapById.mockRejectedValue(new ForbiddenError());
    mockUpdateRoadmapItemStatus.mockRejectedValue(new ForbiddenError());
    mockDeleteRoadmap.mockRejectedValue(new ForbiddenError());

    const roiRes = await getSkillRoiRoute(
      new NextRequest("http://localhost:3000/api/matches/skill-roi?resumeVersionId=rv-victim"),
      { params: Promise.resolve({}) },
    );
    expect(roiRes.status).toBe(403);
    expect(roiRes.headers.get("Cache-Control")).toBe("private, no-store");

    const detailRes = await getRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-victim"),
      { params: Promise.resolve({ id: "rm-victim" }) },
    );
    expect(detailRes.status).toBe(403);

    const patchRes = await patchItemStatusRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-victim/items/item-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: Promise.resolve({ id: "rm-victim", itemId: "item-1" }) },
    );
    expect(patchRes.status).toBe(403);

    const delRes = await deleteRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-victim", { method: "DELETE" }),
      { params: Promise.resolve({ id: "rm-victim" }) },
    );
    expect(delRes.status).toBe(403);
  });

  it("validates payloads with Zod on POST /api/roadmaps and PATCH item status", async () => {
    authedSession("user-1");

    const badCreateRes = await createRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "job", jobId: "" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(badCreateRes.status).toBe(400);
    expect(badCreateRes.headers.get("Cache-Control")).toBe("private, no-store");

    const badPatchRes = await patchItemStatusRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1/items/item-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "INVALID_STATUS" }),
      }),
      { params: Promise.resolve({ id: "rm-1", itemId: "item-1" }) },
    );
    expect(badPatchRes.status).toBe(400);
    expect(badPatchRes.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("supports job & skill roadmap creation, item status updates, and graceful Gemini fallback", async () => {
    authedSession("user-1");

    const mockJobRoadmap = { id: "rm-job-1", jobId: "job-1", title: "Backend — Acme" };
    mockCreateOrGetJobRoadmap.mockResolvedValue(mockJobRoadmap);
    const jobCreateRes = await createRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "job", jobId: "job-1", resumeVersionId: "rv-1" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(jobCreateRes.status).toBe(200);
    expect(jobCreateRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mockCreateOrGetJobRoadmap).toHaveBeenCalledWith("user-1", {
      jobId: "job-1",
      resumeVersionId: "rv-1",
      regenerate: undefined,
    });

    const mockSkillRoadmap = { id: "rm-skill-1", targetSkill: "PostgreSQL" };
    mockCreateOrGetSkillRoadmap.mockResolvedValue(mockSkillRoadmap);
    const skillCreateRes = await createRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "skill", targetSkill: "PostgreSQL" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(skillCreateRes.status).toBe(200);
    expect(mockCreateOrGetSkillRoadmap).toHaveBeenCalledWith("user-1", {
      targetSkill: "PostgreSQL",
      resumeVersionId: undefined,
      regenerate: undefined,
    });

    mockUpdateRoadmapItemStatus.mockResolvedValue({
      item: { id: "item-1", status: "COMPLETED" },
      completionPercent: 100,
      completedItems: 1,
      totalItems: 1,
      remainingEstimatedHours: 0,
    });
    const patchRes = await patchItemStatusRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1/items/item-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: Promise.resolve({ id: "rm-1", itemId: "item-1" }) },
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).completionPercent).toBe(100);

    mockEnrichRoadmapWithAi.mockRejectedValue(
      new ServiceUnavailableError(
        "AI tailoring is not configured in this environment. Deterministic study plan remains active.",
      ),
    );
    const enrichRes = await enrichRoadmapRoute(
      new NextRequest("http://localhost:3000/api/roadmaps/rm-1/enrich", { method: "POST" }),
      { params: Promise.resolve({ id: "rm-1" }) },
    );
    expect(enrichRes.status).toBe(503);
    expect(enrichRes.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
