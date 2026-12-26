import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { HttpRequestError } from "@/ingestion/http";
import { runStorageMaintenance } from "@/ingestion/maintenance";
import {
  AUTO_QUARANTINE_REASON,
  AUTO_QUARANTINE_THRESHOLD,
  ingestSingleSource,
  UPDATE_MANY_CHUNK_SIZE,
} from "@/ingestion/runner";
import type { ATSAdapter, JobSourceConfig } from "@/ingestion/types";
import { PUBLIC_JOB_LIST_SELECT } from "@/lib/jobs-query";

const baseSource: JobSourceConfig = {
  id: "src-1",
  companyId: "comp-1",
  companyName: "ScaleTech",
  provider: "GREENHOUSE",
  boardIdentifier: "scaletech",
  feedUrl: "https://boards-api.greenhouse.io/v1/boards/scaletech/jobs?content=true",
};

describe("Batched updateMany for unchanged active jobs", () => {
  it("refreshes >500 unchanged jobs in chunked updateMany calls with zero per-row updates", async () => {
    const totalJobs = 520;
    const existingJobs = Array.from({ length: totalJobs }, (_, i) => ({
      id: `job-${i}`,
      companyId: "comp-1",
      jobSourceId: "src-1",
      externalId: `ext-${i}`,
      fingerprint: `comp-1::role-${i}::bengaluru`,
      contentHash: `hash-${i}`,
      status: "ACTIVE" as const,
      missingRunCount: 0,
      descriptionText: "Existing desc",
    }));

    const updateManySpy = vi.fn(async () => ({ count: 0 }));
    const updateSpy = vi.fn(async () => ({}));

    const prisma = {
      ingestionRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "run-1", ...data }),
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      jobSource: {
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      job: {
        findMany: async () => existingJobs,
        updateMany: updateManySpy,
        update: updateSpy,
      },
      jobSkill: {
        deleteMany: vi.fn(async () => ({ count: 0 })),
        createMany: vi.fn(async () => ({ count: 0 })),
      },
    } as unknown as PrismaClient;

    const adapter: ATSAdapter = {
      provider: "GREENHOUSE",
      supportsDiffFetch: true,
      fetchJobs: async () => ({
        jobs: [],
        unchangedExternalIds: existingJobs.map((j) => j.externalId),
      }),
    };

    const result = await ingestSingleSource(prisma, baseSource, adapter, "test");

    expect(result.status).toBe("SUCCEEDED");
    expect(result.jobsFetched).toBe(totalJobs);
    expect(result.jobsClosed).toBe(0);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(UPDATE_MANY_CHUNK_SIZE).toBe(500);
    expect(updateManySpy).toHaveBeenCalledTimes(2);
    const firstChunk = (updateManySpy.mock.calls[0] as unknown as Array<{ where: { id: { in: string[] } } }>)[0].where.id.in;
    const secondChunk = (updateManySpy.mock.calls[1] as unknown as Array<{ where: { id: { in: string[] } } }>)[0].where.id.in;
    expect(firstChunk).toHaveLength(500);
    expect(secondChunk).toHaveLength(20);
  });
});

