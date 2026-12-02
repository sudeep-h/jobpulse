import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { computeJobContentHash } from "@/ingestion/normalizer";
import { ingestSingleSource } from "@/ingestion/runner";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";
import { computeJobPulseSignals } from "@/lib/intelligence/pulse";

interface PulseMemoryJob {
  id: string;
  companyId: string;
  jobSourceId: string;
  externalId: string;
  fingerprint: string;
  contentHash: string;
  status: "ACTIVE" | "EXPIRED" | "CLOSED";
  missingRunCount: number;
  title: string;
  normalizedTitle: string;
  locationRaw: string;
  repostCount: number;
  firstSeenAt: Date;
  lastReopenedAt: Date | null;
  updatedAt: Date;
}

function createLifecycleFakePrisma(initialJobs: PulseMemoryJob[] = []) {
  let idSeq = 1;
  const jobs: PulseMemoryJob[] = [...initialJobs];
  const lifecycleEvents: Array<{
    jobId: string;
    companyId: string;
    eventType: "OPENED" | "REPOSTED" | "CLOSED";
  }> = [];

  const prisma = {
    ingestionRun: {
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: `run-${idSeq++}`,
        ...data,
      }),
      update: async ({ data }: { where: { id: string }; data: Record<string, unknown> }) =>
        data,
    },
    jobSource: {
      update: async ({ data }: { where: { id: string }; data: Record<string, unknown> }) =>
        data,
    },
    job: {
      findMany: async ({ where }: { where: { companyId: string } }) =>
        jobs.filter((j) => j.companyId === where.companyId),
      createManyAndReturn: async ({ data }: { data: Array<Record<string, unknown>> }) => {
        const created: Array<{ id: string; externalId: string }> = [];
        for (const item of data) {
          const id = `job-${idSeq++}`;
          jobs.push({
            id,
            companyId: String(item.companyId),
            jobSourceId: String(item.jobSourceId),
            externalId: String(item.externalId),
            fingerprint: String(item.fingerprint),
            contentHash: String(item.contentHash),
            status: "ACTIVE",
            missingRunCount: 0,
            title: String(item.title),
            normalizedTitle: String(item.normalizedTitle),
            locationRaw: String(item.locationRaw),
            repostCount: Number(item.repostCount ?? 0),
            firstSeenAt: item.firstSeenAt as Date,
            lastReopenedAt: (item.lastReopenedAt as Date | null) ?? null,
            updatedAt: new Date(),
          });
          created.push({ id, externalId: String(item.externalId) });
        }
        return created;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: { in: string[] } };
        data: Record<string, unknown>;
      }) => {
        const ids = new Set(where.id.in);
        for (const job of jobs) {
          if (!ids.has(job.id)) continue;
          if (data.status === "CLOSED") job.status = "CLOSED";
          const inc = data.missingRunCount as { increment?: number } | undefined;
          if (inc?.increment) job.missingRunCount += inc.increment;
        }
        return { count: ids.size };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const job = jobs.find((j) => j.id === where.id);
        if (job) {
          Object.assign(job, data);
        }
        return job;
      },
    },
    jobSkill: {
      createMany: async () => ({ count: 0 }),
      deleteMany: async () => ({ count: 0 }),
    },
    jobLifecycleEvent: {
      createMany: async ({
        data,
      }: {
        data: Array<{
          jobId: string;
          companyId: string;
          eventType: "OPENED" | "REPOSTED" | "CLOSED";
        }>;
      }) => {
        lifecycleEvents.push(...data);
        return { count: data.length };
      },
    },
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    jobs,
    lifecycleEvents,
  };
}

const sourceConfig: JobSourceConfig = {
  id: "src-1",
  companyId: "comp-1",
  companyName: "Acme India",
  provider: "GREENHOUSE",
  boardIdentifier: "acmeindia",
  feedUrl: "https://boards-api.greenhouse.io/v1/boards/acmeindia/jobs",
};

function makeRaw(externalJobId: string, title = "Backend Engineer"): RawATSJob {
  return {
    externalJobId,
    title,
    location: "Bengaluru, India",
    descriptionText: "Build TypeScript and PostgreSQL services.",
    jobUrl: `https://boards.greenhouse.io/acme/jobs/${externalJobId}`,
    applyUrl: `https://boards.greenhouse.io/acme/jobs/${externalJobId}#app`,
    publishedAt: null,
  };
}

