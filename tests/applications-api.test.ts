import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockListUserApplications,
  mockCreateOrGetApplication,
  mockGetApplicationById,
  mockUpdateApplication,
  mockDeleteApplication,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockListUserApplications: vi.fn(),
  mockCreateOrGetApplication: vi.fn(),
  mockGetApplicationById: vi.fn(),
  mockUpdateApplication: vi.fn(),
  mockDeleteApplication: vi.fn(),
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

vi.mock("@/lib/applications/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/applications/service")>();
  return {
    ...actual,
    listUserApplications: mockListUserApplications,
    createOrGetApplication: mockCreateOrGetApplication,
    getApplicationById: mockGetApplicationById,
    updateApplication: mockUpdateApplication,
    deleteApplication: mockDeleteApplication,
  };
});

import {
  DELETE as deleteApplicationRoute,
  GET as getApplicationRoute,
  PATCH as patchApplicationRoute,
} from "@/app/api/applications/[id]/route";
import {
  GET as listApplicationsRoute,
  POST as createApplicationRoute,
} from "@/app/api/applications/route";
import { ForbiddenError } from "@/lib/errors";

function authedSession(userId = "user-1") {
  mockAuth.mockResolvedValue({
    user: { id: userId, email: `${userId}@example.com` },
    expires: "2027-01-01T00:00:00.000Z",
  });
}

describe("Applications API Routes (/api/applications*)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 and Cache-Control: private, no-store on all routes when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const listRes = await listApplicationsRoute(
      new NextRequest("http://localhost:3000/api/applications"),
      { params: Promise.resolve({}) },
    );
    expect(listRes.status).toBe(401);
    expect(listRes.headers.get("Cache-Control")).toBe("private, no-store");

    const postRes = await createApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "job-1" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("Cache-Control")).toBe("private, no-store");

    const detailRes = await getApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1"),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(detailRes.status).toBe(401);
    expect(detailRes.headers.get("Cache-Control")).toBe("private, no-store");

    const patchRes = await patchApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "APPLIED" }),
      }),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(patchRes.status).toBe(401);
    expect(patchRes.headers.get("Cache-Control")).toBe("private, no-store");

    const delRes = await deleteApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(delRes.status).toBe(401);
    expect(delRes.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("enforces 403 cross-user isolation on GET, PATCH, DELETE /api/applications/[id]", async () => {
    authedSession("user-attacker");
    mockGetApplicationById.mockRejectedValue(new ForbiddenError());
    mockUpdateApplication.mockRejectedValue(new ForbiddenError());
    mockDeleteApplication.mockRejectedValue(new ForbiddenError());

    const getRes = await getApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-victim"),
      { params: Promise.resolve({ id: "app-victim" }) },
    );
    expect(getRes.status).toBe(403);
    expect(getRes.headers.get("Cache-Control")).toBe("private, no-store");

    const patchRes = await patchApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-victim", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "APPLIED" }),
      }),
      { params: Promise.resolve({ id: "app-victim" }) },
    );
    expect(patchRes.status).toBe(403);

    const delRes = await deleteApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-victim", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "app-victim" }) },
    );
    expect(delRes.status).toBe(403);
  });

  it("validates stage filters, stages, and ISO dates with Zod", async () => {
    authedSession("user-1");

    const badFilterRes = await listApplicationsRoute(
      new NextRequest("http://localhost:3000/api/applications?stage=UNKNOWN_STAGE"),
      { params: Promise.resolve({}) },
    );
    expect(badFilterRes.status).toBe(400);
    expect(badFilterRes.headers.get("Cache-Control")).toBe("private, no-store");

    const badStageRes = await patchApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "BOGUS" }),
      }),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(badStageRes.status).toBe(400);

    const badDateRes = await patchApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewAt: "not-a-valid-date" }),
      }),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(badDateRes.status).toBe(400);
  });

  it("supports full CRUD lifecycle with 201 on create and 200 on idempotent hit", async () => {
    authedSession("user-1");

    mockListUserApplications.mockResolvedValue({
      applications: [{ id: "app-1", stage: "SAVED" }],
      stats: { total: 1 },
    });
    const listRes = await listApplicationsRoute(
      new NextRequest("http://localhost:3000/api/applications?stage=SAVED&search=acme"),
      { params: Promise.resolve({}) },
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mockListUserApplications).toHaveBeenCalledWith("user-1", {
      stage: "SAVED",
      search: "acme",
    });

    mockCreateOrGetApplication.mockResolvedValueOnce({
      application: { id: "app-1", stage: "SAVED" },
      created: true,
    });
    const createdRes = await createApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "job-1" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(createdRes.status).toBe(201);

    mockCreateOrGetApplication.mockResolvedValueOnce({
      application: { id: "app-1", stage: "SAVED" },
      created: false,
    });
    const existingRes = await createApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: "job-1" }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(existingRes.status).toBe(200);

    mockUpdateApplication.mockResolvedValue({
      id: "app-1",
      stage: "INTERVIEW",
    });
    const patchRes = await patchApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: "INTERVIEW",
          interviewAt: "2026-12-06T11:00:00.000Z",
          eventNote: "Technical round",
        }),
      }),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).application.stage).toBe("INTERVIEW");

    mockDeleteApplication.mockResolvedValue({ deleted: true });
    const delRes = await deleteApplicationRoute(
      new NextRequest("http://localhost:3000/api/applications/app-1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "app-1" }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ deleted: true });
  });
});
