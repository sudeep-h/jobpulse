import { Prisma, type PrismaClient } from "@prisma/client";
import { ashbyAdapter } from "@/ingestion/adapters/ashby";
import { breezyAdapter } from "@/ingestion/adapters/breezy";
import { greenhouseAdapter } from "@/ingestion/adapters/greenhouse";
import { leverAdapter } from "@/ingestion/adapters/lever";
import { pinpointAdapter } from "@/ingestion/adapters/pinpoint";
import { recruiteeAdapter } from "@/ingestion/adapters/recruitee";
import { ripplingAdapter } from "@/ingestion/adapters/rippling";
import { smartRecruitersAdapter } from "@/ingestion/adapters/smartrecruiters";
import { workableAdapter } from "@/ingestion/adapters/workable";
import {
  defaultSleep,
  HttpRequestError,
  isRateLimitError,
  mapWithConcurrency,
} from "@/ingestion/http";
import { isIndiaOnlyEnabled, isIndiaRelevantJob } from "@/ingestion/india-filter";
import { normalizeRawJob, normalizeTitleText } from "@/ingestion/normalizer";
import {
  ATS_PROVIDERS,
  type ATSAdapter,
  type ExistingActiveJobSnapshot,
  type FetchJobsResult,
  type JobSourceConfig,
  type NormalizedJobInput,
  type RawATSJob,
  type SupportedAtsProvider,
} from "@/ingestion/types";
import { buildAndPersistMarketSnapshot } from "@/lib/intelligence/snapshot-builder";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";

const REPOST_LOOKBACK_MS = 90 * 86_400_000;

function buildRoleLocationKey(title: string, locationRaw: string): string {
  const normTitle = normalizeTitleText(title);
  const normLoc = locationRaw.trim().toLowerCase().replace(/\s+/g, " ");
  return `${normTitle}::${normLoc}`;
}

const ADAPTERS: Record<SupportedAtsProvider, ATSAdapter> = {
  GREENHOUSE: greenhouseAdapter,
  LEVER: leverAdapter,
  ASHBY: ashbyAdapter,
  SMARTRECRUITERS: smartRecruitersAdapter,
  WORKABLE: workableAdapter,
  RECRUITEE: recruiteeAdapter,
  RIPPLING: ripplingAdapter,
  BREEZY: breezyAdapter,
  PINPOINT: pinpointAdapter,
};

const SUPPORTED_PROVIDER_SET = new Set<string>(ATS_PROVIDERS);
const RUNNER_CONCURRENCY = 3;
export const WORKABLE_BOARD_DELAY_MS = 1_500;
export const UPDATE_MANY_CHUNK_SIZE = 500;
export const AUTO_QUARANTINE_THRESHOLD = 5;
export const AUTO_QUARANTINE_REASON =
  "Auto-quarantined after 5 consecutive 404/410 responses";

function isPermanentNotFoundError(error: unknown, errorMessage: string): boolean {
  if (error instanceof HttpRequestError) {
    return error.statusCode === 404 || error.statusCode === 410;
  }
  return /\bHTTP (404|410)\b/.test(errorMessage);
}

function chunkIds<T>(items: readonly T[], chunkSize: number): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export interface ExistingJobRecord {
  id: string;
  jobSourceId: string;
  externalId: string;
  fingerprint: string;
  contentHash: string;
  status: "ACTIVE" | "EXPIRED" | "CLOSED";
  missingRunCount: number;
  normalizedTitle?: string;
  locationRaw?: string;
  repostCount?: number;
  updatedAt?: Date;
  publishedAt?: Date | null;
  descriptionText?: string;
}

export interface ConservativeClosurePlan {
  incrementOnlyIds: string[];
  closeIds: string[];
}

/**
 * Conservative stale-job closure transition:
 * - Never run this when the ATS API fetch failed.
 * - Only mark an active job CLOSED when absent across 2 consecutive successful runs.
 */
export function computeConservativeClosureUpdates(
  activeSourceJobs: Array<Pick<ExistingJobRecord, "id" | "status" | "missingRunCount">>,
  seenJobIds: Set<string>,
  consecutiveMissingThreshold = 2,
): ConservativeClosurePlan {
  const incrementOnlyIds: string[] = [];
  const closeIds: string[] = [];

  for (const job of activeSourceJobs) {
    if (job.status !== "ACTIVE" || seenJobIds.has(job.id)) {
      continue;
    }

    const nextMissingCount = job.missingRunCount + 1;
    if (nextMissingCount >= consecutiveMissingThreshold) {
      closeIds.push(job.id);
    } else {
      incrementOnlyIds.push(job.id);
    }
  }

  return { incrementOnlyIds, closeIds };
}