describe("Smart auto-quarantine for dead boards vs transient 429s", () => {
  function createSourcePrisma(initialFailures = 0) {
    const state = {
      consecutiveFailures: initialFailures,
      isActive: true,
      lastError: null as string | null,
      pausedReason: null as string | null,
    };

    const updateSpy = vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const inc = data.consecutiveFailures as { increment?: number } | number | undefined;
      if (typeof inc === "number") {
        state.consecutiveFailures = inc;
      } else if (inc && typeof inc === "object" && typeof inc.increment === "number") {
        state.consecutiveFailures += inc.increment;
      }
      if ("isActive" in data) state.isActive = Boolean(data.isActive);
      if ("lastError" in data) state.lastError = (data.lastError as string | null) ?? null;
      if ("pausedReason" in data) state.pausedReason = (data.pausedReason as string | null) ?? null;
      return { ...state };
    });

    const prisma = {
      ingestionRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "run-q", ...data }),
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      jobSource: { update: updateSpy },
      job: {
        findMany: async () => [],
        updateMany: vi.fn(async () => ({ count: 0 })),
      },
    } as unknown as PrismaClient;

    return { prisma, state, updateSpy };
  }

  it("increments consecutiveFailures on 404/410, auto-quarantines at 5, and resets on 200", async () => {
    const { prisma, state } = createSourcePrisma(0);
    const deadAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => {
        throw new HttpRequestError("HTTP 404 Not Found", baseSource.feedUrl, 404, false);
      },
    };
    const goneAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => {
        throw new HttpRequestError("HTTP 410 Gone", baseSource.feedUrl, 410, false);
      },
    };

    for (let i = 1; i <= 4; i += 1) {
      await ingestSingleSource(prisma, baseSource, i % 2 === 0 ? goneAdapter : deadAdapter, "test");
      expect(state.consecutiveFailures).toBe(i);
      expect(state.isActive).toBe(true);
    }

    // 5th consecutive 404/410 triggers auto-quarantine
    expect(AUTO_QUARANTINE_THRESHOLD).toBe(5);
    await ingestSingleSource(prisma, baseSource, deadAdapter, "test");
    expect(state.consecutiveFailures).toBe(5);
    expect(state.isActive).toBe(false);
    expect(state.pausedReason).toBe(AUTO_QUARANTINE_REASON);

    // Subsequent HTTP 200 resets failure state cleanly
    const healthyAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => [],
    };
    await ingestSingleSource(prisma, baseSource, healthyAdapter, "test");
    expect(state.consecutiveFailures).toBe(0);
    expect(state.lastError).toBeNull();
    expect(state.pausedReason).toBeNull();
  });

  it("does NOT increment consecutiveFailures or auto-quarantine on HTTP 429", async () => {
    const { prisma, state } = createSourcePrisma(4);
    const rateLimitedAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => {
        throw new HttpRequestError("HTTP 429 Too Many Requests", baseSource.feedUrl, 429, true);
      },
    };

    await ingestSingleSource(prisma, baseSource, rateLimitedAdapter, "test");
    expect(state.consecutiveFailures).toBe(4);
    expect(state.isActive).toBe(true);
    expect(state.pausedReason).toBeNull();
    expect(state.lastError).toContain("429");
  });
});

describe("Storage maintenance & description-free list query audit", () => {
  it("prunes descriptions only for CLOSED jobs older than 45 days and deletes runs older than 30 days", async () => {
    const now = new Date("2026-12-26T00:00:00.000Z");
    const jobUpdateManySpy = vi.fn(async () => ({ count: 14 }));
    const runDeleteManySpy = vi.fn(async () => ({ count: 42 }));

    const prisma = {
      job: { updateMany: jobUpdateManySpy },
      ingestionRun: { deleteMany: runDeleteManySpy },
    } as unknown as PrismaClient;

    const summary = await runStorageMaintenance(prisma, now);

    expect(summary).toEqual({
      prunedJobDescriptions: 14,
      deletedLogs: 0,
      deletedRuns: 42,
    });

    const jobCall = (
      jobUpdateManySpy.mock.calls[0] as unknown as Array<{
        where: { status: string; descriptionText: { not: string }; OR: Array<Record<string, unknown>> };
        data: Record<string, unknown>;
      }>
    )[0];
    expect(jobCall.where.status).toBe("CLOSED");
    expect(jobCall.where.descriptionText).toEqual({ not: "" });
    expect(jobCall.data).toEqual({ descriptionText: "" });
    expect(jobCall.data).not.toHaveProperty("contentHash");
    expect(jobCall.data).not.toHaveProperty("firstSeenAt");
    expect(jobCall.data).not.toHaveProperty("closedAt");
    expect(jobCall.data).not.toHaveProperty("repostCount");

    const runCall = (
      runDeleteManySpy.mock.calls[0] as unknown as Array<{ where: { startedAt: { lt: Date } } }>
    )[0];
    const diffDays = (now.getTime() - runCall.where.startedAt.lt.getTime()) / 86_400_000;
    expect(diffDays).toBe(30);
  });

  it("explicitly omits descriptionText from PUBLIC_JOB_LIST_SELECT", () => {
    expect(Object.keys(PUBLIC_JOB_LIST_SELECT)).not.toContain("descriptionText");
    expect(Object.keys(PUBLIC_JOB_LIST_SELECT)).not.toContain("descriptionHtml");
    expect(PUBLIC_JOB_LIST_SELECT.id).toBe(true);
    expect(PUBLIC_JOB_LIST_SELECT.title).toBe(true);
    expect(PUBLIC_JOB_LIST_SELECT.locationRaw).toBe(true);
  });
});
