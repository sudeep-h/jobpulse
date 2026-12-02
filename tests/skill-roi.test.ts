import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    user: {
      findUnique: vi.fn(),
    },
    resumeVersion: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    userProfile: {
      findUnique: vi.fn(),
    },
    job: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => mockPrisma,
}));

import { ForbiddenError } from "@/lib/errors";
import {
  computeSkillRoiReport,
  simulateSkillRoiFromInputs,
} from "@/lib/matching/skill-roi";
import type {
  MatchJobInput,
  MatchResumeInput,
  MatchUserProfileInput,
} from "@/lib/matching/types";

function makeResume(overrides: Partial<MatchResumeInput> = {}): MatchResumeInput {
  return {
    id: "res-1",
    label: "Backend Resume",
    extractedSkills: [
      { name: "Node.js", source: "experience" },
      { name: "TypeScript", source: "experience" },
      { name: "MongoDB", source: "experience" },
    ],
    estimatedYears: 2,
    detectedRoles: ["Backend Engineer"],
    ...overrides,
  };
}

const PROFILE: MatchUserProfileInput = {
  experienceYears: 2,
  preferredLocations: ["Bengaluru"],
  preferredWorkModes: ["HYBRID", "ONSITE"],
  targetRoles: ["Backend Engineer"],
};

function makeJob(
  id: string,
  requiredSkills: string[],
  overrides: Partial<MatchJobInput> = {},
): MatchJobInput {
  return {
    id,
    title: "Backend Engineer",
    companyName: "Acme India",
    locationRaw: "Bengaluru, India",
    city: "Bengaluru",
    country: "India",
    workMode: "HYBRID",
    experienceMinYears: 3,
    experienceMaxYears: 6,
    descriptionText: `Requirements:\n- ${requiredSkills.join(", ")}`,
    skills: requiredSkills.map((skillName) => ({ skillName, isRequired: true })),
    ...overrides,
  };
}

describe("Skill ROI Calculator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ranks candidates by unlocked >=75% strong roles then avgScoreLift and detects bridge skills", () => {
    const resume = makeResume();
    const jobs: MatchJobInput[] = [
      // Already strong (>= 75%): Node.js + TypeScript + MongoDB (93%)
      makeJob("job-strong-1", ["Node.js", "TypeScript", "MongoDB"]),
      // 3 near-miss roles (~69% baseline via MongoDB partial credit for PostgreSQL) unlocked by PostgreSQL (77%)
      makeJob("job-pg-1", ["Node.js", "TypeScript", "PostgreSQL", "Redis"]),
      makeJob("job-pg-2", ["Node.js", "TypeScript", "PostgreSQL", "GraphQL"]),
      makeJob("job-pg-3", ["Node.js", "TypeScript", "PostgreSQL", "Go"]),
      // 2 near-miss roles (71% baseline) unlocked by Docker (93%)
      makeJob("job-docker-1", ["Node.js", "TypeScript", "Docker"]),
      makeJob("job-docker-2", ["Node.js", "TypeScript", "Docker"]),
      // 1 near-miss role (52% baseline) needing BOTH PostgreSQL + Docker to reach 77%
      makeJob("job-combo-1", ["Node.js", "PostgreSQL", "Docker", "Python"]),
    ];

    const report = simulateSkillRoiFromInputs({
      resume,
      jobs,
      userProfile: PROFILE,
    });

    expect(report.hasResume).toBe(true);
    expect(report.evaluatedJobsCount).toBe(7);
    expect(report.currentStrongMatches).toBe(1);
    expect(report.nearMissJobsCount).toBe(6);
    expect(report.candidates.length).toBeGreaterThanOrEqual(2);

    const top = report.candidates[0];
    expect(top.skill).toBe("PostgreSQL");
    expect(top.unlockedStrongRoles).toBe(3);
    expect(top.affectedJobsCount).toBe(4);
    expect(top.avgScoreLift).toBeGreaterThan(0);
    // MongoDB is on the resume, so bridgeFromSkill should be detected and hours discounted (7h vs 12h)
    expect(top.bridgeFromSkill).toBe("MongoDB");
    expect(top.estimatedHours).toBe(7);

    const second = report.candidates[1];
    expect(second.skill).toBe("Docker");
    expect(second.unlockedStrongRoles).toBe(2);
    expect(second.bridgeFromSkill).toBeNull();
    expect(second.estimatedHours).toBe(8);

    // Top 2 combo: PostgreSQL + Docker unlocks 3 + 2 + 1 (job-combo-1) = 6 roles
    expect(report.topCombo).not.toBeNull();
    expect(report.topCombo?.skills).toEqual(["PostgreSQL", "Docker"]);
    expect(report.topCombo?.unlockedStrongRoles).toBe(6);
    expect(report.topCombo?.combinedHours).toBe(7 + 8);
  });

  it("breaks ties on unlockedStrongRoles using avgScoreLift DESC", () => {
    const resume = makeResume({
      extractedSkills: [
        { name: "Node.js", source: "experience" },
        { name: "TypeScript", source: "experience" },
        { name: "MongoDB", source: "experience" },
      ],
    });

    // job-redis: 2/3 required -> 71% baseline -> 93% with Redis (+22 lift)
    // job-gql: 3/4 required in non-preferred city -> 71% baseline -> 87% with GraphQL (+16 lift)
    const jobs: MatchJobInput[] = [
      makeJob("job-redis", ["Node.js", "TypeScript", "Redis"]),
      makeJob("job-gql", ["Node.js", "TypeScript", "MongoDB", "GraphQL"], {
        city: "Pune",
        locationRaw: "Pune, India",
        workMode: "ONSITE",
      }),
    ];

    const report = simulateSkillRoiFromInputs({
      resume,
      jobs,
      userProfile: PROFILE,
    });

    expect(report.candidates).toHaveLength(2);
    expect(report.candidates[0].unlockedStrongRoles).toBe(1);
    expect(report.candidates[1].unlockedStrongRoles).toBe(1);
    expect(report.candidates[0].skill).toBe("Redis");
    expect(report.candidates[0].avgScoreLift).toBeGreaterThan(
      report.candidates[1].avgScoreLift,
    );
  });

  it("returns a clean empty-state DTO when the user has not uploaded any resume", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "user-1" });
    mockPrisma.resumeVersion.findMany.mockResolvedValue([]);

    const report = await computeSkillRoiReport("user-1");

    expect(report).toEqual({
      hasResume: false,
      resume: null,
      resumes: [],
      evaluatedJobsCount: 0,
      currentStrongMatches: 0,
      nearMissJobsCount: 0,
      candidates: [],
      topCombo: null,
    });
    expect(mockPrisma.job.findMany).not.toHaveBeenCalled();
  });

  it("enforces ownership when a resumeVersionId belonging to another user is passed", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "user-attacker" });
    mockPrisma.resumeVersion.findMany.mockResolvedValue([]);
    mockPrisma.resumeVersion.findUnique.mockResolvedValue({
      id: "res-victim",
      userId: "user-victim",
      label: "Private Resume",
      isDefault: true,
      extractedSkills: [],
      totalExperienceYears: 3,
      detectedRoles: [],
      extractedText: "",
    });

    await expect(
      computeSkillRoiReport("user-attacker", "res-victim"),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
