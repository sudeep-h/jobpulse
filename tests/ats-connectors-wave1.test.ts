import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { parseBreezyPayload } from "@/ingestion/adapters/breezy";
import { parsePinpointPayload } from "@/ingestion/adapters/pinpoint";
import { parseRecruiteePayload } from "@/ingestion/adapters/recruitee";
import { RipplingAdapter } from "@/ingestion/adapters/rippling";
import { SmartRecruitersAdapter } from "@/ingestion/adapters/smartrecruiters";
import { parseWorkablePayload } from "@/ingestion/adapters/workable";
import {
  fetchJsonWithRetry,
  HttpRequestError,
  isNotFoundError,
  mapWithConcurrency,
  parseRetryAfterMs,
} from "@/ingestion/http";
import { normalizeRawJob } from "@/ingestion/normalizer";
import { ingestSingleSource, interleaveSourcesByProvider } from "@/ingestion/runner";
import type { ExistingActiveJobSnapshot, JobSourceConfig } from "@/ingestion/types";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText: status === 200 ? "OK" : status === 404 ? "Not Found" : status === 429 ? "Too Many Requests" : "Error",
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("HTTP utility (fetchJsonWithRetry & mapWithConcurrency)", () => {
  it("retries 429 honoring Retry-After seconds header and succeeds", async () => {
    const slept: number[] = [];
    let calls = 0;

    const data = await fetchJsonWithRetry<{ ok: boolean }>(
      "https://example.com/api/jobs",
      {
        throttle: false,
        maxAttempts: 3,
        sleepImpl: async (ms) => {
          slept.push(ms);
        },
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) {
            return jsonResponse({ error: "rate limited" }, 429, { "Retry-After": "2" });
          }
          return jsonResponse({ ok: true }, 200);
        },
      },
    );

    expect(data).toEqual({ ok: true });
    expect(calls).toBe(2);
    expect(slept).toEqual([2000]);
  });

  it("parses Retry-After HTTP-date headers cleanly", () => {
    const now = Date.parse("2026-12-26T10:00:00.000Z");
    const retryDate = "Sat, 26 Dec 2026 10:00:05 GMT";
    expect(parseRetryAfterMs(retryDate, now)).toBe(5000);
    expect(parseRetryAfterMs("3", now)).toBe(3000);
    expect(parseRetryAfterMs(null, now)).toBeNull();
  });

  it("does NOT retry 404 responses and classifies them as not found", async () => {
    let calls = 0;
    const slept: number[] = [];

    await expect(
      fetchJsonWithRetry("https://example.com/api/missing", {
        throttle: false,
        maxAttempts: 3,
        sleepImpl: async (ms) => {
          slept.push(ms);
        },
        fetchImpl: async () => {
          calls += 1;
          return jsonResponse({ error: "not found" }, 404);
        },
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return err instanceof HttpRequestError && isNotFoundError(err) && !err.retryable;
    });

    expect(calls).toBe(1);
    expect(slept).toEqual([]);
  });

  it("enforces bounded concurrency in mapWithConcurrency", async () => {
    let inFlight = 0;
    let peakInFlight = 0;

    const results = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight -= 1;
      return item * 2;
    });

    expect(results).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(peakInFlight).toBeLessThanOrEqual(3);
  });

  it("interleaves sources across providers round-robin", () => {
    const ordered = interleaveSourcesByProvider([
      { provider: "WORKABLE", slug: "w1" },
      { provider: "WORKABLE", slug: "w2" },
      { provider: "WORKABLE", slug: "w3" },
      { provider: "GREENHOUSE", slug: "g1" },
      { provider: "LEVER", slug: "l1" },
      { provider: "LEVER", slug: "l2" },
    ]);

    expect(ordered.map((s) => s.slug)).toEqual(["w1", "g1", "l1", "w2", "l2", "w3"]);
  });
});