export interface SourceIngestionResult {
  runId?: string;
  sourceId: string;
  companyName: string;
  provider: SupportedAtsProvider;
  boardIdentifier: string;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  jobsFetched: number;
  jobsInserted: number;
  jobsUpdated: number;
  jobsClosed: number;
  jobsFailed: number;
  durationMs: number;
  errorMessage: string | null;
  errorStatusCode?: number | null;
  skipped?: boolean;
}

export interface FullIngestionSummary {
  triggerSource: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  sourcesProcessed: number;
  sourcesSucceeded: number;
  sourcesFailed: number;
  totalFetched: number;
  totalInserted: number;
  totalUpdated: number;
  totalClosed: number;
  totalFailed: number;
  results: SourceIngestionResult[];
}

export interface IngestionRunnerOptions {
  prisma?: PrismaClient;
  adapters?: Partial<Record<SupportedAtsProvider, ATSAdapter>>;
  triggerSource?: string;
  sourceFilter?: {
    provider?: SupportedAtsProvider;
    boardIdentifier?: string;
    companySlug?: string;
  };
  shard?: { index: number; total: number };
  skipSnapshot?: boolean;
  indiaOnly?: boolean;
  concurrency?: number;
  sleepImpl?: (ms: number) => Promise<void>;
}

/** Deterministic modulo sharding for parallel GitHub Actions ingestion jobs. */
export function selectShard<T>(items: readonly T[], shardIndex: number, totalShards: number): T[] {
  if (totalShards <= 1) return [...items];
  return items.filter((_, idx) => idx % totalShards === shardIndex);
}

function toSupportedProvider(provider: string): SupportedAtsProvider | null {
  return SUPPORTED_PROVIDER_SET.has(provider) ? (provider as SupportedAtsProvider) : null;
}

function unwrapFetchResult(result: RawATSJob[] | FetchJobsResult): {
  jobs: RawATSJob[];
  unchangedExternalIds: string[];
} {
  if (Array.isArray(result)) {
    return { jobs: result, unchangedExternalIds: [] };
  }
  return {
    jobs: result.jobs,
    unchangedExternalIds: result.unchangedExternalIds ?? [],
  };
}

/**
 * Interleave sources across providers (round-robin) so concurrent workers
 * spread traffic across different ATS hosts instead of bursting one provider.
 */
export function interleaveSourcesByProvider<T extends { provider: string }>(sources: T[]): T[] {
  const buckets = new Map<string, T[]>();
  for (const source of sources) {
    const list = buckets.get(source.provider) ?? [];
    list.push(source);
    buckets.set(source.provider, list);
  }

  const queues = Array.from(buckets.values());
  const interleaved: T[] = [];
  let round = 0;

  while (true) {
    let added = false;
    for (const queue of queues) {
      if (round < queue.length) {
        interleaved.push(queue[round]);
        added = true;
      }
    }
    if (!added) break;
    round += 1;
  }

  return interleaved;
}

/**
 * Deduplicate normalized jobs within a single board response by both
 * externalId and normalized fingerprint so bulk inserts never collide.
 */
export function deduplicateNormalizedBatch(jobs: NormalizedJobInput[]): NormalizedJobInput[] {
  const seenExternal = new Set<string>();
  const seenFingerprint = new Set<string>();
  const unique: NormalizedJobInput[] = [];

  for (const job of jobs) {
    if (seenExternal.has(job.externalId) || seenFingerprint.has(job.fingerprint)) {
      continue;
    }
    seenExternal.add(job.externalId);
    seenFingerprint.add(job.fingerprint);
    unique.push(job);
  }

  return unique;
}

