import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { SmartRecruitersAdapter } from "@/ingestion/adapters/smartrecruiters";
import { WorkableAdapter } from "@/ingestion/adapters/workable";
import { parseIngestionCliArgs } from "@/ingestion/cli";
import {
  buildLightweightProbeUrl,
  parseBoardsCsv,
  parseCsvLine,
  selectTopBoardsPerProvider,
} from "@/ingestion/discovery";
import { fetchJsonWithRetry, HttpRequestError } from "@/ingestion/http";
import { isIndiaOnlyEnabled, isIndiaRelevantJob } from "@/ingestion/india-filter";
import { runAllIngestion, selectShard, WORKABLE_BOARD_DELAY_MS } from "@/ingestion/runner";
import type { ATSAdapter } from "@/ingestion/types";

vi.mock("@/lib/intelligence/snapshot-builder", () => ({
  buildAndPersistMarketSnapshot: vi.fn(async () => ({})),
}));

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText: status === 200 ? "OK" : status === 429 ? "Too Many Requests" : "Error",
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("India-first ingestion pre-filter (isIndiaRelevantJob)", () => {
  it("defaults INGEST_INDIA_ONLY to true unless explicitly disabled", () => {
    expect(isIndiaOnlyEnabled({})).toBe(true);
    expect(isIndiaOnlyEnabled({ INGEST_INDIA_ONLY: "true" })).toBe(true);
    expect(isIndiaOnlyEnabled({ INGEST_INDIA_ONLY: "false" })).toBe(false);
    expect(isIndiaOnlyEnabled({ INGEST_INDIA_ONLY: "0" })).toBe(false);
  });

  it("accepts Indian cities, India country codes, and Remote - India", () => {
    expect(isIndiaRelevantJob({ location: "Bengaluru, Karnataka, India" })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Hyderabad, Telangana" })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Pune", country: "IN" })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Thiruvananthapuram, Kerala" })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Remote - India", isRemote: true })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Gurugram, NCR" })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Chennai, IN" })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Coimbatore" })).toBe(true);
  });

  it("accepts genuine Worldwide / APAC / Anywhere remote roles", () => {
    expect(isIndiaRelevantJob({ location: "Remote - Worldwide", isRemote: true })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Work from Anywhere", isRemote: true })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Remote - APAC", isRemote: true })).toBe(true);
    expect(isIndiaRelevantJob({ location: "Remote", isRemote: true })).toBe(true);
    expect(isIndiaRelevantJob({ title: "Staff Engineer (Remote)", location: "Global" })).toBe(true);
  });

  it("rejects foreign onsite/hybrid roles and region-locked US/UK/EU/CA remote roles", () => {
    expect(isIndiaRelevantJob({ location: "San Francisco, California", isRemote: false })).toBe(false);
    expect(isIndiaRelevantJob({ location: "London, United Kingdom", workMode: "HYBRID" })).toBe(false);
    expect(isIndiaRelevantJob({ location: "Remote - US", isRemote: true })).toBe(false);
    expect(isIndiaRelevantJob({ location: "Remote (United States)", isRemote: true })).toBe(false);
    expect(isIndiaRelevantJob({ location: "Remote - EU only", isRemote: true })).toBe(false);
    expect(isIndiaRelevantJob({ location: "Remote - EMEA", isRemote: true })).toBe(false);
    expect(isIndiaRelevantJob({ location: "Remote - Canada", isRemote: true })).toBe(false);
    expect(isIndiaRelevantJob({ location: "Remote - Worldwide (US only)", isRemote: true })).toBe(false);
    // Lowercase English word "in" in title must NOT falsely match India country code
    expect(isIndiaRelevantJob({ title: "Engineer in San Francisco", location: "Berlin, Germany" })).toBe(false);
  });

  it("skips SmartRecruiters /detail calls for foreign-only roles before fetching", async () => {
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
            totalFound: 2,
            content: [
              {
                id: "us-1",
                name: "Account Executive",
                releasedDate: "2026-12-20T00:00:00Z",
                location: { city: "Austin", region: "TX", country: "us", remote: false },
              },
              {
                id: "in-1",
                name: "Backend Engineer",
                releasedDate: "2026-12-20T00:00:00Z",
                location: { city: "Bengaluru", region: "KA", country: "in", remote: false },
              },
            ],
          });
        }
        if (url.endsWith("/postings/in-1")) {
          return jsonResponse({
            id: "in-1",
            name: "Backend Engineer",
            location: { city: "Bengaluru", region: "KA", country: "in" },
            jobAd: { sections: { jobDescription: { text: "<p>Go & PostgreSQL</p>" } } },
          });
        }
        return jsonResponse({}, 404);
      },
    });

    const result = await adapter.fetchJobs(
      {
        id: "src-sr",
        companyId: "comp-sr",
        companyName: "SRDemo",
        provider: "SMARTRECRUITERS",
        boardIdentifier: "srdemo",
        feedUrl: "https://api.smartrecruiters.com/v1/companies/srdemo/postings?limit=100&offset=0",
      },
      { existingActiveJobs: new Map(), indiaOnly: true },
    );

    expect(result.jobs.map((j) => j.externalJobId)).toEqual(["in-1"]);
    const detailCalls = requestedUrls.filter((u) => !u.includes("offset="));
    expect(detailCalls).toHaveLength(1);
    expect(detailCalls[0]).toContain("/postings/in-1");
  });

  it("skips Workable v2 /detail calls for foreign-only roles", async () => {
    const requestedUrls: string[] = [];
    const adapter = new WorkableAdapter({
      throttle: false,
      sleepImpl: async () => {},
      fetchImpl: async (input) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v3/")) {
          return jsonResponse({
            total: 2,
            nextPage: null,
            results: [
              {
                shortcode: "FOREIGN-1",
                title: "Sales Manager",
                state: "published",
                remote: false,
                location: { city: "London", country: "United Kingdom", countryCode: "GB" },
              },
              {
                shortcode: "INDIA-1",
                title: "Platform Engineer",
                state: "published",
                remote: false,
                location: { city: "Hyderabad", country: "India", countryCode: "IN" },
              },
            ],
          });
        }
        if (url.includes("/api/v2/") && url.endsWith("/INDIA-1")) {
          return jsonResponse({
            shortcode: "INDIA-1",
            title: "Platform Engineer",
            location: { city: "Hyderabad", country: "India", countryCode: "IN" },
            description: "<p>TypeScript and Kubernetes</p>",
          });
        }
        return jsonResponse({}, 404);
      },
    });

    const result = await adapter.fetchJobs(
      {
        id: "src-wk",
        companyId: "comp-wk",
        companyName: "WKDemo",
        provider: "WORKABLE",
        boardIdentifier: "wkdemo",
        feedUrl: "https://apply.workable.com/api/v1/widget/accounts/wkdemo?details=true",
      },
      { existingActiveJobs: new Map(), indiaOnly: true },
    );

    expect(result.jobs.map((j) => j.externalJobId)).toEqual(["INDIA-1"]);
    expect(requestedUrls.filter((u) => u.includes("/api/v2/"))).toHaveLength(1);
  });
});

