import { describe, expect, it } from "vitest";
import {
  normalizeLocation,
  normalizeRawJob,
  normalizeWorkMode,
} from "@/ingestion/normalizer";
import { extractSkillsFromText } from "@/ingestion/skills";
import type { RawATSJob } from "@/ingestion/types";

describe("Normalizer & Skill Extraction", () => {
  it("canonicalizes common Indian cities and preserves non-India countries", () => {
    expect(normalizeLocation("Bangalore, Karnataka")).toEqual({
      city: "Bengaluru",
      state: "Karnataka",
      country: "India",
    });
    expect(normalizeLocation("Gurgaon, Haryana, India")).toEqual({
      city: "Gurugram",
      state: "Haryana",
      country: "India",
    });
    expect(normalizeLocation("Hyderabad")).toEqual({
      city: "Hyderabad",
      state: "Telangana",
      country: "India",
    });
    expect(normalizeLocation("Pune, India")).toEqual({
      city: "Pune",
      state: "Maharashtra",
      country: "India",
    });
    expect(normalizeLocation("Noida, UP")).toEqual({
      city: "Noida",
      state: "Uttar Pradesh",
      country: "India",
    });
    expect(normalizeLocation("Chennai, Tamil Nadu")).toEqual({
      city: "Chennai",
      state: "Tamil Nadu",
      country: "India",
    });
    expect(normalizeLocation("Mumbai, Maharashtra")).toEqual({
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
    });
    expect(normalizeLocation("Remote - US")).toEqual({
      city: null,
      state: null,
      country: "United States",
    });
  });

  it("normalizes work_mode accurately without fabricating absent values", () => {
    const base: RawATSJob = {
      externalJobId: "1",
      title: "Backend Engineer",
      location: "Bengaluru, India",
      descriptionText: "Build distributed APIs.",
      jobUrl: "https://example.com/jobs/1",
      applyUrl: "https://example.com/jobs/1/apply",
      publishedAt: null,
    };

    expect(normalizeWorkMode(base)).toBe("UNKNOWN");
    expect(normalizeWorkMode({ ...base, workplaceTypeRaw: "Remote" })).toBe("REMOTE");
    expect(normalizeWorkMode({ ...base, workplaceTypeRaw: "Hybrid" })).toBe("HYBRID");
    expect(normalizeWorkMode({ ...base, workplaceTypeRaw: "onsite" })).toBe("ONSITE");
    expect(normalizeWorkMode({ ...base, isRemoteHint: true })).toBe("REMOTE");
  });

  it("extracts IT skills deterministically without false positives on 'go' or 'java'", () => {
    const skills = extractSkillsFromText(
      "Senior Backend Engineer (TypeScript / Go)",
      "Looking for someone good at building PostgreSQL, Kubernetes, Docker, and JavaScript services. Also C++ and Node.js.",
    );
    const normalized = skills.map((s) => s.normalizedSkill);

    expect(normalized).toContain("typescript");
    expect(normalized).toContain("go");
    expect(normalized).toContain("postgresql");
    expect(normalized).toContain("kubernetes");
    expect(normalized).toContain("docker");
    expect(normalized).toContain("javascript");
    expect(normalized).toContain("cpp");
    expect(normalized).toContain("nodejs");
    expect(normalized).not.toContain("java");

    const englishOnly = extractSkillsFromText(
      "Product Marketing Manager",
      "We want someone who is good to go with customer outreach.",
    );
    expect(englishOnly.map((s) => s.normalizedSkill)).not.toContain("go");
  });

  it("produces canonical NormalizedJobInput and leaves missing fields null", () => {
    const normalized = normalizeRawJob(
      {
        externalJobId: "gh-99",
        title: "Staff Software Engineer",
        location: "Bangalore, India",
        descriptionText: "3-5 years of experience with Python, FastAPI, PostgreSQL, and AWS.",
        jobUrl: "https://boards.greenhouse.io/example/jobs/99",
        applyUrl: "https://boards.greenhouse.io/example/jobs/99",
        workplaceTypeRaw: "Hybrid",
        employmentTypeRaw: "Full-Time",
        publishedAt: null,
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: null,
        salaryInterval: null,
      },
      "comp-1",
    );

    expect(normalized.city).toBe("Bengaluru");
    expect(normalized.country).toBe("India");
    expect(normalized.workMode).toBe("HYBRID");
    expect(normalized.employmentType).toBe("FULL_TIME");
    expect(normalized.experienceMinYears).toBe(3);
    expect(normalized.experienceMaxYears).toBe(5);
    expect(normalized.publishedAt).toBeNull();
    expect(normalized.salaryMin).toBeNull();
    expect(normalized.salaryMinInr).toBeNull();
    expect(normalized.fingerprint).toBe("comp-1::staff software engineer::bangalore, india");
  });
});
