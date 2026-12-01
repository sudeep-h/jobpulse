import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockPrisma,
  mockUploadResumeObject,
  mockGetResumeSignedUrl,
  mockDeleteResumeObject,
  mockParseResumeBuffer,
  mockValidateResumeFile,
} = vi.hoisted(() => {
  const tx = {
    resumeVersion: {
      count: vi.fn(),
      aggregate: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findFirst: vi.fn(),
    },
    resume: {
      upsert: vi.fn(),
      update: vi.fn(),
    },
    resumeSkill: {
      createMany: vi.fn(),
    },
  };

  return {
    mockAuth: vi.fn(),
    mockPrisma: {
      user: {
        findUnique: vi.fn(),
      },
      resumeVersion: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        count: vi.fn(),
      },
      $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
      _tx: tx,
    },
    mockUploadResumeObject: vi.fn(),
    mockGetResumeSignedUrl: vi.fn(),
    mockDeleteResumeObject: vi.fn(),
    mockParseResumeBuffer: vi.fn(),
    mockValidateResumeFile: vi.fn(),
  };
});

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

vi.mock("@/lib/r2", () => ({
  buildResumeStorageKey: (userId: string, ext: string) => `resumes/${userId}/mock-uuid.${ext}`,
  uploadResumeObject: mockUploadResumeObject,
  getResumeSignedUrl: mockGetResumeSignedUrl,
  deleteResumeObject: mockDeleteResumeObject,
}));

vi.mock("@/lib/resume-parser", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/resume-parser")>();
  return {
    ...actual,
    validateResumeFile: mockValidateResumeFile,
    parseResumeBuffer: mockParseResumeBuffer,
  };
});

import { GET as listResumesRoute, POST as uploadResumeRoute } from "@/app/api/resumes/route";
import {
  DELETE as deleteResumeRoute,
  PATCH as patchResumeRoute,
} from "@/app/api/resumes/[id]/route";
import { GET as downloadResumeRoute } from "@/app/api/resumes/[id]/download/route";

