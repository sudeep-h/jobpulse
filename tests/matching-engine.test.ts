import { describe, expect, it } from "vitest";
import { computeDeterministicMatch } from "@/lib/matching/deterministic-matcher";
import type {
  MatchJobInput,
  MatchResumeInput,
  MatchUserProfileInput,
} from "@/lib/matching/types";
import { classifyJobSkills } from "@/lib/skills-dictionary";

function makeBaseJob(overrides: Partial<MatchJobInput> = {}): MatchJobInput {
  return {
    id: "job-1",
    title: "Senior Backend Engineer",
    companyName: "Acme India",
    locationRaw: "Bengaluru, India",
    city: "Bengaluru",
    country: "India",
    workMode: "ONSITE",
    experienceMinYears: 3,
    experienceMaxYears: 6,
    descriptionText: `
      Requirements:
      - 3-6 years building backend APIs with Node.js, PostgreSQL, and Docker.
      Nice to have:
      - Experience with Kubernetes and Redis.
    `,
    skills: [
      { skillName: "Node.js" },
      { skillName: "PostgreSQL" },
      { skillName: "Docker" },
      { skillName: "Kubernetes" },
      { skillName: "Redis" },
    ],
    ...overrides,
  };
}

function makeBaseResume(overrides: Partial<MatchResumeInput> = {}): MatchResumeInput {
  return {
    id: "res-1",
    label: "Backend Resume",
    extractedSkills: [
      { name: "Node.js", source: "experience" },
      { name: "PostgreSQL", source: "experience" },
      { name: "Docker", source: "experience" },
      { name: "Kubernetes", source: "skills_section" },
      { name: "Redis", source: "experience" },
    ],
    estimatedYears: 4,
    detectedRoles: ["Backend Engineer"],
    ...overrides,
  };
}

const DEFAULT_PROFILE: MatchUserProfileInput = {
  experienceYears: 4,
  preferredLocations: ["Bengaluru"],
  preferredWorkModes: ["ONSITE", "HYBRID"],
  targetRoles: ["Backend Engineer"],
};

