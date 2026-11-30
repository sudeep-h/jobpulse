import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  computeConservativeClosureUpdates,
  deduplicateNormalizedBatch,
  ingestSingleSource,
} from "@/ingestion/runner";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface InMemoryJob {
  id: string;
  companyId: string;
  jobSourceId: string;
  externalId: string;
  fingerprint: string;
  contentHash: string;
  status: "ACTIVE" | "EXPIRED" | "CLOSED";
  missingRunCount: number;
  title: string;
}

function createFakePrisma(initialJobs: InMemoryJob[] = []) {
  let idSeq = 1;
  const jobs: InMemoryJob[] = [...initialJobs];
  const runs: Array<Record<string, unknown>> = [];
  const sourceUpdates: Array<Record<string, unknown>> = [];

  const prisma = {
    ingestionRun: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const record = { id: `run-${idSeq++}`, ...data };
        runs.push(record);
        return record;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const found = runs.find((r) => r.id === where.id);
        if (found) Object.assign(found, data);
        return found;
      },
    },
    jobSource: {
      update: async ({ data }: { where: { id: string }; data: Record<string, unknown> }) => {
        sourceUpdates.push(data);
        return data;
      },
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
          if (data.status === "CLOSED") {
            job.status = "CLOSED";
          }
          const inc = data.missingRunCount as { increment?: number } | undefined;
          if (inc?.increment) {
            job.missingRunCount += inc.increment;
          }
        }
        return { count: ids.size };
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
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
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    jobs,
    runs,
    sourceUpdates,
  };
}

const sampleSource: JobSourceConfig = {
  id: "src-1",
  companyId: "comp-1",
  companyName: "ExampleTech",
  provider: "GREENHOUSE",
  boardIdentifier: "exampletech",
  feedUrl: "https://boards-api.greenhouse.io/v1/boards/exampletech/jobs?content=true",
};

function makeRawJob(externalJobId: string, title = "Software Engineer"): RawATSJob {
  return {
    externalJobId,
    title,
    location: "Bengaluru, India",
    descriptionText: "TypeScript and PostgreSQL",
    jobUrl: `https://boards.greenhouse.io/exampletech/jobs/${externalJobId}`,
    applyUrl: `https://boards.greenhouse.io/exampletech/jobs/${externalJobId}`,
    publishedAt: null,
  };
}