describe("Wave 1 single-call ATS connectors", () => {
  it("normalizes Workable widget payloads including locations and telecommuting", () => {
    const raw = parseWorkablePayload(
      {
        name: "Acme Tech",
        jobs: [
          {
            shortcode: "WK-123",
            title: "Senior Backend Engineer",
            city: "Bengaluru",
            state: "Karnataka",
            country: "India",
            department: "Engineering",
            employment_type: "Full-time",
            telecommuting: true,
            url: "https://apply.workable.com/acmetech/j/WK-123/",
            application_url: "https://apply.workable.com/acmetech/j/WK-123/apply/",
            published_on: "2026-12-20",
            description: "<p>Build distributed APIs in Go and PostgreSQL.</p>",
            requirements: "<ul><li>5+ years of experience</li></ul>",
            benefits: "<p>Health insurance</p>",
            locations: [{ city: "Pune", country: "India", hidden: false }],
          },
        ],
      },
      "acmetech",
    );

    expect(raw).toHaveLength(1);
    const normalized = normalizeRawJob(raw[0], "comp-1");
    expect(normalized.externalId).toBe("WK-123");
    expect(normalized.city).toBe("Bengaluru");
    expect(normalized.country).toBe("India");
    expect(normalized.workMode).toBe("REMOTE");
    expect(normalized.employmentType).toBe("FULL_TIME");
    expect(normalized.applyUrl).toBe("https://apply.workable.com/acmetech/j/WK-123/apply/");
    expect(normalized.descriptionText).toContain("PostgreSQL");
    expect(normalized.descriptionText).toContain("Requirements");
    expect(normalized.descriptionText).toContain("Benefits");
  });

  it("normalizes Recruitee offers and ignores unpublished entries", () => {
    const raw = parseRecruiteePayload({
      offers: [
        {
          id: 99,
          status: "draft",
          title: "Hidden Draft",
          careers_url: "https://acme.recruitee.com/o/hidden",
        },
        {
          id: 101,
          status: "published",
          title: "Full Stack Engineer",
          location: "Pune, India",
          city: "Pune",
          country: "India",
          hybrid: true,
          remote: false,
          department: "Product Engineering",
          careers_url: "https://acme.recruitee.com/o/full-stack-engineer",
          published_at: "2026-12-18T08:00:00Z",
          description: "<p>TypeScript and React applications.</p>",
          requirements: "<p>3-5 years experience with Node.js</p>",
        },
      ],
    });

    expect(raw).toHaveLength(1);
    const normalized = normalizeRawJob(raw[0], "comp-2");
    expect(normalized.externalId).toBe("101");
    expect(normalized.city).toBe("Pune");
    expect(normalized.country).toBe("India");
    expect(normalized.workMode).toBe("HYBRID");
    expect(normalized.department).toBe("Product Engineering");
    expect(normalized.descriptionText).toContain("TypeScript");
    expect(normalized.descriptionText).toContain("Node.js");
  });

  it("normalizes Breezy HR verbose JSON positions", () => {
    const raw = parseBreezyPayload([
      {
        id: "bz-77",
        name: "Platform SRE",
        url: "https://acme.breezy.hr/p/bz-77-platform-sre",
        department: "Infrastructure",
        type: { id: "fullTime", name: "Full-Time" },
        published_date: "2026-12-15T12:00:00.000Z",
        description: "<p>Manage Kubernetes clusters on AWS with Terraform.</p>",
        location: {
          name: "Bengaluru, India",
          city: "Bengaluru",
          country: { name: "India", id: "IN" },
          is_remote: true,
        },
      },
    ]);

    expect(raw).toHaveLength(1);
    const normalized = normalizeRawJob(raw[0], "comp-3");
    expect(normalized.externalId).toBe("bz-77");
    expect(normalized.title).toBe("Platform SRE");
    expect(normalized.city).toBe("Bengaluru");
    expect(normalized.country).toBe("India");
    expect(normalized.workMode).toBe("REMOTE");
    expect(normalized.employmentType).toBe("FULL_TIME");
    expect(normalized.descriptionText).toContain("Kubernetes");
  });

  it("normalizes Pinpoint postings.json including department and optional visible compensation", () => {
    const raw = parsePinpointPayload({
      data: [
        {
          id: 555,
          title: "Lead Software Engineer - Backend",
          url: "https://sunking.pinpointhq.com/en/postings/555",
          workplace_type: "remote",
          workplace_type_text: "Remote",
          employment_type_text: "Full Time",
          created_at: "2026-12-10T09:00:00Z",
          location: { name: "India", city: null, country: "India" },
          job: { department: { name: "Engineering" } },
          description: "<p>Build distributed systems in Python and Django.</p>",
          key_responsibilities: "<p>Lead architecture reviews.</p>",
          skills_knowledge_expertise: "<p>PostgreSQL, Redis, Docker</p>",
          compensation_visible: true,
          compensation_minimum: 3500000,
          compensation_maximum: 5000000,
          compensation_currency: "INR",
          compensation_frequency: "year",
        },
      ],
    });

    expect(raw).toHaveLength(1);
    const normalized = normalizeRawJob(raw[0], "comp-4");
    expect(normalized.externalId).toBe("555");
    expect(normalized.country).toBe("India");
    expect(normalized.workMode).toBe("REMOTE");
    expect(normalized.department).toBe("Engineering");
    expect(normalized.salaryMinInr).toBe(3500000);
    expect(normalized.salaryMaxInr).toBe(5000000);
    expect(normalized.descriptionText).toContain("Key Responsibilities");
    expect(normalized.descriptionText).toContain("PostgreSQL");
  });
});

