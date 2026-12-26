import { describe, expect, it } from "vitest";
import {
  formatCompactDisclosedSalary,
  formatDisclosedSalary,
  formatRelativeFreshness,
  formatRelativePosted,
  resolveApplyAction,
} from "@/lib/format";
import {
  buildJobsOrderBy,
  buildJobsWhereClause,
  jobsFilterSchema,
} from "@/lib/jobs-query";

describe("jobs-query validation, filters, sorting, and helpers", () => {
  it("validates filter params, defaults page=1, and caps pageSize at 50", () => {
    const defaults = jobsFilterSchema.parse({});
    expect(defaults.page).toBe(1);
    expect(defaults.pageSize).toBe(20);
    expect(defaults.sort).toBe("newest");

    const parsed = jobsFilterSchema.parse({
      q: "  React  ",
      location: "Bengaluru",
      workMode: "REMOTE",
      company: "meesho",
      skill: "TypeScript",
      experience: "2-5",
      datePosted: "7d",
      hasSalary: "true",
      sort: "verified",
      page: "3",
      pageSize: "25",
    });

    expect(parsed).toMatchObject({
      q: "React",
      location: "Bengaluru",
      workMode: "REMOTE",
      company: "meesho",
      skill: "TypeScript",
      experience: "2-5",
      datePosted: "7d",
      hasSalary: true,
      sort: "verified",
      page: 3,
      pageSize: 25,
    });

    expect(() => jobsFilterSchema.parse({ pageSize: 51 })).toThrow();
    expect(() => jobsFilterSchema.parse({ page: 0 })).toThrow();
  });

  it("builds combined PostgreSQL where clauses across search, experience, datePosted, and hasSalary", () => {
    const fixedNow = new Date("2026-11-30T12:00:00.000Z");
    const where = buildJobsWhereClause(
      {
        q: "TypeScript",
        location: "Bengaluru",
        country: "India",
        workMode: "HYBRID",
        provider: "LEVER",
        skill: "React",
        company: "meesho",
        experience: "2-5",
        datePosted: "7d",
        hasSalary: true,
      },
      fixedNow,
    );

    expect(where).toHaveProperty("AND");
    const clauses = (where as { AND: unknown[] }).AND;
    expect(clauses.length).toBeGreaterThanOrEqual(9);
    expect(JSON.stringify(clauses)).toContain("TypeScript");
    expect(JSON.stringify(clauses)).toContain("Bengaluru");
    expect(JSON.stringify(clauses)).toContain("2026-11-23T12:00:00.000Z");
    expect(JSON.stringify(clauses)).toContain('"salaryMin":{"not":null}');
  });

  it("maps sort options to deterministic database orderBy clauses", () => {
    expect(buildJobsOrderBy("newest")).toEqual([
      { publishedAt: { sort: "desc", nulls: "last" } },
      { firstSeenAt: "desc" },
    ]);
    expect(buildJobsOrderBy("verified")).toEqual([
      { lastVerifiedAt: { sort: "desc", nulls: "last" } },
      { lastSeenAt: "desc" },
    ]);
    expect(buildJobsOrderBy("company")).toEqual([
      { company: { name: "asc" } },
      { publishedAt: { sort: "desc", nulls: "last" } },
      { firstSeenAt: "desc" },
    ]);
  });

  it("resolves apply CTA labels truthfully without fabricating URLs", () => {
    expect(
      resolveApplyAction({
        applyUrl: "https://jobs.lever.co/meesho/123/apply",
        jobUrl: "https://jobs.lever.co/meesho/123",
        companyCareersUrl: "https://jobs.lever.co/meesho",
      }),
    ).toEqual({
      url: "https://jobs.lever.co/meesho/123/apply",
      label: "Apply",
    });

    expect(
      resolveApplyAction({
        applyUrl: null,
        jobUrl: null,
        companyCareersUrl: "https://jobs.lever.co/meesho",
      }),
    ).toEqual({
      url: "https://jobs.lever.co/meesho",
      label: "Company Careers Page",
    });

    expect(
      resolveApplyAction({
        applyUrl: null,
        jobUrl: null,
        companyCareersUrl: null,
      }),
    ).toBeNull();
  });

  it("formats relative freshness and disclosed salaries accurately", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    expect(formatRelativeFreshness("2026-11-30T11:00:00.000Z", now)).toBe("Verified 1h ago");
    expect(formatRelativeFreshness("2026-11-30T11:45:00.000Z", now)).toBe("Verified 15m ago");
    expect(formatRelativeFreshness(null, now)).toBe("Pending verification");

    expect(
      formatDisclosedSalary({
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryInterval: null,
      }),
    ).toBeNull();

    expect(
      formatDisclosedSalary({
        salaryMin: 2000000,
        salaryMax: 3500000,
        salaryCurrency: "INR",
        salaryInterval: "YEAR",
      }),
    ).toBe("INR 20,00,000 – 35,00,000 / year");

    expect(
      formatCompactDisclosedSalary({
        salaryMin: 1200000,
        salaryMax: 1800000,
        salaryCurrency: "INR",
        salaryInterval: "YEARLY",
      }),
    ).toBe("₹12–18 LPA");

    expect(
      formatCompactDisclosedSalary({
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryInterval: null,
      }),
    ).toBeNull();

    expect(formatRelativePosted("2026-11-28T12:00:00.000Z", now)).toBe("2d ago");
    expect(jobsFilterSchema.parse({ sort: "match" }).sort).toBe("match");
  });
});
