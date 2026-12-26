import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { assertOwnership } from "@/lib/auth-guard";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { computeBatchJobMatches } from "@/lib/matching/service";
import { getPrisma } from "@/lib/prisma";
import {
  APPLICATION_INCLUDE,
  computeApplicationStats,
  dbStatusToStage,
  mapApplicationToDetailDto,
  mapApplicationToSummaryDto,
  stageToDbStatus,
} from "@/lib/applications/mapper";
import {
  APPLICATION_STAGES,
  type ApplicationDetailDto,
  type ApplicationStage,
  type ApplicationsWorkspaceDto,
  type JobApplicationStatusDto,
} from "@/lib/applications/types";

const nullableIsoDateSchema = z
  .union([z.string().trim().min(1), z.null()])
  .optional()
  .refine(
    (value) => {
      if (value === undefined || value === null) return true;
      return !Number.isNaN(Date.parse(value));
    },
    { message: "Must be a valid ISO date/time string or null" },
  );

export const applicationStageSchema = z.enum(APPLICATION_STAGES);

export const createApplicationBodySchema = z.object({
  jobId: z.string().trim().min(1, "jobId is required"),
  stage: applicationStageSchema.optional(),
  resumeVersionId: z.string().trim().min(1).optional(),
  notes: z.string().trim().max(4000).optional(),
});

export const updateApplicationBodySchema = z
  .object({
    stage: applicationStageSchema.optional(),
    resumeVersionId: z.union([z.string().trim().min(1), z.null()]).optional(),
    interviewAt: nullableIsoDateSchema,
    followUpAt: nullableIsoDateSchema,
    notes: z.union([z.string().trim().max(4000), z.null()]).optional(),
    eventNote: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) =>
      data.stage !== undefined ||
      data.resumeVersionId !== undefined ||
      data.interviewAt !== undefined ||
      data.followUpAt !== undefined ||
      data.notes !== undefined,
    { message: "Provide at least one field to update" },
  );

export async function assertApplicationUserExists(userId: string): Promise<void> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!user) {
    throw new NotFoundError("Authenticated user account was not found");
  }
}

async function resolveResumeVersionForApplication(
  userId: string,
  requestedResumeVersionId?: string | null,
): Promise<{ id: string; resumeId: string } | null> {
  const prisma = getPrisma();

  if (requestedResumeVersionId) {
    const version = await prisma.resumeVersion.findUnique({
      where: { id: requestedResumeVersionId },
      select: { id: true, resumeId: true, userId: true },
    });
    if (!version) {
      throw new NotFoundError("Resume version was not found");
    }
    assertOwnership(version.userId, userId);
    return { id: version.id, resumeId: version.resumeId };
  }

  if (requestedResumeVersionId === null) {
    return null;
  }

  const defaultVersion = await prisma.resumeVersion.findFirst({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    select: { id: true, resumeId: true },
  });

  return defaultVersion ? { id: defaultVersion.id, resumeId: defaultVersion.resumeId } : null;
}

