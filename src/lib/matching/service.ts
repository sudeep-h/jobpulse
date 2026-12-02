import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { assertOwnership } from "@/lib/auth-guard";
import { isGeminiConfigured } from "@/lib/env";
import {
  BadRequestError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
} from "@/lib/errors";
import { aiDeepAnalysisSchema, runAiDeepAnalysis } from "@/lib/matching/ai-analyzer";
import { deterministicMatchingProvider } from "@/lib/matching/deterministic-matcher";
import type {
  AiDeepAnalysis,
  AiQuotaStatus,
  BatchJobMatchSummary,
  DeterministicMatchResult,
  JobMatchResponse,
  MatchJobInput,
  MatchResumeInput,
  MatchUserProfileInput,
} from "@/lib/matching/types";
import { getPrisma } from "@/lib/prisma";
import type { ExtractedResumeSkill } from "@/lib/resume-types";

export const DAILY_AI_ANALYSIS_LIMIT = 10;
export const MAX_BATCH_MATCH_JOBS = 50;

export const batchMatchSchema = z.object({
  jobIds: z
    .array(z.string().trim().min(1))
    .min(1, "Provide at least 1 job ID")
    .max(MAX_BATCH_MATCH_JOBS, `Provide at most ${MAX_BATCH_MATCH_JOBS} job IDs`),
  resumeVersionId: z.string().trim().min(1).optional(),
});

export const aiMatchBodySchema = z.object({
  resumeVersionId: z.string().trim().min(1).optional(),
});

function getStartOfUtcDay(date: Date = new Date()): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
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

function parseAiAnalysisJson(raw: Prisma.JsonValue | null): AiDeepAnalysis | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const parsed = aiDeepAnalysisSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

type ResumeVersionRecord = {
  id: string;
  userId: string;
  label: string;
  isDefault: boolean;
  extractedSkills: Prisma.JsonValue;
  totalExperienceYears: number | null;
  detectedRoles: string[];
  extractedText: string | null;
};

export function toMatchResumeInput(record: ResumeVersionRecord): MatchResumeInput {
  return {
    id: record.id,
    label: record.label,
    extractedSkills: parseExtractedSkillsJson(record.extractedSkills),
    estimatedYears: record.totalExperienceYears,
    detectedRoles: record.detectedRoles,
    parsedText: record.extractedText,
  };
}