describe("Diff-first connectors (SmartRecruiters & Rippling)", () => {
  const srSource: JobSourceConfig = {
    id: "src-sr",
    companyId: "comp-sr",
    companyName: "ExampleSR",
    provider: "SMARTRECRUITERS",
    boardIdentifier: "examplesr",
    feedUrl: "https://api.smartrecruiters.com/v1/companies/examplesr/postings?limit=100&offset=0",
  };

  it("paginates SmartRecruiters list and skips /detail for unchanged active jobs", async () => {
    const requestedUrls: string[] = [];
    const adapter = new SmartRecruitersAdapter({
      throttle: false,
      sleepImpl: async () => {},
      fetchImpl: async (input) => {
        const url = String(input);
        requestedUrls.push(url);

        if (url.includes("offset=0")) {
          return jsonResponse({
            offset: 0,
            limit: 100,
            totalFound: 101,
            content: [
              {
                id: "unchanged-1",
                name: "Existing Engineer",
                releasedDate: "2026-12-01T10:00:00.000Z",
                location: { city: "Bengaluru", country: "in" },
              },
              ...Array.from({ length: 99 }, (_, i) => ({
                id: `skip-${i}`,
                name: `Role ${i}`,
                releasedDate: "2026-12-01T10:00:00.000Z",
                location: { city: "Bengaluru", country: "in" },
              })),
            ],
          });
        }
        if (url.includes("offset=100")) {
          return jsonResponse({
            offset: 100,
            limit: 100,
            totalFound: 101,
            content: [
              {
                id: "new-2",
                name: "New Backend Engineer",
                releasedDate: "2026-12-25T10:00:00.000Z",
                location: { city: "Hyderabad", country: "in", remote: true },
              },
            ],
          });
        }
        if (url.endsWith("/postings/new-2")) {
          return jsonResponse({
            id: "new-2",
            name: "New Backend Engineer",
            releasedDate: "2026-12-25T10:00:00.000Z",
            location: { city: "Hyderabad", country: "in", remote: true },
            department: { label: "Engineering" },
            jobAd: {
              sections: {
                companyDescription: { title: "Company", text: "<p>Great company.</p>" },
                jobDescription: { title: "Role", text: "<p>Build Go services.</p>" },
                qualifications: { title: "Skills", text: "<p>Go, Kubernetes, PostgreSQL</p>" },
              },
            },
          });
        }
        return jsonResponse({ error: "unexpected" }, 404);
      },
    });

    const existingActiveJobs = new Map<string, ExistingActiveJobSnapshot>();
    existingActiveJobs.set("unchanged-1", {
      externalId: "unchanged-1",
      publishedAt: new Date("2026-12-01T10:00:00.000Z"),
      updatedAt: new Date("2026-12-01T10:00:00.000Z"),
      contentHash: "h-1",
      hasDescription: true,
    });
    for (let i = 0; i < 99; i += 1) {
      existingActiveJobs.set(`skip-${i}`, {
        externalId: `skip-${i}`,
        publishedAt: new Date("2026-12-01T10:00:00.000Z"),
        updatedAt: new Date("2026-12-01T10:00:00.000Z"),
        contentHash: `h-skip-${i}`,
        hasDescription: true,
      });
    }

    const result = await adapter.fetchJobs(srSource, { existingActiveJobs });

    expect(result.unchangedExternalIds).toHaveLength(100);
    expect(result.unchangedExternalIds).toContain("unchanged-1");
    expect(result.jobs).toHaveLength(1);
    expect(result.jobs[0].externalJobId).toBe("new-2");
    expect(result.jobs[0].descriptionText).toContain("Go services");
    expect(result.jobs[0].descriptionText).toContain("Kubernetes");

    const detailCalls = requestedUrls.filter(
      (u) => !u.includes("offset=") && u.includes("/postings/"),
    );
    expect(detailCalls).toHaveLength(1);
    expect(detailCalls[0]).toContain("/postings/new-2");
  });

  it("aborts closure cleanly in runner when SmartRecruiters page 2 fails", async () => {
    const jobs = [
      {
        id: "job-1",
        companyId: "comp-sr",
        jobSourceId: "src-sr",
        externalId: "existing-1",
        fingerprint: "comp-sr::role::bengaluru",
        contentHash: "hash-1",
        status: "ACTIVE" as const,
        missingRunCount: 1,
        publishedAt: new Date("2026-12-01T00:00:00Z"),
        updatedAt: new Date("2026-12-01T00:00:00Z"),
        descriptionText: "Existing description",
      },
    ];

    const prisma = {
      ingestionRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "run-1", ...data }),
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      jobSource: {
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      job: {
        findMany: async () => jobs,
        updateMany: vi.fn(async () => ({ count: 0 })),
      },
    } as unknown as PrismaClient;

    const adapter = new SmartRecruitersAdapter({
      throttle: false,
      maxAttempts: 1,
      sleepImpl: async () => {},
      fetchImpl: async (input) => {
        const url = String(input);
        if (url.includes("offset=0")) {
          return jsonResponse({
            offset: 0,
            limit: 100,
            totalFound: 150,
            content: [
              { id: "existing-1", name: "Role", releasedDate: "2026-12-01T00:00:00Z" },
            ],
          });
        }
        return jsonResponse({ error: "boom" }, 500);
      },
    });

    const summary = await ingestSingleSource(prisma, srSource, adapter, "test");
    expect(summary.status).toBe("FAILED");
    expect(summary.jobsClosed).toBe(0);
    expect(jobs[0].status).toBe("ACTIVE");
    expect(prisma.job.updateMany).not.toHaveBeenCalled();
  });

  it("skips /detail on Rippling for unchanged active jobs and fetches new or updated ones", async () => {
    const requestedUrls: string[] = [];
    const adapter = new RipplingAdapter({
      throttle: false,
      sleepImpl: async () => {},
      fetchImpl: async (input) => {
        const url = String(input);
        requestedUrls.push(url);

        if (url.endsWith("/jobs")) {
          return jsonResponse([
            {
              uuid: "rp-unchanged",
              name: "Unchanged Role",
              updatedAt: "2026-12-01T00:00:00Z",
            },
            {
              uuid: "rp-updated",
              name: "Updated Role",
              updatedAt: "2026-12-20T00:00:00Z",
            },
            {
              uuid: "rp-missing-desc",
              name: "Missing Desc Role",
              updatedAt: "2026-12-01T00:00:00Z",
            },
          ]);
        }

        if (url.endsWith("/jobs/rp-updated")) {
          return jsonResponse({
            uuid: "rp-updated",
            name: "Updated Role",
            workLocations: ["Bengaluru, India"],
            workplaceType: "HYBRID",
            department: { label: "Engineering" },
            description: {
              role: "<p>Build Python microservices.</p>",
              qualifications: "<p>AWS, Docker</p>",
            },
          });
        }

        if (url.endsWith("/jobs/rp-missing-desc")) {
          return jsonResponse({
            uuid: "rp-missing-desc",
            name: "Missing Desc Role",
            workLocations: ["Remote"],
            workplaceType: "REMOTE",
            description: "<p>React and TypeScript frontend.</p>",
          });
        }

        return jsonResponse({}, 404);
      },
    });

    const existingActiveJobs = new Map<string, ExistingActiveJobSnapshot>([
      [
        "rp-unchanged",
        {
          externalId: "rp-unchanged",
          updatedAt: new Date("2026-12-01T00:00:00Z"),
          publishedAt: new Date("2026-12-01T00:00:00Z"),
          contentHash: "h1",
          hasDescription: true,
        },
      ],
      [
        "rp-updated",
        {
          externalId: "rp-updated",
          updatedAt: new Date("2026-12-05T00:00:00Z"),
          publishedAt: new Date("2026-12-05T00:00:00Z"),
          contentHash: "h2",
          hasDescription: true,
        },
      ],
      [
        "rp-missing-desc",
        {
          externalId: "rp-missing-desc",
          updatedAt: new Date("2026-12-01T00:00:00Z"),
          publishedAt: new Date("2026-12-01T00:00:00Z"),
          contentHash: "h3",
          hasDescription: false,
        },
      ],
    ]);

    const result = await adapter.fetchJobs(
      {
        id: "src-rp",
        companyId: "comp-rp",
        companyName: "RipplingTest",
        provider: "RIPPLING",
        boardIdentifier: "ripplingtest",
        feedUrl: "https://api.rippling.com/platform/api/ats/v1/board/ripplingtest/jobs",
      },
      { existingActiveJobs },
    );

    expect(result.unchangedExternalIds).toEqual(["rp-unchanged"]);
    expect(result.jobs.map((j) => j.externalJobId).sort()).toEqual(["rp-missing-desc", "rp-updated"]);

    const detailCalls = requestedUrls.filter((u) => /\/jobs\/[^/]+$/.test(u));
    expect(detailCalls).toHaveLength(2);
    expect(detailCalls.some((u) => u.includes("rp-unchanged"))).toBe(false);
  });

  it("touches unchangedExternalIds in runner without overwriting content or re-extracting skills", async () => {
    const updateManySpy = vi.fn(async () => ({ count: 1 }));
    const updateSpy = vi.fn(async () => ({}));
    const deleteSkillsSpy = vi.fn(async () => ({ count: 0 }));

    const prisma = {
      ingestionRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "run-2", ...data }),
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      jobSource: {
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      job: {
        findMany: async () => [
          {
            id: "job-unchanged",
            companyId: "comp-sr",
            jobSourceId: "src-sr",
            externalId: "sr-1",
            fingerprint: "comp-sr::role::bengaluru",
            contentHash: "orig-hash",
            status: "ACTIVE",
            missingRunCount: 1,
            publishedAt: new Date("2026-12-01T00:00:00Z"),
            updatedAt: new Date("2026-12-01T00:00:00Z"),
            descriptionText: "Keep me intact",
          },
        ],
        updateMany: updateManySpy,
        update: updateSpy,
      },
      jobSkill: {
        deleteMany: deleteSkillsSpy,
        createMany: vi.fn(async () => ({ count: 0 })),
      },
    } as unknown as PrismaClient;

    const result = await ingestSingleSource(
      prisma,
      srSource,
      {
        provider: "SMARTRECRUITERS",
        supportsDiffFetch: true,
        fetchJobs: async () => ({ jobs: [], unchangedExternalIds: ["sr-1"] }),
      },
      "test",
    );

    expect(result.status).toBe("SUCCEEDED");
    expect(result.jobsFetched).toBe(1);
    expect(result.jobsClosed).toBe(0);
    expect(result.jobsUpdated).toBe(0);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(deleteSkillsSpy).not.toHaveBeenCalled();
    expect(updateManySpy).toHaveBeenCalledTimes(1);
    expect(updateManySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["job-unchanged"] } },
        data: expect.objectContaining({ missingRunCount: 0 }),
      }),
    );
  });
});
