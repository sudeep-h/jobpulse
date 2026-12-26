import type { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";

const CLOSED_DESCRIPTION_RETENTION_DAYS = 45;
const INGESTION_LOG_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

export interface StorageMaintenanceSummary {
  prunedJobDescriptions: number;
  deletedLogs: number;
  deletedRuns: number;
}

/**
 * Stateless storage hygiene job for Neon PostgreSQL free-tier longevity:
 * 1. Clears `descriptionText` on CLOSED jobs older than 45 days while strictly
 *    preserving `contentHash`, `firstSeenAt`, `closedAt`, `repostCount`, and
 *    `JobLifecycleEvent` rows for Ghost-Job Radar & 90-day repost tracking.
 * 2. Deletes `IngestionRun` records older than 30 days (safe: `JobSnapshot.ingestionRunId`
 *    uses `onDelete: SetNull`). This schema has no separate `IngestionLog` table,
 *    so `deletedLogs` is always 0.
 */
export async function runStorageMaintenance(
  prismaClient?: PrismaClient,
  now: Date = new Date(),
): Promise<StorageMaintenanceSummary> {
  const prisma = prismaClient ?? getPrisma();
  const descriptionCutoff = new Date(now.getTime() - CLOSED_DESCRIPTION_RETENTION_DAYS * DAY_MS);
  const runCutoff = new Date(now.getTime() - INGESTION_LOG_RETENTION_DAYS * DAY_MS);

  const pruned = await prisma.job.updateMany({
    where: {
      status: "CLOSED",
      descriptionText: { not: "" },
      OR: [
        { closedAt: { lt: descriptionCutoff } },
        { closedAt: null, updatedAt: { lt: descriptionCutoff } },
      ],
    },
    data: {
      descriptionText: "",
    },
  });

  const deletedRunsResult = await prisma.ingestionRun.deleteMany({
    where: {
      startedAt: { lt: runCutoff },
    },
  });

  const summary: StorageMaintenanceSummary = {
    prunedJobDescriptions: pruned.count,
    deletedLogs: 0,
    deletedRuns: deletedRunsResult.count,
  };

  logger.info("Storage maintenance completed", {
    prunedJobDescriptions: summary.prunedJobDescriptions,
    deletedLogs: summary.deletedLogs,
    deletedRuns: summary.deletedRuns,
  });

  return summary;
}
