import type {
  JobFreshnessStatus,
  JobGhostRiskStatus,
  JobPulseDto,
} from "@/lib/intelligence/types";

export const STALE_AGE_HOURS = 45 * 24;
export const JUST_OPENED_HOURS = 6;
export const FRESH_HOURS = 48;

export interface JobPulseInput {
  firstSeenAt: Date | string;
  repostCount?: number | null;
}

/**
 * Pure deterministic ATS Pulse & Ghost-Risk classifier.
 * Computes role freshness and ghost-job risk from `firstSeenAt` and `repostCount`.
 */
export function computeJobPulseSignals(
  job: JobPulseInput,
  now: Date = new Date(),
): JobPulseDto {
  const firstSeenDate =
    job.firstSeenAt instanceof Date ? job.firstSeenAt : new Date(job.firstSeenAt);
  const firstSeenMs = Number.isNaN(firstSeenDate.getTime())
    ? now.getTime()
    : firstSeenDate.getTime();
  const rawAgeHours = Math.max(0, (now.getTime() - firstSeenMs) / 3_600_000);
  const ageHours = Math.round(rawAgeHours * 10) / 10;
  const repostCount = Math.max(0, job.repostCount ?? 0);

  let freshness: JobFreshnessStatus;
  if (rawAgeHours <= JUST_OPENED_HOURS) {
    freshness = "just_opened";
  } else if (rawAgeHours <= FRESH_HOURS) {
    freshness = "fresh";
  } else if (rawAgeHours <= STALE_AGE_HOURS) {
    freshness = "active";
  } else {
    freshness = "stale";
  }

  let ghostRisk: JobGhostRiskStatus;
  if (repostCount >= 2 || (rawAgeHours > STALE_AGE_HOURS && repostCount >= 1)) {
    ghostRisk = "likely_ghost";
  } else if (rawAgeHours > STALE_AGE_HOURS && repostCount === 0) {
    ghostRisk = "stale_watch";
  } else {
    ghostRisk = "healthy";
  }

  const daysOpen = Math.floor(rawAgeHours / 24);
  const roundedHours = Math.round(rawAgeHours);

  let badgeLabel: string;
  let tooltip: string;

  if (ghostRisk === "likely_ghost") {
    badgeLabel =
      repostCount >= 2
        ? `Likely Ghost · Reposted ${repostCount}x`
        : `Likely Ghost · ${daysOpen}d / Reposted`;
    tooltip = `Flagged as likely ghost: open ${daysOpen} days and reposted ${repostCount} time${
      repostCount === 1 ? "" : "s"
    }.`;
  } else if (ghostRisk === "stale_watch") {
    badgeLabel = `Stale · ${daysOpen}d+`;
    tooltip = `Open for ${daysOpen} days (>45 days) with no recent closure; verify activity before applying.`;
  } else if (freshness === "just_opened") {
    badgeLabel =
      roundedHours < 1 ? "Just Opened · <1h ago" : `Just Opened · ${roundedHours}h ago`;
    tooltip = `First seen on ATS board ${
      roundedHours < 1 ? "less than 1 hour" : `${roundedHours} hours`
    } ago.`;
  } else if (freshness === "fresh") {
    badgeLabel = `Fresh · ${Math.max(1, roundedHours)}h ago`;
    tooltip = `First seen on ATS board ${Math.max(1, roundedHours)} hours ago.`;
  } else {
    badgeLabel = `Open ${Math.max(2, daysOpen)} days`;
    tooltip = `First seen on ATS board ${Math.max(2, daysOpen)} days ago${
      repostCount > 0 ? ` (reposted ${repostCount}x)` : ""
    }.`;
  }

  return {
    ageHours,
    freshness,
    ghostRisk,
    repostCount,
    firstSeenAt: new Date(firstSeenMs).toISOString(),
    badgeLabel,
    tooltip,
  };
}