describe("Deterministic Resume-to-Job Matching Engine", () => {
  it("classifies job skills into required vs preferred from description cues", () => {
    const job = makeBaseJob();
    const classified = classifyJobSkills(job.descriptionText ?? "", job.skills);

    expect(classified.requiredSkills).toEqual(["Node.js", "PostgreSQL", "Docker"]);
    expect(classified.preferredSkills).toEqual(["Kubernetes", "Redis"]);
  });

  it("scores exact experience skills (1.0) higher than skills-section-only (0.85) and adjacent skills (0.5)", () => {
    const job = makeBaseJob({
      descriptionText: "Requirements:\n- Node.js, PostgreSQL, AWS",
      skills: [{ skillName: "Node.js" }, { skillName: "PostgreSQL" }, { skillName: "AWS" }],
    });

    const expMatch = computeDeterministicMatch(
      makeBaseResume({
        extractedSkills: [
          { name: "Node.js", source: "experience" },
          { name: "PostgreSQL", source: "experience" },
          { name: "AWS", source: "experience" },
        ],
      }),
      job,
      DEFAULT_PROFILE,
    );

    const skillsOnlyMatch = computeDeterministicMatch(
      makeBaseResume({
        extractedSkills: [
          { name: "Node.js", source: "skills_section" },
          { name: "PostgreSQL", source: "skills_section" },
          { name: "AWS", source: "skills_section" },
        ],
      }),
      job,
      DEFAULT_PROFILE,
    );

    const adjacentMatch = computeDeterministicMatch(
      makeBaseResume({
        extractedSkills: [
          { name: "Node.js", source: "experience" },
          { name: "MongoDB", source: "experience" }, // adjacent to PostgreSQL (0.5)
          { name: "GCP", source: "experience" }, // adjacent to AWS (0.5)
        ],
      }),
      job,
      DEFAULT_PROFILE,
    );

    expect(expMatch.categoryScores.requiredSkills).toBe(100);
    expect(skillsOnlyMatch.categoryScores.requiredSkills).toBe(85);
    expect(adjacentMatch.categoryScores.requiredSkills).toBe(67); // (1 + 0.5 + 0.5) / 3 = 66.67%
    expect(adjacentMatch.partialSkills).toEqual([
      { jobSkill: "PostgreSQL", resumeSkill: "MongoDB" },
      { jobSkill: "AWS", resumeSkill: "GCP" },
    ]);
    expect(expMatch.overallScore).toBeGreaterThan(skillsOnlyMatch.overallScore);
    expect(skillsOnlyMatch.overallScore).toBeGreaterThan(adjacentMatch.overallScore);
  });

  it("rolls preferred skills 15% weight into required skills (65%) when job has no preferred skills", () => {
    const jobNoPreferred = makeBaseJob({
      descriptionText: "Requirements:\n- Node.js, PostgreSQL",
      skills: [{ skillName: "Node.js" }, { skillName: "PostgreSQL" }],
    });

    const result = computeDeterministicMatch(
      makeBaseResume({
        extractedSkills: [
          { name: "Node.js", source: "experience" },
          { name: "PostgreSQL", source: "experience" },
        ],
      }),
      jobNoPreferred,
      DEFAULT_PROFILE,
    );

    expect(result.requiredSkillsWeight).toBe(65);
    expect(result.preferredSkillsWeight).toBe(0);
    expect(result.overallScore).toBe(100);
    expect(result.tier).toBe("strong");
  });

  it("scores experience range brackets accurately and defaults to neutral when undisclosed", () => {
    const job = makeBaseJob({ experienceMinYears: 4, experienceMaxYears: 7 });

    const inside = computeDeterministicMatch(
      makeBaseResume({ estimatedYears: 5 }),
      job,
      DEFAULT_PROFILE,
    );
    const oneUnder = computeDeterministicMatch(
      makeBaseResume({ estimatedYears: 3 }),
      job,
      DEFAULT_PROFILE,
    );
    const twoUnder = computeDeterministicMatch(
      makeBaseResume({ estimatedYears: 2 }),
      job,
      DEFAULT_PROFILE,
    );
    const farUnder = computeDeterministicMatch(
      makeBaseResume({ estimatedYears: 0.5 }),
      job,
      DEFAULT_PROFILE,
    );
    const over = computeDeterministicMatch(
      makeBaseResume({ estimatedYears: 9 }),
      job,
      DEFAULT_PROFILE,
    );
    const undisclosed = computeDeterministicMatch(
      makeBaseResume({ estimatedYears: 1 }),
      makeBaseJob({ experienceMinYears: null, experienceMaxYears: null }),
      DEFAULT_PROFILE,
    );

    expect(inside.categoryScores.experience).toBe(100);
    expect(oneUnder.categoryScores.experience).toBe(75);
    expect(twoUnder.categoryScores.experience).toBe(50);
    expect(farUnder.categoryScores.experience).toBe(20);
    expect(over.categoryScores.experience).toBe(85);
    expect(undisclosed.categoryScores.experience).toBe(100);
  });

  it("evaluates role alignment and location/work-mode fit cleanly and deterministically", () => {
    const remoteJob = makeBaseJob({
      title: "Frontend Engineer",
      workMode: "REMOTE",
      city: null,
      locationRaw: "Remote",
    });
    const hybridMatch = makeBaseJob({
      workMode: "HYBRID",
      city: "Bengaluru",
      locationRaw: "Bengaluru, India",
    });
    const mismatchCity = makeBaseJob({
      workMode: "ONSITE",
      city: "Mumbai",
      locationRaw: "Mumbai, India",
    });

    const resRemote = computeDeterministicMatch(
      makeBaseResume({ detectedRoles: ["Backend Engineer"] }),
      remoteJob,
      { ...DEFAULT_PROFILE, targetRoles: [] },
    );
    const resHybrid = computeDeterministicMatch(makeBaseResume(), hybridMatch, DEFAULT_PROFILE);
    const resMismatch = computeDeterministicMatch(makeBaseResume(), mismatchCity, DEFAULT_PROFILE);
    const resNoPrefs = computeDeterministicMatch(makeBaseResume(), mismatchCity, null);

    expect(resRemote.categoryScores.location).toBe(100);
    expect(resRemote.categoryScores.role).toBe(25); // Backend vs Frontend mismatch
    expect(resHybrid.categoryScores.location).toBe(90);
    expect(resMismatch.categoryScores.location).toBe(30);
    expect(resNoPrefs.categoryScores.location).toBe(100);

    // Deterministic repeatability
    const secondRun = computeDeterministicMatch(makeBaseResume(), hybridMatch, DEFAULT_PROFILE);
    expect(secondRun).toEqual(resHybrid);
  });
});