function makeResumeRow(overrides: Record<string, unknown> = {}) {
  const now = new Date("2026-12-01T10:00:00.000Z");
  return {
    id: "ver-1",
    resumeId: "res-1",
    userId: "user-1",
    label: "Backend Node.js",
    fileName: "resume.pdf",
    mimeType: "application/pdf",
    fileSizeBytes: 1024,
    r2ObjectKey: "resumes/user-1/mock-uuid.pdf",
    isDefault: true,
    extractedSkills: [{ name: "Node.js", source: "experience" }],
    totalExperienceYears: 4,
    detectedRoles: ["Backend Engineer"],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Resumes API Routes (/api/resumes*)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 and Cache-Control: private, no-store on all routes when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const getRes = await listResumesRoute(new NextRequest("http://localhost:3000/api/resumes"), {
      params: Promise.resolve({}),
    });
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("Cache-Control")).toBe("private, no-store");

    const postRes = await uploadResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes", { method: "POST" }),
      { params: Promise.resolve({}) },
    );
    expect(postRes.status).toBe(401);
    expect(postRes.headers.get("Cache-Control")).toBe("private, no-store");

    const patchRes = await patchResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      }),
      { params: Promise.resolve({ id: "ver-1" }) },
    );
    expect(patchRes.status).toBe(401);
    expect(patchRes.headers.get("Cache-Control")).toBe("private, no-store");

    const dlRes = await downloadResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-1/download"),
      { params: Promise.resolve({ id: "ver-1" }) },
    );
    expect(dlRes.status).toBe(401);
    expect(dlRes.headers.get("Cache-Control")).toBe("private, no-store");

    const delRes = await deleteResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "ver-1" }) },
    );
    expect(delRes.status).toBe(401);
    expect(delRes.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("enforces 403 cross-user isolation on PATCH, DELETE, and download", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-attacker", email: "attacker@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    mockPrisma.resumeVersion.findUnique.mockResolvedValue({
      id: "ver-victim",
      resumeId: "res-victim",
      userId: "user-victim",
      fileName: "secret.pdf",
      r2ObjectKey: "resumes/user-victim/secret.pdf",
      isDefault: true,
    });

    const patchRes = await patchResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-victim", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Hijacked" }),
      }),
      { params: Promise.resolve({ id: "ver-victim" }) },
    );
    expect(patchRes.status).toBe(403);
    expect(patchRes.headers.get("Cache-Control")).toBe("private, no-store");

    const dlRes = await downloadResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-victim/download"),
      { params: Promise.resolve({ id: "ver-victim" }) },
    );
    expect(dlRes.status).toBe(403);
    expect(mockGetResumeSignedUrl).not.toHaveBeenCalled();

    const delRes = await deleteResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-victim", { method: "DELETE" }),
      { params: Promise.resolve({ id: "ver-victim" }) },
    );
    expect(delRes.status).toBe(403);
    expect(mockDeleteResumeObject).not.toHaveBeenCalled();
  });

  it("GET /api/resumes lists user resumes ordered cleanly without parsedText and with private, no-store", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: "user-1" });
    mockPrisma.resumeVersion.findMany.mockResolvedValueOnce([makeResumeRow()]);

    const res = await listResumesRoute(new NextRequest("http://localhost:3000/api/resumes"), {
      params: Promise.resolve({}),
    });
    const body = (await res.json()) as { resumes: Array<Record<string, unknown>> };

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body.resumes).toHaveLength(1);
    expect(body.resumes[0]).not.toHaveProperty("parsedText");
    expect(body.resumes[0]).not.toHaveProperty("extractedText");
    expect(body.resumes[0].label).toBe("Backend Node.js");
  });

  it("POST /api/resumes validates, parses, uploads to R2, sets first upload as default, and enforces 10-version cap", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.user.findUnique.mockResolvedValue({ id: "user-1" });
    mockPrisma.resumeVersion.count.mockResolvedValueOnce(0);

    mockValidateResumeFile.mockReturnValueOnce({
      mimeType: "application/pdf",
      extension: "pdf",
    });
    mockParseResumeBuffer.mockResolvedValueOnce({
      mimeType: "application/pdf",
      extension: "pdf",
      parsedText: "Backend Engineer with Node.js",
      skills: [{ name: "Node.js", source: "experience" }],
      estimatedYears: 4,
      detectedRoles: ["Backend Engineer"],
      wordCount: 5,
    });
    mockUploadResumeObject.mockResolvedValueOnce(undefined);

    mockPrisma._tx.resumeVersion.count.mockResolvedValueOnce(0);
    mockPrisma._tx.resume.upsert.mockResolvedValueOnce({ id: "res-1" });
    mockPrisma._tx.resumeVersion.aggregate.mockResolvedValueOnce({ _max: { versionNumber: null } });
    mockPrisma._tx.resumeVersion.updateMany.mockResolvedValueOnce({ count: 0 });
    mockPrisma._tx.resumeVersion.create.mockResolvedValueOnce(makeResumeRow({ isDefault: true }));
    mockPrisma._tx.resumeSkill.createMany.mockResolvedValueOnce({ count: 1 });
    mockPrisma._tx.resume.update.mockResolvedValueOnce({ id: "res-1" });

    const formData = new FormData();
    formData.append(
      "file",
      new File([Buffer.from("%PDF-1.4 sample")], "backend.pdf", { type: "application/pdf" }),
    );
    formData.append("label", "Backend Node.js");

    const res = await uploadResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes", {
        method: "POST",
        body: formData,
      }),
      { params: Promise.resolve({}) },
    );
    const body = (await res.json()) as { resume: { isDefault: boolean; label: string } };

    expect(res.status).toBe(201);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body.resume.isDefault).toBe(true);
    expect(mockUploadResumeObject).toHaveBeenCalledTimes(1);
    expect(mockPrisma._tx.resumeVersion.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", isDefault: true },
      data: { isDefault: false },
    });

    // Now test 10-version cap
    mockPrisma.resumeVersion.count.mockResolvedValueOnce(10);
    const capForm = new FormData();
    capForm.append(
      "file",
      new File([Buffer.from("%PDF-1.4 sample")], "extra.pdf", { type: "application/pdf" }),
    );
    const capRes = await uploadResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes", {
        method: "POST",
        body: capForm,
      }),
      { params: Promise.resolve({}) },
    );
    expect(capRes.status).toBe(400);
    expect(mockUploadResumeObject).toHaveBeenCalledTimes(1);
  });

  it("PATCH /api/resumes/[id] maintains single-default invariant atomically", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });

    mockPrisma.resumeVersion.findUnique.mockResolvedValueOnce({
      id: "ver-2",
      resumeId: "res-1",
      userId: "user-1",
      isDefault: false,
    });
    mockPrisma._tx.resumeVersion.updateMany.mockResolvedValueOnce({ count: 1 });
    mockPrisma._tx.resume.update.mockResolvedValueOnce({ id: "res-1" });
    mockPrisma._tx.resumeVersion.update.mockResolvedValueOnce(
      makeResumeRow({ id: "ver-2", isDefault: true, label: "Full Stack" }),
    );

    const res = await patchResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-2", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Full Stack", isDefault: true }),
      }),
      { params: Promise.resolve({ id: "ver-2" }) },
    );
    const body = (await res.json()) as { resume: { id: string; isDefault: boolean } };

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body.resume.isDefault).toBe(true);
    expect(mockPrisma._tx.resumeVersion.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", isDefault: true, NOT: { id: "ver-2" } },
      data: { isDefault: false },
    });
  });

  it("GET /api/resumes/[id]/download returns 5-minute signed URL with private, no-store", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.resumeVersion.findUnique.mockResolvedValueOnce({
      id: "ver-1",
      userId: "user-1",
      fileName: "resume.pdf",
      r2ObjectKey: "resumes/user-1/mock-uuid.pdf",
    });
    mockGetResumeSignedUrl.mockResolvedValueOnce("https://r2.signed.example/resume.pdf?sig=123");

    const res = await downloadResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-1/download"),
      { params: Promise.resolve({ id: "ver-1" }) },
    );
    const body = (await res.json()) as { url: string; expiresIn: number; fileName: string };

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body).toEqual({
      url: "https://r2.signed.example/resume.pdf?sig=123",
      expiresIn: 300,
      fileName: "resume.pdf",
    });
    expect(mockGetResumeSignedUrl).toHaveBeenCalledWith(
      "resumes/user-1/mock-uuid.pdf",
      "resume.pdf",
      300,
    );
  });

  it("DELETE /api/resumes/[id] deletes R2 object and promotes most recent remaining resume if default", async () => {
    mockAuth.mockResolvedValueOnce({
      user: { id: "user-1", email: "sudeep@example.com" },
      expires: "2027-01-01T00:00:00.000Z",
    });
    mockPrisma.resumeVersion.findUnique.mockResolvedValueOnce({
      id: "ver-1",
      resumeId: "res-1",
      userId: "user-1",
      r2ObjectKey: "resumes/user-1/old.pdf",
      isDefault: true,
    });
    mockPrisma._tx.resumeVersion.delete.mockResolvedValueOnce({ id: "ver-1" });
    mockPrisma._tx.resumeVersion.findFirst.mockResolvedValueOnce({ id: "ver-2" });
    mockPrisma._tx.resumeVersion.update.mockResolvedValueOnce({ id: "ver-2", isDefault: true });
    mockPrisma._tx.resume.update.mockResolvedValueOnce({ id: "res-1" });
    mockDeleteResumeObject.mockResolvedValueOnce(undefined);

    const res = await deleteResumeRoute(
      new NextRequest("http://localhost:3000/api/resumes/ver-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "ver-1" }) },
    );
    const body = (await res.json()) as { deletedId: string; promotedDefaultId: string | null };

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(body).toEqual({ deletedId: "ver-1", promotedDefaultId: "ver-2" });
    expect(mockPrisma._tx.resumeVersion.update).toHaveBeenCalledWith({
      where: { id: "ver-2" },
      data: { isDefault: true },
    });
    expect(mockDeleteResumeObject).toHaveBeenCalledWith("resumes/user-1/old.pdf");
  });
});
