import type { Prisma, WorkMode } from "@prisma/client";
import { assertOwnership } from "@/lib/auth-guard";
import { NotFoundError } from "@/lib/errors";
import { computeDeterministicMatch } from "@/lib/matching/deterministic-matcher";
import type {
  DeterministicMatchResult,
  MatchJobInput,
  MatchResumeInput,
  MatchUserProfileInput,
} from "@/lib/matching/types";
import { getPrisma } from "@/lib/prisma";
import type { ExtractedResumeSkill } from "@/lib/resume-types";
import { getEstimatedHoursForSkill } from "@/lib/roadmaps/curriculum-catalog";
import {
  classifyJobSkills,
  getRelatedSkills,
  resolveCanonicalSkill,
} from "@/lib/skills-dictionary";

export const MAX_SKILL_ROI_JOBS = 250;
export const MAX_SKILL_ROI_CANDIDATES = 12;
export const MAX_SKILL_ROI_RESULTS = 6;
export const STRONG_MATCH_THRESHOLD = 75;
export const NEAR_MISS_MIN_SCORE = 40;
export const NEAR_MISS_MAX_SCORE = 74;

export interface SkillRoiResumeOptionDto {
  id: string;
  label: string;
  isDefault: boolean;
}

export interface SkillRoiCandidateDto {
  skill: string;
  unlockedStrongRoles: number;
  avgScoreLift: number;
  affectedJobsCount: number;
  estimatedHours: number;
  bridgeFromSkill: string | null;
}

export interface SkillRoiComboDto {
  skills: [string, string];
  unlockedStrongRoles: number;
  combinedHours: number;
}

export interface SkillRoiReportDto {
  hasResume: boolean;
  resume: SkillRoiResumeOptionDto | null;
  resumes: SkillRoiResumeOptionDto[];
  evaluatedJobsCount: number;
  currentStrongMatches: number;
  nearMissJobsCount: number;
  candidates: SkillRoiCandidateDto[];
  topCombo: SkillRoiComboDto | null;
}

function parseExtractedSkillsJson(raw: Prisma.JsonValue): ExtractedResumeSkill[] {
  if (!Array.isArray(raw)) return [];
  const validSources = new Set(["experience", "skills_section", "general"]);
  const result: ExtractedResumeSkill[] = [];
  for (const item of raw) {
    if (
      item &&
      typeof item === "object" &&
      !Array.isArray(item) &&
      typeof item.name === "string" &&
      typeof item.source === "string" &&
      validSources.has(item.source)
    ) {
      result.push({
        name: item.name,
        source: item.source as ExtractedResumeSkill["source"],
      });
    }
  }
  return result;
}

function canonicalizeSkill(name: string): string {
  return resolveCanonicalSkill(name)?.name ?? name.trim();
}

function buildResumeSkillSet(resume: MatchResumeInput): Set<string> {
  const set = new Set<string>();
  for (const item of resume.extractedSkills) {
    const canonical = canonicalizeSkill(item.name);
    if (canonical) set.add(canonical);
  }
  return set;
}

function detectBridgeSkill(targetSkill: string, resumeSkills: Set<string>): string | null {
  if (resumeSkills.has(targetSkill)) return null;
  const related = getRelatedSkills(targetSkill);
  return related.find((candidate) => resumeSkills.has(candidate)) ?? null;
}

/**
 * Pure in-memory Skill ROI simulation over an already-loaded resume, profile, and job list.
 * Runs at zero LLM cost using `computeDeterministicMatch`.
 */