async function listUserResumeOptions(
  userId: string,
): Promise<Array<{ id: string; label: string; isDefault: boolean }>> {
  const prisma = getPrisma();
  return prisma.resumeVersion.findMany({
    where: { userId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    select: { id: true, label: true, isDefault: true },
  });
}

async function resolveMatchScoreMap(
  userId: string,
  rows: Array<{
    id: string;
    jobId: string;
    resumeVersionId: string | null;
    matchScore: number | null;
  }>,
): Promise<Map<string, number>> {
  const scoreMap = new Map<string, number>();
  if (rows.length === 0) return scoreMap;

  const prisma = getPrisma();
  const resumeJobPairs = rows
    .filter((r) => r.resumeVersionId)
    .map((r) => ({ resumeVersionId: r.resumeVersionId as string, jobId: r.jobId }));

  if (resumeJobPairs.length > 0) {
    const cachedMatches = await prisma.resumeJobMatch.findMany({
      where: {
        userId,
        OR: resumeJobPairs,
      },
      select: {
        resumeVersionId: true,
        jobId: true,
        score: true,
      },
    });
    for (const m of cachedMatches) {
      scoreMap.set(`${m.resumeVersionId}:${m.jobId}`, m.score);
    }
  }

  const missingRows = rows.filter((row) => {
    const key = row.resumeVersionId ? `${row.resumeVersionId}:${row.jobId}` : null;
    const hasCached = key ? scoreMap.has(key) : false;
    return !hasCached && (row.matchScore === null || row.matchScore === undefined);
  });

  if (missingRows.length > 0) {
    try {
      const batch = await computeBatchJobMatches({
        sessionUserId: userId,
        jobIds: missingRows.map((r) => r.jobId).slice(0, 50),
      });
      for (const item of batch.matches) {
        scoreMap.set(`default:${item.jobId}`, item.overallScore);
      }
    } catch {
      // Non-fatal: match score badge is optional on tracker cards
    }
  }

  return scoreMap;
}

function getScoreForApplication(
  row: { jobId: string; resumeVersionId: string | null; matchScore: number | null },
  scoreMap: Map<string, number>,
): number | null {
  if (row.resumeVersionId) {
    const exact = scoreMap.get(`${row.resumeVersionId}:${row.jobId}`);
    if (exact !== undefined) return exact;
  }
  const fallback = scoreMap.get(`default:${row.jobId}`);
  if (fallback !== undefined) return fallback;
  return row.matchScore !== null && row.matchScore !== undefined ? row.matchScore : null;
}

/**
 * Create a tracked application for `(userId, jobId)` or return the existing record idempotently.
 * Appends an initial immutable `ApplicationStatusHistory` event inside `prisma.$transaction()`.
 */
export async function createOrGetApplication(
  userId: string,
  input: {
    jobId: string;
    stage?: ApplicationStage;
    resumeVersionId?: string;
    notes?: string;
  },
): Promise<{ application: ApplicationDetailDto; created: boolean }> {
  await assertApplicationUserExists(userId);
  const prisma = getPrisma();

  const job = await prisma.job.findUnique({
    where: { id: input.jobId },
    select: { id: true },
  });
  if (!job) {
    throw new NotFoundError(`Job '${input.jobId}' was not found`);
  }

  const existing = await prisma.application.findUnique({
    where: {
      userId_jobId: {
        userId,
        jobId: input.jobId,
      },
    },
    include: APPLICATION_INCLUDE,
  });

  const resumes = await listUserResumeOptions(userId);

  if (existing) {
    const scoreMap = await resolveMatchScoreMap(userId, [existing]);
    return {
      application: mapApplicationToDetailDto(
        existing,
        resumes,
        getScoreForApplication(existing, scoreMap),
      ),
      created: false,
    };
  }

  const resolvedResume = await resolveResumeVersionForApplication(
    userId,
    input.resumeVersionId,
  );
  const initialStage: ApplicationStage = input.stage ?? "SAVED";
  const initialDbStatus = stageToDbStatus(initialStage);
  const now = new Date();

  let initialMatchScore: number | null = null;
  if (resolvedResume) {
    const cached = await prisma.resumeJobMatch.findUnique({
      where: {
        resumeVersionId_jobId: {
          resumeVersionId: resolvedResume.id,
          jobId: input.jobId,
        },
      },
      select: { score: true },
    });
    if (cached) {
      initialMatchScore = cached.score;
    } else {
      try {
        const batch = await computeBatchJobMatches({
          sessionUserId: userId,
          jobIds: [input.jobId],
          resumeVersionId: resolvedResume.id,
        });
        initialMatchScore = batch.matches[0]?.overallScore ?? null;
      } catch {
        initialMatchScore = null;
      }
    }
  }

  const createdRow = await prisma.$transaction(async (tx) => {
    const created = await tx.application.create({
      data: {
        userId,
        jobId: input.jobId,
        resumeId: resolvedResume?.resumeId ?? null,
        resumeVersionId: resolvedResume?.id ?? null,
        status: initialDbStatus,
        matchScore: initialMatchScore,
        appliedAt: initialStage === "APPLIED" ? now : null,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        statusHistory: {
          create: {
            userId,
            fromStatus: null,
            toStatus: initialDbStatus,
            note: "Added to tracker",
          },
        },
      },
      include: APPLICATION_INCLUDE,
    });
    return created;
  });

  return {
    application: mapApplicationToDetailDto(createdRow, resumes, initialMatchScore),
    created: true,
  };
}

/**
 * List the authenticated user's applications (ordered by `updatedAt DESC`) with optional
 * stage/search filtering and full pipeline summary stats computed across all tracked jobs.
 */
export async function listUserApplications(
  userId: string,
  filters?: {
    stage?: ApplicationStage;
    search?: string;
  },
): Promise<ApplicationsWorkspaceDto> {
  await assertApplicationUserExists(userId);
  const prisma = getPrisma();

  const allRows = await prisma.application.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }],
    include: APPLICATION_INCLUDE,
  });

  const stats = computeApplicationStats(allRows);

  const searchTerm = filters?.search?.trim().toLowerCase() ?? "";
  const filteredRows = allRows.filter((row) => {
    if (filters?.stage && dbStatusToStage(row.status) !== filters.stage) {
      return false;
    }
    if (searchTerm) {
      const titleMatch = row.job.title.toLowerCase().includes(searchTerm);
      const companyMatch = row.job.company.name.toLowerCase().includes(searchTerm);
      const locationMatch = row.job.locationRaw.toLowerCase().includes(searchTerm);
      if (!titleMatch && !companyMatch && !locationMatch) {
        return false;
      }
    }
    return true;
  });

  const scoreMap = await resolveMatchScoreMap(userId, filteredRows);
  const applications = filteredRows.map((row) =>
    mapApplicationToSummaryDto(row, getScoreForApplication(row, scoreMap)),
  );

  return {
    applications,
    stats,
  };
}