describe("Ingestion Runner — Deduplication & Conservative Closure", () => {
  it("deduplicates batch entries by externalId and normalized fingerprint", () => {
    const batch = deduplicateNormalizedBatch([
      {
        externalId: "1",
        fingerprint: "comp-1::swe::bengaluru",
        title: "SWE",
        normalizedTitle: "swe",
        department: null,
        team: null,
        office: null,
        locationRaw: "Bengaluru",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        workMode: "UNKNOWN",
        employmentType: "FULL_TIME",
        experienceMinYears: null,
        experienceMaxYears: null,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        jobUrl: "https://example.com/1",
        applyUrl: "https://example.com/1",
        descriptionText: "",
        publishedAt: null,
        contentHash: "h1",
        skills: [],
      },
      {
        externalId: "2",
        fingerprint: "comp-1::swe::bengaluru",
        title: "SWE",
        normalizedTitle: "swe",
        department: null,
        team: null,
        office: null,
        locationRaw: "Bengaluru",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        workMode: "UNKNOWN",
        employmentType: "FULL_TIME",
        experienceMinYears: null,
        experienceMaxYears: null,
        salaryMin: null,
        salaryMax: null,
        salaryMinInr: null,
        salaryMaxInr: null,
        salaryCurrency: null,
        salaryInterval: null,
        jobUrl: "https://example.com/2",
        applyUrl: "https://example.com/2",
        descriptionText: "",
        publishedAt: null,
        contentHash: "h1",
        skills: [],
      },
    ]);

    expect(batch).toHaveLength(1);
    expect(batch[0].externalId).toBe("1");
  });

  it("is idempotent across repeated runs with identical or re-posted jobs", async () => {
    const db = createFakePrisma();
    const adapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => [makeRawJob("101", "Senior Backend Engineer")],
    };

    const firstRun = await ingestSingleSource(db.prisma, sampleSource, adapter, "test");
    expect(firstRun.jobsInserted).toBe(1);
    expect(db.jobs).toHaveLength(1);

    // Run 2 with identical job -> 0 inserts, 0 updates, still 1 job
    const secondRun = await ingestSingleSource(db.prisma, sampleSource, adapter, "test");
    expect(secondRun.jobsInserted).toBe(0);
    expect(secondRun.jobsUpdated).toBe(0);
    expect(db.jobs).toHaveLength(1);

    // Run 3 where externalJobId changed but normalized fingerprint matches -> updates existing row
    const repostAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => [makeRawJob("102", "Senior Backend Engineer")],
    };
    const thirdRun = await ingestSingleSource(db.prisma, sampleSource, repostAdapter, "test");
    expect(thirdRun.jobsInserted).toBe(0);
    expect(thirdRun.jobsUpdated).toBe(1);
    expect(db.jobs).toHaveLength(1);
    expect(db.jobs[0].externalId).toBe("102");
  });

  it("never closes active jobs when API fetch fails", async () => {
    const db = createFakePrisma([
      {
        id: "job-1",
        companyId: "comp-1",
        jobSourceId: "src-1",
        externalId: "201",
        fingerprint: "comp-1::platform engineer::bengaluru, india",
        contentHash: "hash-201",
        status: "ACTIVE",
        missingRunCount: 1, // Even if already missing once before!
        title: "Platform Engineer",
      },
    ]);

    const failingAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => {
        throw new Error("HTTP 503 Service Unavailable");
      },
    };

    const result = await ingestSingleSource(db.prisma, sampleSource, failingAdapter, "test");

    expect(result.status).toBe("FAILED");
    expect(result.jobsClosed).toBe(0);
    expect(db.jobs[0].status).toBe("ACTIVE");
    expect(db.jobs[0].missingRunCount).toBe(1);
  });

  it("only closes an active job after 2 consecutive successful runs without it", async () => {
    const planAfterOneMiss = computeConservativeClosureUpdates(
      [{ id: "j1", status: "ACTIVE", missingRunCount: 0 }],
      new Set(),
    );
    expect(planAfterOneMiss.incrementOnlyIds).toEqual(["j1"]);
    expect(planAfterOneMiss.closeIds).toEqual([]);

    const db = createFakePrisma([
      {
        id: "job-1",
        companyId: "comp-1",
        jobSourceId: "src-1",
        externalId: "301",
        fingerprint: "comp-1::sre::bengaluru, india",
        contentHash: "hash-301",
        status: "ACTIVE",
        missingRunCount: 0,
        title: "SRE",
      },
    ]);

    const emptySuccessAdapter: ATSAdapter = {
      provider: "GREENHOUSE",
      fetchJobs: async () => [],
    };

    // 1st consecutive successful run missing job-1 -> stays ACTIVE, missingRunCount = 1
    const run1 = await ingestSingleSource(db.prisma, sampleSource, emptySuccessAdapter, "test");
    expect(run1.status).toBe("SUCCEEDED");
    expect(run1.jobsClosed).toBe(0);
    expect(db.jobs[0].status).toBe("ACTIVE");
    expect(db.jobs[0].missingRunCount).toBe(1);

    // 2nd consecutive successful run missing job-1 -> transitions to CLOSED
    const run2 = await ingestSingleSource(db.prisma, sampleSource, emptySuccessAdapter, "test");
    expect(run2.status).toBe("SUCCEEDED");
    expect(run2.jobsClosed).toBe(1);
    expect(db.jobs[0].status).toBe("CLOSED");
    expect(db.jobs[0].missingRunCount).toBe(2);
  });
});
