import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockPrisma } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockPrisma: {
    user: {
      findUnique: vi.fn(),
    },
    userProfile: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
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

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

import { GET as getProfileRoute, PATCH as patchProfileRoute } from "@/app/api/profile/route";

describe("GET & PATCH /api/profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/profile returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost:3000/api/profile");
    const res = await getProfileRoute(req, { params: Promise.resolve({}) });
    const body = (await res.json()) as { error: { code: string } };

    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("PATCH /api/profile returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost:3000/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ headline: "Backend Engineer" }),
    });
    const res = await patchProfileRoute(req, { params: Promise.resolve({}) });
    const body = (await res.json()) as { error: { code: string } };

    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("GET /api/profile returns 200 scoped only to session.user.id", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-123", email: "sudeep@example.com", name: "Sudeep" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: "user-123",
      name: "Sudeep",
      email: "sudeep@example.com",
      image: "https://lh3.googleusercontent.com/a/avatar",
    });

    mockPrisma.userProfile.upsert.mockResolvedValueOnce({
      id: "prof-1",
      userId: "user-123",
      headline: "Senior Backend Engineer",
      yearsOfExperience: 4,
      preferredLocations: ["Bengaluru", "Remote (India)"],
      preferredWorkModes: ["HYBRID", "REMOTE"],
      preferredWorkMode: "HYBRID",
      targetRoles: ["Backend Engineer", "Platform Engineer"],
      targetRole: "Backend Engineer",
      updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    });

    const req = new NextRequest("http://localhost:3000/api/profile");
    const res = await getProfileRoute(req, { params: Promise.resolve({}) });
    const body = (await res.json()) as {
      user: { id: string; email: string };
      profile: {
        userId: string;
        headline: string;
        experienceYears: number;
        preferredLocations: string[];
        preferredWorkModes: string[];
        targetRoles: string[];
      };
    };

    expect(res.status).toBe(200);
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-123" } }),
    );
    expect(mockPrisma.userProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-123" } }),
    );
    expect(body.user.id).toBe("user-123");
    expect(body.profile.userId).toBe("user-123");
    expect(body.profile.experienceYears).toBe(4);
    expect(body.profile.preferredWorkModes).toEqual(["HYBRID", "REMOTE"]);
    expect(body.profile.targetRoles).toEqual([
      "Backend Engineer",
      "Platform Engineer",
    ]);
  });

  it("PATCH /api/profile updates only the authenticated user's profile and returns 200", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-123", email: "sudeep@example.com", name: "Sudeep" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: "user-123",
      name: "Sudeep",
      email: "sudeep@example.com",
      image: null,
    });
    mockPrisma.userProfile.findUnique.mockResolvedValueOnce({
      userId: "user-123",
    });
    mockPrisma.userProfile.upsert.mockResolvedValueOnce({
      id: "prof-1",
      userId: "user-123",
      headline: "Staff Systems Engineer",
      yearsOfExperience: 6.5,
      preferredLocations: ["Bengaluru", "Hyderabad"],
      preferredWorkModes: ["REMOTE", "HYBRID"],
      preferredWorkMode: "REMOTE",
      targetRoles: ["Staff Backend Engineer"],
      targetRole: "Staff Backend Engineer",
      updatedAt: new Date("2026-12-01T00:10:00.000Z"),
    });

    const req = new NextRequest("http://localhost:3000/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        headline: "Staff Systems Engineer",
        experienceYears: 6.5,
        preferredLocations: ["Bengaluru", "Hyderabad", "bengaluru"],
        preferredWorkModes: ["REMOTE", "HYBRID"],
        targetRoles: ["Staff Backend Engineer"],
      }),
    });

    const res = await patchProfileRoute(req, { params: Promise.resolve({}) });
    const body = (await res.json()) as {
      profile: {
        userId: string;
        headline: string;
        experienceYears: number;
        preferredLocations: string[];
        preferredWorkModes: string[];
        targetRoles: string[];
      };
    };

    expect(res.status).toBe(200);
    expect(mockPrisma.userProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-123" },
        update: expect.objectContaining({
          headline: "Staff Systems Engineer",
          yearsOfExperience: 6.5,
          preferredLocations: ["Bengaluru", "Hyderabad"],
          preferredWorkModes: ["REMOTE", "HYBRID"],
          targetRoles: ["Staff Backend Engineer"],
        }),
      }),
    );
    expect(body.profile.userId).toBe("user-123");
    expect(body.profile.headline).toBe("Staff Systems Engineer");
    expect(body.profile.experienceYears).toBe(6.5);
  });

  it("PATCH /api/profile returns 400 on invalid payloads", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-123", email: "sudeep@example.com", name: "Sudeep" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    const invalidExpReq = new NextRequest("http://localhost:3000/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experienceYears: -3,
        preferredWorkModes: ["INVALID_MODE"],
      }),
    });

    const res1 = await patchProfileRoute(invalidExpReq, {
      params: Promise.resolve({}),
    });
    expect(res1.status).toBe(400);

    const invalidJsonReq = new NextRequest("http://localhost:3000/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: "{not-json",
    });

    const res2 = await patchProfileRoute(invalidJsonReq, {
      params: Promise.resolve({}),
    });
    expect(res2.status).toBe(400);
    expect(mockPrisma.userProfile.upsert).not.toHaveBeenCalled();
  });
});