/**
 * Return full detail and chronological immutable audit events for a single application.
 */
export async function getApplicationById(
  userId: string,
  applicationId: string,
): Promise<ApplicationDetailDto> {
  const prisma = getPrisma();
  const row = await prisma.application.findUnique({
    where: { id: applicationId },
    include: APPLICATION_INCLUDE,
  });

  if (!row) {
    throw new NotFoundError("Application was not found");
  }
  assertOwnership(row.userId, userId);

  const [resumes, scoreMap] = await Promise.all([
    listUserResumeOptions(userId),
    resolveMatchScoreMap(userId, [row]),
  ]);

  return mapApplicationToDetailDto(
    row,
    resumes,
    getScoreForApplication(row, scoreMap),
  );
}

/**
 * Update an application's stage, linked resume, dates, or notes.
 * Whenever `stage` changes, atomically updates `Application` (setting `appliedAt` on first move
 * to `APPLIED`) and appends an immutable `ApplicationStatusHistory` event inside `$transaction()`.
 */
export async function updateApplication(
  userId: string,
  applicationId: string,
  patch: {
    stage?: ApplicationStage;
    resumeVersionId?: string | null;
    interviewAt?: string | null;
    followUpAt?: string | null;
    notes?: string | null;
    eventNote?: string;
  },
): Promise<ApplicationDetailDto> {
  const prisma = getPrisma();

  const existing = await prisma.application.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      userId: true,
      jobId: true,
      status: true,
      appliedAt: true,
      resumeVersionId: true,
    },
  });

  if (!existing) {
    throw new NotFoundError("Application was not found");
  }
  assertOwnership(existing.userId, userId);

  let nextResumeUpdate:
    | { resumeId: string | null; resumeVersionId: string | null }
    | undefined;
  if (patch.resumeVersionId !== undefined) {
    if (patch.resumeVersionId === null) {
      nextResumeUpdate = { resumeId: null, resumeVersionId: null };
    } else {
      const resolved = await resolveResumeVersionForApplication(
        userId,
        patch.resumeVersionId,
      );
      nextResumeUpdate = {
        resumeId: resolved?.resumeId ?? null,
        resumeVersionId: resolved?.id ?? null,
      };
    }
  }

  const parseDateField = (
    raw: string | null | undefined,
    fieldName: string,
  ): Date | null | undefined => {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestError(`Invalid date provided for ${fieldName}`);
    }
    return parsed;
  };

  const nextInterviewAt = parseDateField(patch.interviewAt, "interviewAt");
  const nextFollowUpAt = parseDateField(patch.followUpAt, "followUpAt");

  const currentStage = dbStatusToStage(existing.status);
  const stageChanged = patch.stage !== undefined && patch.stage !== currentStage;
  const nextDbStatus = patch.stage ? stageToDbStatus(patch.stage) : undefined;

  let refreshedMatchScore: number | null | undefined;
  if (nextResumeUpdate?.resumeVersionId) {
    const cached = await prisma.resumeJobMatch.findUnique({
      where: {
        resumeVersionId_jobId: {
          resumeVersionId: nextResumeUpdate.resumeVersionId,
          jobId: existing.jobId,
        },
      },
      select: { score: true },
    });
    if (cached) {
      refreshedMatchScore = cached.score;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const data: Prisma.ApplicationUncheckedUpdateInput = {
      ...(nextDbStatus !== undefined ? { status: nextDbStatus } : {}),
      ...(patch.stage === "APPLIED" && !existing.appliedAt
        ? { appliedAt: new Date() }
        : {}),
      ...(nextResumeUpdate ?? {}),
      ...(refreshedMatchScore !== undefined ? { matchScore: refreshedMatchScore } : {}),
      ...(nextInterviewAt !== undefined ? { interviewAt: nextInterviewAt } : {}),
      ...(nextFollowUpAt !== undefined ? { nextFollowUpAt: nextFollowUpAt } : {}),
      ...(patch.notes !== undefined
        ? { notes: patch.notes && patch.notes.trim() ? patch.notes.trim() : null }
        : {}),
    };

    const row = await tx.application.update({
      where: { id: applicationId },
      data,
      include: APPLICATION_INCLUDE,
    });

    if (stageChanged && nextDbStatus !== undefined) {
      await tx.applicationStatusHistory.create({
        data: {
          applicationId,
          userId,
          fromStatus: existing.status,
          toStatus: nextDbStatus,
          note: patch.eventNote?.trim() ? patch.eventNote.trim() : null,
        },
      });

      return tx.application.findUniqueOrThrow({
        where: { id: applicationId },
        include: APPLICATION_INCLUDE,
      });
    }

    return row;
  });

  const [resumes, scoreMap] = await Promise.all([
    listUserResumeOptions(userId),
    resolveMatchScoreMap(userId, [updated]),
  ]);

  return mapApplicationToDetailDto(
    updated,
    resumes,
    getScoreForApplication(updated, scoreMap),
  );
}