describe("ATS Pulse Signals, Content Hash & Lifecycle Tracking", () => {
  it("classifies freshness and ghost-risk accurately across age and repost boundaries", () => {
    const now = new Date("2026-12-02T12:00:00.000Z");

    const justOpened = computeJobPulseSignals(
      { firstSeenAt: new Date("2026-12-02T09:00:00.000Z"), repostCount: 0 },
      now,
    );
    expect(justOpened.freshness).toBe("just_opened");
    expect(justOpened.ghostRisk).toBe("healthy");
    expect(justOpened.badgeLabel).toBe("Just Opened · 3h ago");

    const fresh = computeJobPulseSignals(
      { firstSeenAt: new Date("2026-12-01T12:00:00.000Z"), repostCount: 0 },
      now,
    );
    expect(fresh.freshness).toBe("fresh");
    expect(fresh.ghostRisk).toBe("healthy");
    expect(fresh.badgeLabel).toBe("Fresh · 24h ago");

    const staleWatch = computeJobPulseSignals(
      { firstSeenAt: new Date("2026-10-10T12:00:00.000Z"), repostCount: 0 },
      now,
    );
    expect(staleWatch.freshness).toBe("stale");
    expect(staleWatch.ghostRisk).toBe("stale_watch");
    expect(staleWatch.badgeLabel).toContain("Stale");

    const likelyGhostByCount = computeJobPulseSignals(
      { firstSeenAt: new Date("2026-11-28T12:00:00.000Z"), repostCount: 2 },
      now,
    );
    expect(likelyGhostByCount.ghostRisk).toBe("likely_ghost");
    expect(likelyGhostByCount.badgeLabel).toBe("Likely Ghost · Reposted 2x");

    const likelyGhostByAgeAndRepost = computeJobPulseSignals(
      { firstSeenAt: new Date("2026-10-10T12:00:00.000Z"), repostCount: 1 },
      now,
    );
    expect(likelyGhostByAgeAndRepost.ghostRisk).toBe("likely_ghost");
  });

  it("computes deterministic content hashes ignoring extra whitespace", () => {
    const hashA = computeJobContentHash({
      title: "  Senior   Backend Engineer ",
      normalizedLocation: "Bengaluru,   India",
      description: "Build   Node.js \n\t APIs  ",
    });
    const hashB = computeJobContentHash({
      title: "Senior Backend Engineer",
      normalizedLocation: "Bengaluru, India",
      description: "Build Node.js APIs",
    });
    const hashC = computeJobContentHash({
      title: "Staff Backend Engineer",
      normalizedLocation: "Bengaluru, India",
      description: "Build Node.js APIs",
    });

    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);
    expect(hashA).not.toBe(hashC);
  });

  it("records OPENED, 90-day REPOSTED increment, and conservative CLOSED lifecycle events", async () => {
    const { prisma, jobs, lifecycleEvents } = createLifecycleFakePrisma([
      // Previously closed role with same normalized title + location (slightly different location punctuation)
      {
        id: "old-closed",
        companyId: "comp-1",
        jobSourceId: "src-1",
        externalId: "ext-old",
        fingerprint: "comp-1::platform engineer::bengaluru, india",
        contentHash: "old-hash",
        status: "CLOSED",
        missingRunCount: 2,
        title: "Platform Engineer",
        normalizedTitle: "platform engineer",
        locationRaw: "Bengaluru,  India",
        repostCount: 1,
        firstSeenAt: new Date(Date.now() - 40 * 86_400_000),
        lastReopenedAt: null,
        updatedAt: new Date(Date.now() - 10 * 86_400_000),
      },
      // Active role already missing once that will be closed on next miss
      {
        id: "active-missing-once",
        companyId: "comp-1",
        jobSourceId: "src-1",
        externalId: "ext-missing",
        fingerprint: "comp-1::data engineer::pune, india",
        contentHash: "hash-missing",
        status: "ACTIVE",
        missingRunCount: 1,
        title: "Data Engineer",
        normalizedTitle: "data engineer",
        locationRaw: "Pune, India",
        repostCount: 0,
        firstSeenAt: new Date(Date.now() - 5 * 86_400_000),
        lastReopenedAt: null,
        updatedAt: new Date(),
      },
    ]);

    const adapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => [
        makeRaw("ext-new", "Frontend Engineer"),
        makeRaw("ext-repost", "Platform Engineer"),
      ],
    };

    const result = await ingestSingleSource(prisma, sourceConfig, adapter, "test");

    expect(result.jobsInserted).toBe(2);
    expect(result.jobsClosed).toBe(1);

    const newFrontend = jobs.find((j) => j.externalId === "ext-new");
    const repostedPlatform = jobs.find((j) => j.externalId === "ext-repost");
    const closedData = jobs.find((j) => j.externalId === "ext-missing");

    expect(newFrontend?.repostCount).toBe(0);
    expect(repostedPlatform?.repostCount).toBe(2);
    expect(repostedPlatform?.lastReopenedAt).not.toBeNull();
    expect(closedData?.status).toBe("CLOSED");

    expect(lifecycleEvents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ jobId: newFrontend?.id, eventType: "OPENED" }),
        expect.objectContaining({ jobId: repostedPlatform?.id, eventType: "REPOSTED" }),
        expect.objectContaining({ jobId: "active-missing-once", eventType: "CLOSED" }),
      ]),
    );
  });
});
