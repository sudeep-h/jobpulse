import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseAshbyPayload } from "@/ingestion/adapters/ashby";
import { parseGreenhousePayload } from "@/ingestion/adapters/greenhouse";
import { parseLeverPayload } from "@/ingestion/adapters/lever";

function loadFixture(name: string): unknown {
  const filePath = path.join(process.cwd(), "tests", "fixtures", name);
  return JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
}

describe("ATS Adapters", () => {
  it("parses Greenhouse jobs, decodes HTML entities, and preserves absent salary as null", () => {
    const fixture = loadFixture("greenhouse.sample.json");
    const parsed = parseGreenhousePayload(fixture);

    expect(parsed.length).toBeGreaterThan(0);
    const first = parsed[0];
    expect(first.externalJobId).toBe("8411651");
    expect(first.title).toBe("Account Executive");
    expect(first.location).toBe("Remote - US");
    expect(first.jobUrl).toBe("https://job-boards.greenhouse.io/twilio/jobs/8411651");
    expect(first.applyUrl).toBe("https://job-boards.greenhouse.io/twilio/jobs/8411651");
    expect(first.department).toBe("Sales");
    expect(first.publishedAt).toBeInstanceOf(Date);
    expect(first.descriptionText).toContain("At Twilio");
    expect(first.descriptionText).not.toContain("&lt;p&gt;");
    expect(first.salaryMin).toBeNull();
    expect(first.salaryMax).toBeNull();
  });

  it("parses Lever jobs with epoch createdAt and optional salaryRange", () => {
    const fixture = loadFixture("lever.sample.json");
    const parsed = parseLeverPayload(fixture);

    expect(parsed.length).toBeGreaterThan(0);
    const first = parsed[0];
    expect(first.externalJobId).toBe("7d9af9b5-c1c7-48ec-bbb5-9b25e49f6596");
    expect(first.title).toBe("AM/ Manager - Risk & Decision Science");
    expect(first.location).toBe("Bangalore, Karnataka");
    expect(first.department).toBe("Financial Services");
    expect(first.team).toBe("Financial Services");
    expect(first.employmentTypeRaw).toBe("Full Time Employee");
    expect(first.workplaceTypeRaw).toBe("onsite");
    expect(first.publishedAt).toBeInstanceOf(Date);
    expect(first.salaryMin).toBeNull();
    expect(first.salaryMax).toBeNull();

    // Verify optional salaryRange parsing when disclosed
    const withSalary = parseLeverPayload([
      {
        id: "lv-sal-1",
        text: "Backend Engineer",
        categories: { location: "Bengaluru, India" },
        hostedUrl: "https://jobs.lever.co/example/lv-sal-1",
        applyUrl: "https://jobs.lever.co/example/lv-sal-1/apply",
        salaryRange: { min: 2400000, max: 3600000, currency: "INR", interval: "per-year-salary" },
      },
    ]);
    expect(withSalary[0].salaryMin).toBe(2400000);
    expect(withSalary[0].salaryMax).toBe(3600000);
    expect(withSalary[0].salaryCurrency).toBe("INR");
    expect(withSalary[0].publishedAt).toBeNull();
  });

  it("parses Ashby jobs, filters out isListed === false, and reads structured compensation", () => {
    const fixture = loadFixture("ashby.sample.json");
    const parsed = parseAshbyPayload(fixture);

    expect(parsed.length).toBeGreaterThan(0);
    const first = parsed[0];
    expect(first.externalJobId).toBe("939da8ac-3f55-4e23-8b13-ed4867a8f4e0");
    expect(first.title).toBe("Head of Global Security Assurance");
    expect(first.workplaceTypeRaw).toBe("Hybrid");
    expect(first.isRemoteHint).toBe(true);
    expect(first.publishedAt).toBeInstanceOf(Date);
    expect(parsed[1].secondaryLocations).toContain("New York, New York");

    const filtered = parseAshbyPayload({
      jobs: [
        {
          id: "unlisted-1",
          title: "Hidden Role",
          isListed: false,
          jobUrl: "https://jobs.ashbyhq.com/example/unlisted-1",
        },
        {
          id: "listed-2",
          title: "Staff Platform Engineer",
          isListed: true,
          location: "Hyderabad, India",
          workplaceType: "Hybrid",
          isRemote: false,
          jobUrl: "https://jobs.ashbyhq.com/example/listed-2",
          applyUrl: "https://jobs.ashbyhq.com/example/listed-2/application",
          compensation: {
            summaryComponents: [
              {
                compensationType: "Salary",
                interval: "1_YEAR",
                currencyCode: "INR",
                minValue: 4500000,
                maxValue: 6500000,
              },
            ],
          },
        },
      ],
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].externalJobId).toBe("listed-2");
    expect(filtered[0].salaryMin).toBe(4500000);
    expect(filtered[0].salaryMax).toBe(6500000);
    expect(filtered[0].salaryCurrency).toBe("INR");
    expect(filtered[0].publishedAt).toBeNull();
  });
});