/** Ingest and reconcile all jobs for a single verified JobSource. */
export async function ingestSingleSource(
  prisma: PrismaClient,
  source: JobSourceConfig,
  adapter: ATSAdapter,
  triggerSource: string,
  options: { indiaOnly?: boolean } = {},
): Promise<SourceIngestionResult> {
  const startedAt = new Date();
  const startedPerf = performance.now();

  const runRecord = await prisma.ingestionRun.create({
    data: {
      jobSourceId: source.id,
      provider: source.provider,
      triggerSource,
      status: "RUNNING",
      startedAt,
    },
  });

  let jobsFetched = 0;
  let jobsInserted = 0;
  let jobsUpdated = 0;
  let jobsClosed = 0;
  let jobsFailed = 0;

  try {
    // Load existing company jobs once for diff-first context, dedup, and repost detection
    const existingCompanyJobs = (await prisma.job.findMany({
      where: { companyId: source.companyId },
      select: {
        id: true,
        jobSourceId: true,
        externalId: true,
        fingerprint: true,
        contentHash: true,
        status: true,
        missingRunCount: true,
        normalizedTitle: true,
        locationRaw: true,
        repostCount: true,
        updatedAt: true,
        publishedAt: true,
        ...(adapter.supportsDiffFetch ? { descriptionText: true } : {}),
      },
    })) as ExistingJobRecord[];

    const existingActiveJobs = new Map<string, ExistingActiveJobSnapshot>();
    for (const row of existingCompanyJobs) {
      if (row.jobSourceId === source.id && row.status === "ACTIVE") {
        existingActiveJobs.set(row.externalId, {
          externalId: row.externalId,
          updatedAt: row.updatedAt ?? null,
          publishedAt: row.publishedAt ?? null,
          contentHash: row.contentHash,
          hasDescription:
            typeof row.descriptionText === "string"
              ? row.descriptionText.trim().length > 0
              : true,
        });
      }
    }

    const indiaOnly = options.indiaOnly ?? isIndiaOnlyEnabled();
    const fetchOutput = unwrapFetchResult(
      await adapter.fetchJobs(source, { existingActiveJobs, indiaOnly }),
    );
    const rawJobs = indiaOnly
      ? fetchOutput.jobs.filter((raw) =>
          isIndiaRelevantJob({
            title: raw.title,
            location: raw.location,
            secondaryLocations: raw.secondaryLocations,
            isRemote: raw.isRemoteHint,
            workMode: raw.workplaceTypeRaw,
          }),
        )
      : fetchOutput.jobs;
    const unchangedExternalIds = fetchOutput.unchangedExternalIds;
    jobsFetched = rawJobs.length + unchangedExternalIds.length;

    const normalizedJobs: NormalizedJobInput[] = [];
    for (const raw of rawJobs) {
      try {
        normalizedJobs.push(normalizeRawJob(raw, source.companyId));
      } catch (err) {
        jobsFailed += 1;
        logger.warn("Failed to normalize raw ATS job", {
          sourceId: source.id,
          provider: source.provider,
          boardIdentifier: source.boardIdentifier,
          externalJobId: raw.externalJobId,
          err,
        });
      }
    }

    const dedupedBatch = deduplicateNormalizedBatch(normalizedJobs);

    const bySourceExternal = new Map<string, ExistingJobRecord>();
    const byFingerprint = new Map<string, ExistingJobRecord>();
    const recentlyClosedByKey = new Map<string, ExistingJobRecord>();
    const ninetyDaysAgoMs = startedAt.getTime() - REPOST_LOOKBACK_MS;

    for (const row of existingCompanyJobs) {
      if (row.jobSourceId === source.id) {
        bySourceExternal.set(row.externalId, row);
      }
      if (
        row.status === "ACTIVE" &&
        (!byFingerprint.has(row.fingerprint) || row.jobSourceId === source.id)
      ) {
        byFingerprint.set(row.fingerprint, row);
      }
      if (row.status === "CLOSED") {
        const closedWithin90d =
          !row.updatedAt || row.updatedAt.getTime() >= ninetyDaysAgoMs;
        if (closedWithin90d) {
          const roleKey =
            row.normalizedTitle && row.locationRaw
              ? buildRoleLocationKey(row.normalizedTitle, row.locationRaw)
              : row.fingerprint;
          const prev = recentlyClosedByKey.get(roleKey);
          if (!prev || (row.repostCount ?? 0) > (prev.repostCount ?? 0)) {
            recentlyClosedByKey.set(roleKey, row);
          }
          recentlyClosedByKey.set(row.fingerprint, row);
        }
      }
    }

    const toInsert: Array<{
      job: NormalizedJobInput;
      repostCount: number;
      lastReopenedAt: Date | null;
      eventType: "OPENED" | "REPOSTED";
    }> = [];
    const toTouchIds: string[] = [];
    const toUpdate: Array<{
      id: string;
      job: NormalizedJobInput;
      wasClosed: boolean;
      previousRepostCount: number;
    }> = [];
    const seenJobIds = new Set<string>();
    const lifecycleEventsToCreate: Array<{
      jobId: string;
      companyId: string;
      eventType: "OPENED" | "REPOSTED" | "CLOSED";
    }> = [];

    for (const job of dedupedBatch) {
      const existing =
        bySourceExternal.get(job.externalId) ?? byFingerprint.get(job.fingerprint);

      if (!existing) {
        const roleKey = buildRoleLocationKey(job.title, job.locationRaw);
        const priorClosed =
          recentlyClosedByKey.get(roleKey) ?? recentlyClosedByKey.get(job.fingerprint);
        if (priorClosed) {
          toInsert.push({
            job,
            repostCount: (priorClosed.repostCount ?? 0) + 1,
            lastReopenedAt: startedAt,
            eventType: "REPOSTED",
          });
        } else {
          toInsert.push({
            job,
            repostCount: 0,
            lastReopenedAt: null,
            eventType: "OPENED",
          });
        }
        continue;
      }

      seenJobIds.add(existing.id);

      const needsDataUpdate =
        existing.contentHash !== job.contentHash ||
        existing.status !== "ACTIVE" ||
        existing.missingRunCount !== 0 ||
        existing.jobSourceId !== source.id ||
        existing.externalId !== job.externalId;

      if (needsDataUpdate) {
        toUpdate.push({
          id: existing.id,
          job,
          wasClosed: existing.status === "CLOSED",
          previousRepostCount: existing.repostCount ?? 0,
        });
      } else {
        toTouchIds.push(existing.id);
      }
    }

    // Mark unchanged active jobs (detail fetch skipped via diff-first contract)
    // as seen so lastSeenAt/lastVerifiedAt refresh without overwriting content/skills.
    for (const unchangedExternalId of unchangedExternalIds) {
      const existing = bySourceExternal.get(unchangedExternalId);
      if (!existing || seenJobIds.has(existing.id)) {
        continue;
      }
      seenJobIds.add(existing.id);
      toTouchIds.push(existing.id);
    }

    // 1. Bulk insert brand new jobs + skills
    if (toInsert.length > 0) {
      const insertedRows = await prisma.job.createManyAndReturn({
        data: toInsert.map(({ job, repostCount, lastReopenedAt }) => ({
          companyId: source.companyId,
          jobSourceId: source.id,
          externalId: job.externalId,
          fingerprint: job.fingerprint,
          title: job.title,
          normalizedTitle: job.normalizedTitle,
          department: job.department,
          team: job.team,
          office: job.office,
          locationRaw: job.locationRaw,
          city: job.city,
          state: job.state,
          country: job.country,
          workMode: job.workMode,
          employmentType: job.employmentType,
          experienceMinYears: job.experienceMinYears,
          experienceMaxYears: job.experienceMaxYears,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryMinInr: job.salaryMinInr,
          salaryMaxInr: job.salaryMaxInr,
          salaryCurrency: job.salaryCurrency,
          salaryInterval: job.salaryInterval,
          jobUrl: job.jobUrl,
          applyUrl: job.applyUrl,
          descriptionText: job.descriptionText,
          status: "ACTIVE",
          publishedAt: job.publishedAt,
          firstSeenAt: startedAt,
          lastSeenAt: startedAt,
          lastVerifiedAt: startedAt,
          missingRunCount: 0,
          repostCount,
          lastReopenedAt,
          contentHash: job.contentHash,
        })),
        select: { id: true, externalId: true },
        skipDuplicates: true,
      });

      jobsInserted = insertedRows.length;
      const insertedIdByExternal = new Map(insertedRows.map((r) => [r.externalId, r.id]));

      const newSkillRows = toInsert.flatMap(({ job, eventType }) => {
        const jobId = insertedIdByExternal.get(job.externalId);
        if (!jobId) return [];
        seenJobIds.add(jobId);
        lifecycleEventsToCreate.push({
          jobId,
          companyId: source.companyId,
          eventType,
        });
        return job.skills.map((skill) => ({
          jobId,
          skillName: skill.skillName,
          normalizedSkill: skill.normalizedSkill,
          category: skill.category,
          isRequired: skill.isRequired,
          weight: skill.weight,
        }));
      });

      if (newSkillRows.length > 0) {
        await prisma.jobSkill.createMany({
          data: newSkillRows,
          skipDuplicates: true,
        });
      }
    }

    // 2. Batched touch for unchanged active jobs (chunks of 500 — never row-by-row)
    for (const idChunk of chunkIds(toTouchIds, UPDATE_MANY_CHUNK_SIZE)) {
      await prisma.job.updateMany({
        where: { id: { in: idChunk } },
        data: {
          lastSeenAt: startedAt,
          lastVerifiedAt: startedAt,
          missingRunCount: 0,
        },
      });
    }

    // 3. Update changed or reopened jobs (never overwrite firstSeenAt)
    for (const item of toUpdate) {
      await prisma.job.update({
        where: { id: item.id },
        data: {
          jobSourceId: source.id,
          externalId: item.job.externalId,
          fingerprint: item.job.fingerprint,
          title: item.job.title,
          normalizedTitle: item.job.normalizedTitle,
          department: item.job.department,
          team: item.job.team,
          office: item.job.office,
          locationRaw: item.job.locationRaw,
          city: item.job.city,
          state: item.job.state,
          country: item.job.country,
          workMode: item.job.workMode,
          employmentType: item.job.employmentType,
          experienceMinYears: item.job.experienceMinYears,
          experienceMaxYears: item.job.experienceMaxYears,
          salaryMin: item.job.salaryMin,
          salaryMax: item.job.salaryMax,
          salaryMinInr: item.job.salaryMinInr,
          salaryMaxInr: item.job.salaryMaxInr,
          salaryCurrency: item.job.salaryCurrency,
          salaryInterval: item.job.salaryInterval,
          jobUrl: item.job.jobUrl,
          applyUrl: item.job.applyUrl,
          descriptionText: item.job.descriptionText,
          status: "ACTIVE",
          publishedAt: item.job.publishedAt,
          lastSeenAt: startedAt,
          lastVerifiedAt: startedAt,
          missingRunCount: 0,
          contentHash: item.job.contentHash,
          ...(item.wasClosed
            ? {
                repostCount: item.previousRepostCount + 1,
                lastReopenedAt: startedAt,
                closedAt: null,
              }
            : {}),
        },
      });

      if (item.wasClosed) {
        lifecycleEventsToCreate.push({
          jobId: item.id,
          companyId: source.companyId,
          eventType: "REPOSTED",
        });
      }

      await prisma.jobSkill.deleteMany({ where: { jobId: item.id } });
      if (item.job.skills.length > 0) {
        await prisma.jobSkill.createMany({
          data: item.job.skills.map((skill) => ({
            jobId: item.id,
            skillName: skill.skillName,
            normalizedSkill: skill.normalizedSkill,
            category: skill.category,
            isRequired: skill.isRequired,
            weight: skill.weight,
          })),
          skipDuplicates: true,
        });
      }
      jobsUpdated += 1;
    }

    // 4. Conservative stale-job closure (ONLY reached when adapter fetch succeeded)
    const activeJobsForSource = existingCompanyJobs.filter(
      (row) => row.jobSourceId === source.id && row.status === "ACTIVE",
    );
    const closurePlan = computeConservativeClosureUpdates(activeJobsForSource, seenJobIds);

    if (closurePlan.incrementOnlyIds.length > 0) {
      await prisma.job.updateMany({
        where: { id: { in: closurePlan.incrementOnlyIds } },
        data: { missingRunCount: { increment: 1 } },
      });
    }

    if (closurePlan.closeIds.length > 0) {
      for (const closeChunk of chunkIds(closurePlan.closeIds, UPDATE_MANY_CHUNK_SIZE)) {
        await prisma.job.updateMany({
          where: { id: { in: closeChunk } },
          data: {
            status: "CLOSED",
            closedAt: startedAt,
            missingRunCount: { increment: 1 },
          },
        });
      }
      jobsClosed = closurePlan.closeIds.length;
      for (const closedJobId of closurePlan.closeIds) {
        lifecycleEventsToCreate.push({
          jobId: closedJobId,
          companyId: source.companyId,
          eventType: "CLOSED",
        });
      }
    }

    if (
      lifecycleEventsToCreate.length > 0 &&
      typeof prisma.jobLifecycleEvent?.createMany === "function"
    ) {
      await prisma.jobLifecycleEvent.createMany({
        data: lifecycleEventsToCreate,
      });
    }

    const completedAt = new Date();
    const durationMs = Math.round(performance.now() - startedPerf);
    const runStatus = jobsFailed > 0 ? "PARTIAL" : "SUCCEEDED";

    await prisma.ingestionRun.update({
      where: { id: runRecord.id },
      data: {
        status: runStatus,
        jobsFetched,
        jobsInserted,
        jobsUpdated,
        jobsClosed,
        jobsFailed,
        durationMs,
        completedAt,
      },
    });

    await prisma.jobSource.update({
      where: { id: source.id },
      data: {
        lastSyncedAt: completedAt,
        consecutiveFailures: 0,
        lastError: null,
        pausedReason: null,
      },
    });

    return {
      runId: runRecord.id,
      sourceId: source.id,
      companyName: source.companyName,
      provider: source.provider,
      boardIdentifier: source.boardIdentifier,
      status: runStatus,
      jobsFetched,
      jobsInserted,
      jobsUpdated,
      jobsClosed,
      jobsFailed,
      durationMs,
      errorMessage: null,
    };
  } catch (error) {
    // API or transaction error: NEVER close active jobs for this source
    const completedAt = new Date();
    const durationMs = Math.round(performance.now() - startedPerf);
    const errorMessage = error instanceof Error ? error.message : String(error);
    const permanentNotFound = isPermanentNotFoundError(error, errorMessage);
    const errorStatusCode = isRateLimitError(error)
      ? 429
      : /\bHTTP 429\b/.test(errorMessage)
        ? 429
        : error instanceof HttpRequestError
          ? error.statusCode
          : permanentNotFound
            ? /\bHTTP 410\b/.test(errorMessage)
              ? 410
              : 404
            : null;

    await prisma.ingestionRun.update({
      where: { id: runRecord.id },
      data: {
        status: "FAILED",
        jobsFetched,
        jobsInserted,
        jobsUpdated,
        jobsClosed: 0,
        jobsFailed,
        durationMs,
        errorMessage,
        completedAt,
      },
    });

    if (permanentNotFound) {
      // Only 404/410 (deleted board / switched ATS) count toward auto-quarantine
      const updatedSource = (await prisma.jobSource.update({
        where: { id: source.id },
        data: {
          consecutiveFailures: { increment: 1 },
          lastError: errorMessage,
        },
        select: { consecutiveFailures: true },
      })) as { consecutiveFailures?: number } | undefined;

      if (
        typeof updatedSource?.consecutiveFailures === "number" &&
        updatedSource.consecutiveFailures >= AUTO_QUARANTINE_THRESHOLD
      ) {
        await prisma.jobSource.update({
          where: { id: source.id },
          data: {
            isActive: false,
            pausedReason: AUTO_QUARANTINE_REASON,
          },
        });
        logger.warn("Auto-quarantined dead ATS source after consecutive 404/410 errors", {
          sourceId: source.id,
          provider: source.provider,
          boardIdentifier: source.boardIdentifier,
          consecutiveFailures: updatedSource.consecutiveFailures,
          pausedReason: AUTO_QUARANTINE_REASON,
        });
      }
    } else {
      // Transient 429/5xx/network errors never increment quarantine counter
      await prisma.jobSource.update({
        where: { id: source.id },
        data: {
          lastError: errorMessage,
        },
      });
    }

    logger.error("ATS source ingestion failed; active jobs preserved", {
      sourceId: source.id,
      provider: source.provider,
      boardIdentifier: source.boardIdentifier,
      err: error,
    });

    return {
      sourceId: source.id,
      companyName: source.companyName,
      provider: source.provider,
      boardIdentifier: source.boardIdentifier,
      status: "FAILED",
      jobsFetched,
      jobsInserted,
      jobsUpdated,
      jobsClosed: 0,
      jobsFailed,
      durationMs,
      errorMessage,
      errorStatusCode,
    };
  }
}