export function simulateSkillRoiFromInputs(params: {
  resume: MatchResumeInput;
  jobs: MatchJobInput[];
  userProfile?: MatchUserProfileInput | null;
  resumes?: SkillRoiResumeOptionDto[];
  resumeMeta?: SkillRoiResumeOptionDto;
}): SkillRoiReportDto {
  const { resume, jobs, userProfile } = params;
  const resumeMeta = params.resumeMeta ?? {
    id: resume.id,
    label: resume.label,
    isDefault: true,
  };
  const resumes = params.resumes ?? [resumeMeta];

  if (jobs.length === 0) {
    return {
      hasResume: true,
      resume: resumeMeta,
      resumes,
      evaluatedJobsCount: 0,
      currentStrongMatches: 0,
      nearMissJobsCount: 0,
      candidates: [],
      topCombo: null,
    };
  }

  const baselineEntries: Array<{
    job: MatchJobInput;
    result: DeterministicMatchResult;
    requiredSkillSet: Set<string>;
  }> = [];

  let currentStrongMatches = 0;
  let nearMissJobsCount = 0;
  const nearMissSkillFreq = new Map<string, number>();

  for (const job of jobs) {
    const result = computeDeterministicMatch(resume, job, userProfile);
    const { requiredSkills } = classifyJobSkills(job.descriptionText ?? "", job.skills);
    const requiredSkillSet = new Set(requiredSkills);

    baselineEntries.push({ job, result, requiredSkillSet });

    if (result.overallScore >= STRONG_MATCH_THRESHOLD) {
      currentStrongMatches += 1;
    } else if (
      result.overallScore >= NEAR_MISS_MIN_SCORE &&
      result.overallScore <= NEAR_MISS_MAX_SCORE
    ) {
      nearMissJobsCount += 1;
      for (const missingSkill of result.missingRequiredSkills) {
        const canonical = canonicalizeSkill(missingSkill);
        if (!canonical) continue;
        nearMissSkillFreq.set(canonical, (nearMissSkillFreq.get(canonical) ?? 0) + 1);
      }
      for (const partial of result.partialSkills) {
        const canonical = canonicalizeSkill(partial.jobSkill);
        if (!canonical || !requiredSkillSet.has(canonical)) continue;
        nearMissSkillFreq.set(canonical, (nearMissSkillFreq.get(canonical) ?? 0) + 1);
      }
    }
  }

  const candidateSkillNames = Array.from(nearMissSkillFreq.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    })
    .slice(0, MAX_SKILL_ROI_CANDIDATES)
    .map(([skill]) => skill);

  if (candidateSkillNames.length === 0) {
    return {
      hasResume: true,
      resume: resumeMeta,
      resumes,
      evaluatedJobsCount: jobs.length,
      currentStrongMatches,
      nearMissJobsCount,
      candidates: [],
      topCombo: null,
    };
  }

  const resumeSkillSet = buildResumeSkillSet(resume);
  const candidates: SkillRoiCandidateDto[] = [];

  for (const candidateSkill of candidateSkillNames) {
    const simulatedResume: MatchResumeInput = {
      ...resume,
      extractedSkills: [
        ...resume.extractedSkills,
        { name: candidateSkill, source: "experience" },
      ],
    };

    let unlockedStrongRoles = 0;
    let totalLiftOnAffected = 0;
    let affectedJobsCount = 0;

    for (const entry of baselineEntries) {
      const requiresCandidate = entry.requiredSkillSet.has(candidateSkill);
      const isAlreadyStrong = entry.result.overallScore >= STRONG_MATCH_THRESHOLD;

      if (!requiresCandidate && isAlreadyStrong) {
        continue;
      }

      const simResult = computeDeterministicMatch(simulatedResume, entry.job, userProfile);

      if (!isAlreadyStrong && simResult.overallScore >= STRONG_MATCH_THRESHOLD) {
        unlockedStrongRoles += 1;
      }

      if (requiresCandidate) {
        affectedJobsCount += 1;
        totalLiftOnAffected += Math.max(0, simResult.overallScore - entry.result.overallScore);
      }
    }

    const avgScoreLift =
      affectedJobsCount > 0
        ? Math.round((totalLiftOnAffected / affectedJobsCount) * 10) / 10
        : 0;

    const bridgeFromSkill = detectBridgeSkill(candidateSkill, resumeSkillSet);
    const estimatedHours = getEstimatedHoursForSkill(candidateSkill, bridgeFromSkill);

    candidates.push({
      skill: candidateSkill,
      unlockedStrongRoles,
      avgScoreLift,
      affectedJobsCount,
      estimatedHours,
      bridgeFromSkill,
    });
  }

  candidates.sort((a, b) => {
    if (b.unlockedStrongRoles !== a.unlockedStrongRoles) {
      return b.unlockedStrongRoles - a.unlockedStrongRoles;
    }
    if (b.avgScoreLift !== a.avgScoreLift) {
      return b.avgScoreLift - a.avgScoreLift;
    }
    if (b.affectedJobsCount !== a.affectedJobsCount) {
      return b.affectedJobsCount - a.affectedJobsCount;
    }
    return a.skill.localeCompare(b.skill);
  });

  const topCandidates = candidates.slice(0, MAX_SKILL_ROI_RESULTS);

  let topCombo: SkillRoiComboDto | null = null;
  if (topCandidates.length >= 2) {
    const [first, second] = topCandidates;
    const comboResume: MatchResumeInput = {
      ...resume,
      extractedSkills: [
        ...resume.extractedSkills,
        { name: first.skill, source: "experience" },
        { name: second.skill, source: "experience" },
      ],
    };

    let comboUnlocked = 0;
    for (const entry of baselineEntries) {
      if (entry.result.overallScore >= STRONG_MATCH_THRESHOLD) continue;
      const comboResult = computeDeterministicMatch(comboResume, entry.job, userProfile);
      if (comboResult.overallScore >= STRONG_MATCH_THRESHOLD) {
        comboUnlocked += 1;
      }
    }

    topCombo = {
      skills: [first.skill, second.skill],
      unlockedStrongRoles: comboUnlocked,
      combinedHours: first.estimatedHours + second.estimatedHours,
    };
  }

  return {
    hasResume: true,
    resume: resumeMeta,
    resumes,
    evaluatedJobsCount: jobs.length,
    currentStrongMatches,
    nearMissJobsCount,
    candidates: topCandidates,
    topCombo,
  };
}

