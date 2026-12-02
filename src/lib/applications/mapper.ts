import type { ApplicationStatus, Prisma } from "@prisma/client";
import { scoreToTier } from "@/lib/matching/deterministic-matcher";
import {
  APPLICATION_STAGES,
  type ApplicationDetailDto,
  type ApplicationEventDto,
  type ApplicationStage,
  type ApplicationStatsDto,
  type ApplicationSummaryDto,
} from "@/lib/applications/types";

export const APPLICATION_INCLUDE = {
  job: {
    select: {
      id: true,
      title: true,
      locationRaw: true,
      workMode: true,
      applyUrl: true,
      jobUrl: true,
      company: {
        select: {
          name: true,
          slug: true,
          careersUrl: true,
        },
      },
    },
  },
  resumeVersion: {
    select: {
      id: true,
      label: true,
    },
  },
  statusHistory: {
    orderBy: [{ changedAt: "desc" as const }],
  },
} satisfies Prisma.ApplicationInclude;

export type ApplicationWithRelations = Prisma.ApplicationGetPayload<{
  include: typeof APPLICATION_INCLUDE;
}>;

export type ApplicationHistoryRow = ApplicationWithRelations["statusHistory"][number];

/** Map Prisma `ApplicationStatus` (`INTERVIEWING`) to DTO `ApplicationStage` (`INTERVIEW`). */
export function dbStatusToStage(status: ApplicationStatus | string): ApplicationStage {
  if (status === "INTERVIEWING" || status === "INTERVIEW") return "INTERVIEW";
  if (status === "APPLIED") return "APPLIED";
  if (status === "SCREENING") return "SCREENING";
  if (status === "OFFER") return "OFFER";
  if (status === "REJECTED") return "REJECTED";
  if (status === "WITHDRAWN") return "WITHDRAWN";
  return "SAVED";
}

/** Map DTO `ApplicationStage` (`INTERVIEW`) to Prisma `ApplicationStatus` (`INTERVIEWING`). */
export function stageToDbStatus(stage: ApplicationStage | string): ApplicationStatus {
  const upper = stage.trim().toUpperCase();
  if (upper === "INTERVIEW" || upper === "INTERVIEWING") return "INTERVIEWING";
  if (upper === "APPLIED") return "APPLIED";
  if (upper === "SCREENING") return "SCREENING";
  if (upper === "OFFER") return "OFFER";
  if (upper === "REJECTED") return "REJECTED";
  if (upper === "WITHDRAWN") return "WITHDRAWN";
  return "SAVED";
}

export function mapApplicationEventToDto(row: ApplicationHistoryRow): ApplicationEventDto {
  return {
    id: row.id,
    applicationId: row.applicationId,
    fromStage: row.fromStatus ? dbStatusToStage(row.fromStatus) : null,
    toStage: dbStatusToStage(row.toStatus),
    note: row.note ?? null,
    createdAt: row.changedAt.toISOString(),
  };
}

export function mapApplicationToSummaryDto(
  row: ApplicationWithRelations,
  matchScoreOverride?: number | null,
): ApplicationSummaryDto {
  const effectiveScore =
    matchScoreOverride !== undefined && matchScoreOverride !== null
      ? Math.round(matchScoreOverride)
      : row.matchScore !== null && row.matchScore !== undefined
        ? Math.round(row.matchScore)
        : null;

  const latestEvent = row.statusHistory[0]?.changedAt ?? row.updatedAt;

  return {
    id: row.id,
    jobId: row.jobId,
    resumeVersionId: row.resumeVersionId ?? null,
    resumeLabel: row.resumeVersion?.label ?? null,
    stage: dbStatusToStage(row.status),
    matchScore: effectiveScore,
    matchTier: effectiveScore !== null ? scoreToTier(effectiveScore) : null,
    appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
    interviewAt: row.interviewAt ? row.interviewAt.toISOString() : null,
    followUpAt: row.nextFollowUpAt ? row.nextFollowUpAt.toISOString() : null,
    notes: row.notes ?? null,
    latestEventAt: latestEvent.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    job: {
      id: row.job.id,
      title: row.job.title,
      companyName: row.job.company.name,
      companySlug: row.job.company.slug,
      locationRaw: row.job.locationRaw,
      workMode: String(row.job.workMode),
      applyUrl: row.job.applyUrl ?? null,
      jobUrl: row.job.jobUrl ?? null,
      companyCareersUrl: row.job.company.careersUrl ?? null,
    },
  };
}

export function mapApplicationToDetailDto(
  row: ApplicationWithRelations,
  resumes: Array<{ id: string; label: string; isDefault: boolean }>,
  matchScoreOverride?: number | null,
): ApplicationDetailDto {
  return {
    ...mapApplicationToSummaryDto(row, matchScoreOverride),
    events: row.statusHistory.map(mapApplicationEventToDto),
    resumes,
  };
}

const SCREENING_PLUS_STAGES = new Set<ApplicationStage>([
  "SCREENING",
  "INTERVIEW",
  "OFFER",
]);

/** Compute pipeline summary statistics over all of a user's tracked applications. */
export function computeApplicationStats(
  rows: ApplicationWithRelations[],
  now: Date = new Date(),
): ApplicationStatsDto {
  const byStage = Object.fromEntries(
    APPLICATION_STAGES.map((stage) => [stage, 0]),
  ) as Record<ApplicationStage, number>;

  let activeCount = 0;
  let upcomingInterviewsCount = 0;
  let overdueFollowUpsCount = 0;
  let submittedCount = 0;
  let screeningPlusCount = 0;

  for (const row of rows) {
    const stage = dbStatusToStage(row.status);
    byStage[stage] += 1;

    if (stage !== "REJECTED" && stage !== "WITHDRAWN") {
      activeCount += 1;
    }

    if (
      row.interviewAt &&
      row.interviewAt.getTime() >= now.getTime() &&
      stage !== "REJECTED" &&
      stage !== "WITHDRAWN"
    ) {
      upcomingInterviewsCount += 1;
    }

    if (
      row.nextFollowUpAt &&
      row.nextFollowUpAt.getTime() <= now.getTime() &&
      stage !== "REJECTED" &&
      stage !== "WITHDRAWN" &&
      stage !== "OFFER"
    ) {
      overdueFollowUpsCount += 1;
    }

    const wasSubmitted =
      row.appliedAt !== null || stage !== "SAVED";
    if (wasSubmitted) {
      submittedCount += 1;
      const reachedScreeningPlus =
        SCREENING_PLUS_STAGES.has(stage) ||
        row.statusHistory.some((ev) =>
          SCREENING_PLUS_STAGES.has(dbStatusToStage(ev.toStatus)),
        );
      if (reachedScreeningPlus) {
        screeningPlusCount += 1;
      }
    }
  }

  const responseRatePercent =
    submittedCount > 0 ? Math.round((screeningPlusCount / submittedCount) * 100) : 0;

  return {
    total: rows.length,
    byStage,
    activeCount,
    upcomingInterviewsCount,
    overdueFollowUpsCount,
    responseRatePercent,
  };
}