/** Record an aggregate job snapshot in `job_snapshots` for historical trend analytics. */
export async function recordAggregateSnapshot(
  prisma: PrismaClient,
  jobsClosedInRun: number,
): Promise<void> {
  const now = new Date();
  const snapshotDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const [
    totalActiveJobs,
    indiaJobs,
    workModeGroups,
    jobsWithSalary,
    topSkillGroups,
    cityGroups,
  ] = await Promise.all([
    prisma.job.count({ where: { status: "ACTIVE" } }),
    prisma.job.count({ where: { status: "ACTIVE", country: "India" } }),
    prisma.job.groupBy({
      by: ["workMode"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    }),
    prisma.job.count({
      where: {
        status: "ACTIVE",
        OR: [{ salaryMin: { not: null } }, { salaryMax: { not: null } }],
      },
    }),
    prisma.jobSkill.groupBy({
      by: ["skillName"],
      where: { job: { status: "ACTIVE" } },
      _count: { _all: true },
      orderBy: { _count: { skillName: "desc" } },
      take: 15,
    }),
    prisma.job.groupBy({
      by: ["city"],
      where: { status: "ACTIVE", country: "India", city: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { city: "desc" } },
      take: 12,
    }),
  ]);

  const modeCounts = new Map(workModeGroups.map((g) => [g.workMode, g._count._all]));
  const cityBreakdown: Record<string, number> = {};
  for (const row of cityGroups) {
    if (row.city) {
      cityBreakdown[row.city] = row._count._all;
    }
  }

  const topSkills: Prisma.InputJsonValue = topSkillGroups.map((row) => ({
    skill: row.skillName,
    count: row._count._all,
  }));

  await prisma.jobSnapshot.create({
    data: {
      snapshotDate,
      totalActiveJobs,
      indiaJobs,
      remoteJobs: modeCounts.get("REMOTE") ?? 0,
      hybridJobs: modeCounts.get("HYBRID") ?? 0,
      onsiteJobs: modeCounts.get("ONSITE") ?? 0,
      unknownModeJobs:
        (modeCounts.get("UNKNOWN") ?? 0) + (modeCounts.get("UNSPECIFIED") ?? 0),
      jobsWithSalary,
      jobsClosed: jobsClosedInRun,
      topSkills,
      cityBreakdown,
      capturedAt: now,
    },
  });
}

/** Execute ATS ingestion across all active verified job sources. */
export async function runAllIngestion(
  options: IngestionRunnerOptions = {},
): Promise<FullIngestionSummary> {
  const prisma = options.prisma ?? getPrisma();
  const adapters = { ...ADAPTERS, ...options.adapters };
  const triggerSource = options.triggerSource ?? "cli";
  const startedAt = new Date();
  const startedPerf = performance.now();

  const sources = await prisma.jobSource.findMany({
    where: {
      isActive: true,
      verificationStatus: "VERIFIED",
      ...(options.sourceFilter?.provider ? { provider: options.sourceFilter.provider } : {}),
      ...(options.sourceFilter?.boardIdentifier
        ? { boardIdentifier: options.sourceFilter.boardIdentifier }
        : {}),
      ...(options.sourceFilter?.companySlug
        ? { company: { slug: options.sourceFilter.companySlug } }
        : {}),
    },
    include: {
      company: {
        select: { id: true, name: true, careersUrl: true },
      },
    },
    orderBy: [{ provider: "asc" }, { boardIdentifier: "asc" }],
  });

  const allRunnableRaw = sources
    .map((source) => {
      const provider = toSupportedProvider(source.provider);
      if (!provider) return null;
      const adapter = adapters[provider];
      if (!adapter) return null;
      return { source, provider, adapter };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const allRunnable = options.shard
    ? selectShard(allRunnableRaw, options.shard.index, options.shard.total)
    : allRunnableRaw;

  const indiaOnly = options.indiaOnly ?? isIndiaOnlyEnabled();

  // Partition WORKABLE sources so they ALWAYS execute strictly sequentially
  // (concurrency = 1, >= 1500ms spacing) with a per-run 429 circuit breaker.
  const workableSources = allRunnable.filter((entry) => entry.provider === "WORKABLE");
  const otherSources = interleaveSourcesByProvider(
    allRunnable.filter((entry) => entry.provider !== "WORKABLE"),
  );

  const concurrency = Math.max(1, Math.min(options.concurrency ?? RUNNER_CONCURRENCY, 3));
  const sleepFn = options.sleepImpl ?? defaultSleep;

  const runWorkableQueue = async (): Promise<SourceIngestionResult[]> => {
    const queueResults: SourceIngestionResult[] = [];
    let circuitOpen = false;

    for (let i = 0; i < workableSources.length; i += 1) {
      const { source, provider, adapter } = workableSources[i];
      if (circuitOpen) {
        logger.warn("Skipping Workable source due to active 429 circuit breaker", {
          sourceId: source.id,
          boardIdentifier: source.boardIdentifier,
          companyName: source.company.name,
        });
        queueResults.push({
          sourceId: source.id,
          companyName: source.company.name,
          provider,
          boardIdentifier: source.boardIdentifier,
          status: "FAILED",
          jobsFetched: 0,
          jobsInserted: 0,
          jobsUpdated: 0,
          jobsClosed: 0,
          jobsFailed: 0,
          durationMs: 0,
          errorMessage: "Skipped by Workable 429 circuit breaker; active jobs preserved",
          errorStatusCode: 429,
          skipped: true,
        });
        continue;
      }

      if (i > 0) {
        await sleepFn(WORKABLE_BOARD_DELAY_MS);
      }

      const result = await ingestSingleSource(
        prisma,
        {
          id: source.id,
          companyId: source.companyId,
          companyName: source.company.name,
          provider,
          boardIdentifier: source.boardIdentifier,
          feedUrl: source.feedUrl,
          careersUrl: source.company.careersUrl,
        },
        adapter,
        triggerSource,
        { indiaOnly },
      );
      queueResults.push(result);

      if (
        result.status === "FAILED" &&
        (result.errorStatusCode === 429 || /\bHTTP 429\b/.test(result.errorMessage ?? ""))
      ) {
        circuitOpen = true;
        logger.warn("Workable 429 circuit breaker tripped; skipping remaining Workable boards", {
          sourceId: source.id,
          boardIdentifier: source.boardIdentifier,
          remainingSkipped: workableSources.length - i - 1,
        });
      }
    }

    return queueResults;
  };

  const [otherResults, workableResults] = await Promise.all([
    mapWithConcurrency(otherSources, concurrency, async ({ source, provider, adapter }) =>
      ingestSingleSource(
        prisma,
        {
          id: source.id,
          companyId: source.companyId,
          companyName: source.company.name,
          provider,
          boardIdentifier: source.boardIdentifier,
          feedUrl: source.feedUrl,
          careersUrl: source.company.careersUrl,
        },
        adapter,
        triggerSource,
        { indiaOnly },
      ),
    ),
    runWorkableQueue(),
  ]);

  const results = [...otherResults, ...workableResults];

  const totalClosed = results.reduce((sum, r) => sum + r.jobsClosed, 0);
  if (!options.skipSnapshot) {
    await recordAggregateSnapshot(prisma, totalClosed);
    const lastRunId = results.findLast((r) => Boolean(r.runId))?.runId ?? null;
    await buildAndPersistMarketSnapshot(lastRunId, prisma);
  }

  const completedAt = new Date();
  const summary: FullIngestionSummary = {
    triggerSource,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: Math.round(performance.now() - startedPerf),
    sourcesProcessed: results.length,
    sourcesSucceeded: results.filter((r) => r.status !== "FAILED").length,
    sourcesFailed: results.filter((r) => r.status === "FAILED").length,
    totalFetched: results.reduce((sum, r) => sum + r.jobsFetched, 0),
    totalInserted: results.reduce((sum, r) => sum + r.jobsInserted, 0),
    totalUpdated: results.reduce((sum, r) => sum + r.jobsUpdated, 0),
    totalClosed,
    totalFailed: results.reduce((sum, r) => sum + r.jobsFailed, 0),
    results,
  };

  logger.info("ATS ingestion pipeline completed", {
    triggerSource,
    sourcesProcessed: summary.sourcesProcessed,
    sourcesSucceeded: summary.sourcesSucceeded,
    sourcesFailed: summary.sourcesFailed,
    totalFetched: summary.totalFetched,
    totalInserted: summary.totalInserted,
    totalUpdated: summary.totalUpdated,
    totalClosed: summary.totalClosed,
    durationMs: summary.durationMs,
  });

  return summary;
}