describe("Backoff floor & Workable circuit breaker (regression coverage)", () => {
  it("never uses 0ms backoff on 429 even when Retry-After is '0' or absent", async () => {
    const slept: number[] = [];
    await expect(
      fetchJsonWithRetry("https://apply.workable.com/api/v3/accounts/demo/jobs", {
        throttle: false,
        maxAttempts: 3,
        jitterImpl: () => 0,
        sleepImpl: async (ms) => {
          slept.push(ms);
        },
        fetchImpl: async () =>
          jsonResponse({ error: "rate limit" }, 429, { "Retry-After": "0" }),
      }),
    ).rejects.toBeInstanceOf(HttpRequestError);

    expect(slept[0]).toBeGreaterThanOrEqual(1500);
    expect(slept[1]).toBeGreaterThanOrEqual(3000);
  });

  it("paces Workable sequentially and preserves remaining boards on 429 circuit break", async () => {
    const sleeps: number[] = [];
    const seen: string[] = [];

    const fakePrisma = {
      jobSource: {
        findMany: async () => [
          {
            id: "s1",
            companyId: "c1",
            provider: "WORKABLE",
            boardIdentifier: "b1",
            feedUrl: "https://apply.workable.com/api/v1/widget/accounts/b1?details=true",
            company: { id: "c1", name: "B1", careersUrl: "https://apply.workable.com/b1/" },
          },
          {
            id: "s2",
            companyId: "c2",
            provider: "WORKABLE",
            boardIdentifier: "b2",
            feedUrl: "https://apply.workable.com/api/v1/widget/accounts/b2?details=true",
            company: { id: "c2", name: "B2", careersUrl: "https://apply.workable.com/b2/" },
          },
        ],
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
      },
      ingestionRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: "r1", ...data }),
        update: async ({ data }: { data: Record<string, unknown> }) => data,
      },
      job: {
        findMany: async () => [],
        updateMany: vi.fn(async () => ({ count: 0 })),
        count: async () => 0,
        groupBy: async () => [],
      },
      jobSkill: { groupBy: async () => [] },
      jobSnapshot: { create: async () => ({}) },
    } as unknown as PrismaClient;

    const adapter: ATSAdapter = {
      provider: "WORKABLE",
      supportsDiffFetch: true,
      fetchJobs: async (source) => {
        seen.push(source.boardIdentifier);
        throw new HttpRequestError("HTTP 429 Too Many Requests", source.feedUrl, 429, true);
      },
    };

    const summary = await runAllIngestion({
      prisma: fakePrisma,
      adapters: { WORKABLE: adapter },
      skipSnapshot: true,
      sleepImpl: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(seen).toEqual(["b1"]);
    expect(sleeps).toEqual([]);
    expect(summary.results.find((r) => r.boardIdentifier === "b2")?.skipped).toBe(true);
    expect(summary.totalClosed).toBe(0);
    expect(WORKABLE_BOARD_DELAY_MS).toBeGreaterThanOrEqual(1500);
  });
});