const JOB_SELECT = {
  id: true,
  title: true,
  locationRaw: true,
  city: true,
  country: true,
  workMode: true,
  experienceMinYears: true,
  experienceMaxYears: true,
  descriptionText: true,
  company: {
    select: { name: true },
  },
  skills: {
    select: {
      skillName: true,
      isRequired: true,
    },
  },
} satisfies Prisma.JobSelect;

type JobQueryRow = Prisma.JobGetPayload<{ select: typeof JOB_SELECT }>;

function mapJobRowToMatchInput(row: JobQueryRow): MatchJobInput {
  return {
    id: row.id,
    title: row.title,
    companyName: row.company.name,
    locationRaw: row.locationRaw,
    city: row.city,
    country: row.country,
    workMode: String(row.workMode),
    experienceMinYears: row.experienceMinYears,
    experienceMaxYears: row.experienceMaxYears,
    descriptionText: row.descriptionText,
    skills: row.skills,
  };
}

/**
 * Compute a personalized, zero-LLM Skill ROI report for the authenticated user
 * across up to 250 active jobs (prioritizing preferred cities/work modes).
 */
export async function computeSkillRoiReport(
  userId: string,
  resumeVersionId?: string,
): Promise<SkillRoiReportDto> {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }

  const allResumeRows = await prisma.resumeVersion.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      userId: true,
      label: true,
      isDefault: true,
      extractedSkills: true,
      totalExperienceYears: true,
      detectedRoles: true,
      extractedText: true,
    },
  });

  if (resumeVersionId) {
    const requested = await prisma.resumeVersion.findUnique({
      where: { id: resumeVersionId },
      select: {
        id: true,
        userId: true,
        label: true,
        isDefault: true,
        extractedSkills: true,
        totalExperienceYears: true,
        detectedRoles: true,
        extractedText: true,
      },
    });
    if (!requested) {
      throw new NotFoundError("Resume version was not found");
    }
    assertOwnership(requested.userId, userId);

    const resumeOptions: SkillRoiResumeOptionDto[] = allResumeRows.map((r) => ({
      id: r.id,
      label: r.label,
      isDefault: r.isDefault,
    }));

    const profileRow = await prisma.userProfile.findUnique({
      where: { userId },
      select: {
        yearsOfExperience: true,
        preferredLocations: true,
        preferredWorkModes: true,
        targetRoles: true,
      },
    });

    const userProfile: MatchUserProfileInput | null = profileRow
      ? {
          experienceYears: profileRow.yearsOfExperience,
          preferredLocations: profileRow.preferredLocations,
          preferredWorkModes: profileRow.preferredWorkModes.map((m) => String(m)),
          targetRoles: profileRow.targetRoles,
        }
      : null;

    const jobs = await loadPrioritizedActiveJobs(
      profileRow?.preferredLocations ?? [],
      profileRow?.preferredWorkModes ?? [],
    );

    return simulateSkillRoiFromInputs({
      resume: {
        id: requested.id,
        label: requested.label,
        extractedSkills: parseExtractedSkillsJson(requested.extractedSkills),
        estimatedYears: requested.totalExperienceYears,
        detectedRoles: requested.detectedRoles,
        parsedText: requested.extractedText,
      },
      jobs,
      userProfile,
      resumes: resumeOptions,
      resumeMeta: {
        id: requested.id,
        label: requested.label,
        isDefault: requested.isDefault,
      },
    });
  }

  if (allResumeRows.length === 0) {
    return {
      hasResume: false,
      resume: null,
      resumes: [],
      evaluatedJobsCount: 0,
      currentStrongMatches: 0,
      nearMissJobsCount: 0,
      candidates: [],
      topCombo: null,
    };
  }

  const selected = allResumeRows[0];
  const resumeOptions: SkillRoiResumeOptionDto[] = allResumeRows.map((r) => ({
    id: r.id,
    label: r.label,
    isDefault: r.isDefault,
  }));

  const profileRow = await prisma.userProfile.findUnique({
    where: { userId },
    select: {
      yearsOfExperience: true,
      preferredLocations: true,
      preferredWorkModes: true,
      targetRoles: true,
    },
  });

  const userProfile: MatchUserProfileInput | null = profileRow
    ? {
        experienceYears: profileRow.yearsOfExperience,
        preferredLocations: profileRow.preferredLocations,
        preferredWorkModes: profileRow.preferredWorkModes.map((m) => String(m)),
        targetRoles: profileRow.targetRoles,
      }
    : null;

  const jobs = await loadPrioritizedActiveJobs(
    profileRow?.preferredLocations ?? [],
    profileRow?.preferredWorkModes ?? [],
  );

  return simulateSkillRoiFromInputs({
    resume: {
      id: selected.id,
      label: selected.label,
      extractedSkills: parseExtractedSkillsJson(selected.extractedSkills),
      estimatedYears: selected.totalExperienceYears,
      detectedRoles: selected.detectedRoles,
      parsedText: selected.extractedText,
    },
    jobs,
    userProfile,
    resumes: resumeOptions,
    resumeMeta: {
      id: selected.id,
      label: selected.label,
      isDefault: selected.isDefault,
    },
  });
}