export async function resolveUserResume(
  sessionUserId: string,
  resumeVersionId?: string,
): Promise<ResumeVersionRecord | null> {
  const prisma = getPrisma();

  if (resumeVersionId) {
    const version = await prisma.resumeVersion.findUnique({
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
    if (!version) {
      throw new NotFoundError("Resume version was not found");
    }
    assertOwnership(version.userId, sessionUserId);
    return version;
  }

  return prisma.resumeVersion.findFirst({
    where: { userId: sessionUserId },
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
}

async function fetchUserProfileInput(
  sessionUserId: string,
): Promise<MatchUserProfileInput | null> {
  const prisma = getPrisma();
  const profile = await prisma.userProfile.findUnique({
    where: { userId: sessionUserId },
    select: {
      yearsOfExperience: true,
      preferredLocations: true,
      preferredWorkModes: true,
      targetRoles: true,
    },
  });

  if (!profile) return null;

  return {
    experienceYears: profile.yearsOfExperience,
    preferredLocations: profile.preferredLocations,
    preferredWorkModes: profile.preferredWorkModes.map((m) => String(m)),
    targetRoles: profile.targetRoles,
  };
}

/**
 * Count combined daily UTC AI generations (`aiGeneratedAt` + `applyKitGeneratedAt`)
 * against the shared `DAILY_AI_ANALYSIS_LIMIT` (10/day).
 */
export async function getDailyAiQuota(sessionUserId: string): Promise<AiQuotaStatus> {
  const prisma = getPrisma();
  const startOfDay = getStartOfUtcDay();
  const [analysisUsed, applyKitUsed] = await Promise.all([
    prisma.resumeJobMatch.count({
      where: {
        userId: sessionUserId,
        aiGeneratedAt: {
          gte: startOfDay,
        },
      },
    }),
    prisma.resumeJobMatch.count({
      where: {
        userId: sessionUserId,
        applyKitGeneratedAt: {
          gte: startOfDay,
        },
      },
    }),
  ]);
  const used = analysisUsed + applyKitUsed;
  return {
    used,
    limit: DAILY_AI_ANALYSIS_LIMIT,
    remaining: Math.max(0, DAILY_AI_ANALYSIS_LIMIT - used),
  };
}

export async function loadJobForMatch(jobId: string): Promise<MatchJobInput> {
  const prisma = getPrisma();
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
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
    },
  });

  if (!job) {
    throw new NotFoundError(`Job '${jobId}' was not found`);
  }

  return {
    id: job.id,
    title: job.title,
    companyName: job.company.name,
    locationRaw: job.locationRaw,
    city: job.city,
    country: job.country,
    workMode: String(job.workMode),
    experienceMinYears: job.experienceMinYears,
    experienceMaxYears: job.experienceMaxYears,
    descriptionText: job.descriptionText,
    skills: job.skills,
  };
}

/**
 * Compute and persist (or refresh) the deterministic match for `(resumeVersionId, jobId)`,
 * returning any cached AI deep analysis and daily quota status.
 */
export async function getOrComputeJobMatch(params: {
  sessionUserId: string;
  jobId: string;
  resumeVersionId?: string;
}): Promise<JobMatchResponse> {
  const { sessionUserId, jobId, resumeVersionId } = params;
  const prisma = getPrisma();

  const resumeRecord = await resolveUserResume(sessionUserId, resumeVersionId);
  if (!resumeRecord) {
    throw new BadRequestError("Upload a resume first to view your personalized match score.");
  }

  const [jobInput, userProfile, existingMatch, aiQuota] = await Promise.all([
    loadJobForMatch(jobId),
    fetchUserProfileInput(sessionUserId),
    prisma.resumeJobMatch.findUnique({
      where: {
        resumeVersionId_jobId: {
          resumeVersionId: resumeRecord.id,
          jobId,
        },
      },
      select: {
        id: true,
        aiAnalysisJson: true,
        aiGeneratedAt: true,
      },
    }),
    getDailyAiQuota(sessionUserId),
  ]);

  const resumeInput = toMatchResumeInput(resumeRecord);
  const match: DeterministicMatchResult = await deterministicMatchingProvider.score({
    resume: resumeInput,
    job: jobInput,
    userProfile,
  });

  await prisma.resumeJobMatch.upsert({
    where: {
      resumeVersionId_jobId: {
        resumeVersionId: resumeRecord.id,
        jobId,
      },
    },
    create: {
      userId: sessionUserId,
      resumeVersionId: resumeRecord.id,
      jobId,
      score: match.overallScore,
      breakdownJson: match as unknown as Prisma.InputJsonValue,
    },
    update: {
      score: match.overallScore,
      breakdownJson: match as unknown as Prisma.InputJsonValue,
    },
  });

  const cachedAi = existingMatch ? parseAiAnalysisJson(existingMatch.aiAnalysisJson) : null;

  return {
    resume: {
      id: resumeRecord.id,
      label: resumeRecord.label,
      isDefault: resumeRecord.isDefault,
    },
    match,
    aiAnalysis: cachedAi,
    aiGeneratedAt: existingMatch?.aiGeneratedAt?.toISOString() ?? null,
    aiQuota,
    aiConfigured: isGeminiConfigured(),
  };
}

/**
 * Return cached AI deep analysis if already persisted for `(resumeVersionId, jobId)`,
 * or run Gemini analysis (enforcing the 10/day quota) and cache it in PostgreSQL.
 */
export async function runOrGetCachedAiMatchAnalysis(params: {
  sessionUserId: string;
  jobId: string;
  resumeVersionId?: string;
}): Promise<JobMatchResponse> {
  const baseline = await getOrComputeJobMatch(params);

  if (baseline.aiAnalysis) {
    return baseline;
  }

  if (!isGeminiConfigured()) {
    throw new ServiceUnavailableError(
      "AI deep analysis is not configured in this environment. Deterministic match remains active.",
    );
  }

  if (baseline.aiQuota.used >= baseline.aiQuota.limit) {
    throw new RateLimitError(
      `Daily limit of ${DAILY_AI_ANALYSIS_LIMIT} AI deep analyses reached. Cached analyses remain available.`,
    );
  }

  const [resumeRecord, jobInput] = await Promise.all([
    resolveUserResume(params.sessionUserId, baseline.resume.id),
    loadJobForMatch(params.jobId),
  ]);

  if (!resumeRecord) {
    throw new NotFoundError("Resume version was not found");
  }

  const aiResult = await runAiDeepAnalysis({
    resume: toMatchResumeInput(resumeRecord),
    job: jobInput,
    deterministicResult: baseline.match,
  });

  if (!aiResult.ok) {
    if (aiResult.code === "RATE_LIMITED") {
      throw new RateLimitError(aiResult.message);
    }
    throw new ServiceUnavailableError(aiResult.message);
  }

  const prisma = getPrisma();
  const generatedAt = new Date();
  await prisma.resumeJobMatch.update({
    where: {
      resumeVersionId_jobId: {
        resumeVersionId: baseline.resume.id,
        jobId: params.jobId,
      },
    },
    data: {
      aiAnalysisJson: aiResult.analysis as unknown as Prisma.InputJsonValue,
      aiGeneratedAt: generatedAt,
    },
  });

  const updatedUsed = Math.min(DAILY_AI_ANALYSIS_LIMIT, baseline.aiQuota.used + 1);
  return {
    ...baseline,
    aiAnalysis: aiResult.analysis,
    aiGeneratedAt: generatedAt.toISOString(),
    aiQuota: {
      used: updatedUsed,
      limit: DAILY_AI_ANALYSIS_LIMIT,
      remaining: Math.max(0, DAILY_AI_ANALYSIS_LIMIT - updatedUsed),
    },
  };
}

/**
 * Compute lightweight deterministic match summaries for a batch of up to 50 jobs.
 */
export async function computeBatchJobMatches(params: {
  sessionUserId: string;
  jobIds: string[];
  resumeVersionId?: string;
}): Promise<{ resumeId: string | null; matches: BatchJobMatchSummary[] }> {
  const uniqueIds = Array.from(new Set(params.jobIds));
  const prisma = getPrisma();

  const resumeRecord = await resolveUserResume(params.sessionUserId, params.resumeVersionId);
  if (!resumeRecord) {
    return { resumeId: null, matches: [] };
  }

  const [jobs, userProfile] = await Promise.all([
    prisma.job.findMany({
      where: {
        id: { in: uniqueIds },
        status: "ACTIVE",
      },
      select: {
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
      },
    }),
    fetchUserProfileInput(params.sessionUserId),
  ]);

  const resumeInput = toMatchResumeInput(resumeRecord);
  const matches: BatchJobMatchSummary[] = [];

  for (const job of jobs) {
    const result = await deterministicMatchingProvider.score({
      resume: resumeInput,
      job: {
        id: job.id,
        title: job.title,
        companyName: job.company.name,
        locationRaw: job.locationRaw,
        city: job.city,
        country: job.country,
        workMode: String(job.workMode),
        experienceMinYears: job.experienceMinYears,
        experienceMaxYears: job.experienceMaxYears,
        descriptionText: job.descriptionText,
        skills: job.skills,
      },
      userProfile,
    });

    const totalRequired =
      result.requiredSkillsCount > 0 ? result.requiredSkillsCount : result.preferredSkillsCount;
    const matchedCount = result.matchedSkills.length;

    matches.push({
      jobId: job.id,
      overallScore: result.overallScore,
      tier: result.tier,
      matchedCount,
      totalRequired,
      matchedSkills: result.matchedSkills,
    });
  }

  return {
    resumeId: resumeRecord.id,
    matches,
  };
}

/**
 * Server-side helper for SSR job-list pages (`/jobs`, `/companies/[slug]`):
 * computes match badges AND returns the user's default resume label without duplicating queries.
 */
export async function computeJobListMatchContext(
  sessionUserId: string | undefined | null,
  jobIds: string[],
): Promise<{
  resumeLabel: string | null;
  badges: Record<string, BatchJobMatchSummary>;
}> {
  if (!sessionUserId) {
    return { resumeLabel: null, badges: {} };
  }

  try {
    const resumeRecord = await resolveUserResume(sessionUserId);
    if (!resumeRecord) {
      return { resumeLabel: null, badges: {} };
    }
    if (jobIds.length === 0) {
      return { resumeLabel: resumeRecord.label, badges: {} };
    }

    const { matches } = await computeBatchJobMatches({
      sessionUserId,
      jobIds: jobIds.slice(0, MAX_BATCH_MATCH_JOBS),
      resumeVersionId: resumeRecord.id,
    });
    const badges: Record<string, BatchJobMatchSummary> = {};
    for (const item of matches) {
      badges[item.jobId] = item;
    }
    return {
      resumeLabel: resumeRecord.label,
      badges,
    };
  } catch {
    return { resumeLabel: null, badges: {} };
  }
}

/**
 * Server-side helper for SSR job-list pages (`/jobs`, `/`, `/companies/[slug]`):
 * computes match badges for the current page of jobs only when a user is signed in
 * and has at least one uploaded resume.
 */
export async function computeMatchBadgesForUser(
  sessionUserId: string | undefined | null,
  jobIds: string[],
): Promise<Record<string, BatchJobMatchSummary>> {
  if (!sessionUserId || jobIds.length === 0) {
    return {};
  }

  try {
    const { matches } = await computeBatchJobMatches({
      sessionUserId,
      jobIds: jobIds.slice(0, MAX_BATCH_MATCH_JOBS),
    });
    const map: Record<string, BatchJobMatchSummary> = {};
    for (const item of matches) {
      map[item.jobId] = item;
    }
    return map;
  } catch {
    return {};
  }
}