describe("Board discovery CSV parsing & CLI sharding", () => {
  it("parses quoted CSV fields and deduplicates/sorts top boards per provider", () => {
    const csv = [
      "ats,slug,company_name,open_jobs,board_url,api_url",
      'greenhouse,acme,"Acme, Inc.",120,https://boards.greenhouse.io/acme,https://boards-api.greenhouse.io/v1/boards/acme/jobs',
      "greenhouse,acme,Acme Duplicate,120,https://boards.greenhouse.io/acme,",
      "greenhouse,beta,Beta Corp,450,https://boards.greenhouse.io/beta,",
      "workable,gamma,Gamma Ltd,55,https://apply.workable.com/gamma/,",
      "unknownats,ignoreme,Ignore Co,999,,",
    ].join("\n");

    expect(parseCsvLine('greenhouse,acme,"Acme ""One"", Inc.",120')).toEqual([
      "greenhouse",
      "acme",
      'Acme "One", Inc.',
      "120",
    ]);

    const rows = parseBoardsCsv(csv, ["GREENHOUSE", "WORKABLE"]);
    expect(rows).toHaveLength(3);

    const top = selectTopBoardsPerProvider(rows, 1, ["GREENHOUSE", "WORKABLE"]);
    expect(top.get("GREENHOUSE")?.map((r) => r.slug)).toEqual(["beta"]);
    expect(top.get("WORKABLE")?.map((r) => r.slug)).toEqual(["gamma"]);

    // Confirm discovery probe URLs stay lightweight (no ?content=true / ?details=true)
    expect(buildLightweightProbeUrl("GREENHOUSE", "beta")).not.toContain("content=true");
    expect(buildLightweightProbeUrl("BREEZY", "demo")).not.toContain("verbose=true");
    expect(buildLightweightProbeUrl("WORKABLE", "gamma")).toContain("/api/v3/accounts/gamma/jobs");
  });

  it("slices deterministic modulo shards and parses CLI flags", () => {
    const items = ["a", "b", "c", "d", "e", "f", "g"];
    expect(selectShard(items, 0, 3)).toEqual(["a", "d", "g"]);
    expect(selectShard(items, 1, 3)).toEqual(["b", "e"]);
    expect(selectShard(items, 2, 3)).toEqual(["c", "f"]);

    expect(
      parseIngestionCliArgs(["--provider=greenhouse", "--shard=1/3", "--skip-snapshot"]),
    ).toEqual({
      provider: "GREENHOUSE",
      shard: { index: 1, total: 3 },
      skipSnapshot: true,
      snapshotOnly: false,
      maintenanceOnly: false,
    });

    expect(parseIngestionCliArgs(["--snapshot-only"])).toEqual({
      provider: undefined,
      shard: undefined,
      skipSnapshot: false,
      snapshotOnly: true,
      maintenanceOnly: false,
    });

    expect(parseIngestionCliArgs(["--maintenance"])).toEqual({
      provider: undefined,
      shard: undefined,
      skipSnapshot: false,
      snapshotOnly: false,
      maintenanceOnly: true,
    });

    expect(() => parseIngestionCliArgs(["--provider=INVALID"])).toThrow();
    expect(() => parseIngestionCliArgs(["--shard=3/3"])).toThrow();
  });
});