/**
 * Delete a tracked application (cascading its audit history events).
 */
export async function deleteApplication(
  userId: string,
  applicationId: string,
): Promise<{ deleted: true }> {
  const prisma = getPrisma();
  const existing = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { id: true, userId: true },
  });

  if (!existing) {
    throw new NotFoundError("Application was not found");
  }
  assertOwnership(existing.userId, userId);

  await prisma.application.delete({
    where: { id: applicationId },
  });

  return { deleted: true };
}

/**
 * Lightweight SSR helper for `/jobs/[id]` returning whether the job is tracked
 * and its current stage.
 */
export async function getApplicationStatusForJob(
  userId: string,
  jobId: string,
): Promise<JobApplicationStatusDto> {
  const prisma = getPrisma();
  const row = await prisma.application.findUnique({
    where: {
      userId_jobId: {
        userId,
        jobId,
      },
    },
    select: {
      id: true,
      status: true,
    },
  });

  if (!row) {
    return {
      tracked: false,
      applicationId: null,
      stage: null,
    };
  }

  return {
    tracked: true,
    applicationId: row.id,
    stage: dbStatusToStage(row.status),
  };
}

/**
 * Batched SSR helper for job listing grids (`/jobs`, `/companies/[slug]`):
 * fetches tracked application statuses for all visible job cards in one query.
 */
export async function getApplicationStatusMapForJobs(
  userId: string | undefined | null,
  jobIds: string[],
): Promise<Record<string, JobApplicationStatusDto>> {
  if (!userId || jobIds.length === 0) {
    return {};
  }

  const uniqueIds = Array.from(new Set(jobIds));
  const prisma = getPrisma();
  const rows = await prisma.application.findMany({
    where: {
      userId,
      jobId: { in: uniqueIds },
    },
    select: {
      id: true,
      jobId: true,
      status: true,
    },
  });

  const map: Record<string, JobApplicationStatusDto> = {};
  for (const row of rows) {
    map[row.jobId] = {
      tracked: true,
      applicationId: row.id,
      stage: dbStatusToStage(row.status),
    };
  }
  return map;
}