async function loadPrioritizedActiveJobs(
  preferredLocations: string[],
  preferredWorkModes: WorkMode[],
): Promise<MatchJobInput[]> {
  const prisma = getPrisma();
  const cleanLocations = preferredLocations.map((loc) => loc.trim()).filter(Boolean);
  const validModes = preferredWorkModes.filter(
    (mode) => mode !== "UNKNOWN" && mode !== "UNSPECIFIED",
  );

  const collected: JobQueryRow[] = [];

  if (cleanLocations.length > 0 || validModes.length > 0) {
    const preferenceFilters: Prisma.JobWhereInput[] = [];
    for (const loc of cleanLocations) {
      if (loc.toLowerCase().includes("remote")) {
        preferenceFilters.push({ workMode: "REMOTE" });
      } else {
        preferenceFilters.push({ city: { contains: loc, mode: "insensitive" } });
        preferenceFilters.push({ locationRaw: { contains: loc, mode: "insensitive" } });
      }
    }
    if (validModes.length > 0) {
      preferenceFilters.push({ workMode: { in: validModes } });
    }

    const preferredRows = await prisma.job.findMany({
      where: {
        status: "ACTIVE",
        OR: preferenceFilters,
      },
      orderBy: [{ publishedAt: "desc" }, { lastVerifiedAt: "desc" }],
      take: MAX_SKILL_ROI_JOBS,
      select: JOB_SELECT,
    });
    collected.push(...preferredRows);
  }

  const remaining = MAX_SKILL_ROI_JOBS - collected.length;
  if (remaining > 0) {
    const excludeIds = collected.map((row) => row.id);
    const fallbackRows = await prisma.job.findMany({
      where: {
        status: "ACTIVE",
        ...(excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}),
      },
      orderBy: [{ publishedAt: "desc" }, { lastVerifiedAt: "desc" }],
      take: remaining,
      select: JOB_SELECT,
    });
    collected.push(...fallbackRows);
  }

  return collected.map(mapJobRowToMatchInput);
}
