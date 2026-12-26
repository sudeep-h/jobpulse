import Link from "next/link";
import { JobPulseBadge } from "@/components/jobs/job-pulse-badge";
import { MatchBadge } from "@/components/matching/match-badge";
import {
  formatDisclosedSalary,
  formatExperienceRange,
  formatJobLocation,
  formatPostedDate,
  formatProviderLabel,
  formatRelativeFreshness,
  formatWorkModeLabel,
  resolveApplyAction,
} from "@/lib/format";
import type { PublicJobItem } from "@/lib/jobs-query";
import type { MatchTier } from "@/lib/matching/types";

function workModeBadgeStyle(workMode: string): string {
  switch (workMode) {
    case "REMOTE":
      return "bg-[#E6F4EA] text-[#137333]";
    case "HYBRID":
      return "bg-[#FEF7E0] text-[#B06000]";
    case "ONSITE":
      return "bg-[#F1F3F4] text-[#3C4043]";
    default:
      return "bg-[#F1F3F4] text-[#5F6368]";
  }
}

function providerBadgeStyle(provider: string): string {
  switch (provider) {
    case "GREENHOUSE":
      return "bg-[#E6F4EA] text-[#137333]";
    case "LEVER":
      return "bg-[#F3E8FD] text-[#7627BB]";
    case "ASHBY":
      return "bg-[#E8F0FE] text-[#1967D2]";
    case "SMARTRECRUITERS":
      return "bg-[#E4F7FB] text-[#007B83]";
    case "WORKABLE":
      return "bg-[#E6F4EA] text-[#0D652D]";
    case "RECRUITEE":
      return "bg-[#FCE8E6] text-[#C5221F]";
    case "RIPPLING":
      return "bg-[#FEF7E0] text-[#B06000]";
    case "BREEZY":
      return "bg-[#E8F0FE] text-[#174EA6]";
    case "PINPOINT":
      return "bg-[#F3E8FD] text-[#681DA8]";
    default:
      return "bg-[#F1F3F4] text-[#5F6368]";
  }
}

export function JobCard({
  job,
  matchSummary,
}: {
  job: PublicJobItem;
  matchSummary?: { overallScore: number; tier: MatchTier };
}) {
  const locationLabel = formatJobLocation(job);
  const postedLabel = formatPostedDate(job.publishedAt);
  const freshnessLabel = formatRelativeFreshness(job.lastVerifiedAt ?? job.lastSeenAt);
  const salaryLabel = formatDisclosedSalary(job);
  const experienceLabel = formatExperienceRange(
    job.experienceMinYears,
    job.experienceMaxYears,
  );
  const applyAction = resolveApplyAction(job);
  const visibleSkills = job.skills.slice(0, 5);
  const remainingSkills = Math.max(0, job.totalSkillCount - visibleSkills.length);

  return (
    <article className="rounded-2xl border border-[#DADCE0] bg-white p-5 transition-colors hover:border-[#BDC1C6]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/companies/${job.companySlug}`}
              className="text-sm font-medium text-[#1A73E8] hover:underline"
            >
              {job.companyName}
            </Link>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${providerBadgeStyle(
                job.provider,
              )}`}
            >
              {formatProviderLabel(job.provider)}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${workModeBadgeStyle(
                job.workMode,
              )}`}
            >
              {formatWorkModeLabel(job.workMode)}
            </span>
            <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] text-[#5F6368]">
              {freshnessLabel}
            </span>
            {job.pulse && <JobPulseBadge pulse={job.pulse} />}
            {matchSummary && (
              <MatchBadge score={matchSummary.overallScore} tier={matchSummary.tier} />
            )}
          </div>

          <h3 className="text-lg font-semibold leading-snug text-[#202124]">
            <Link href={`/jobs/${job.id}`} className="hover:text-[#1A73E8] transition-colors">
              {job.title}
            </Link>
          </h3>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5F6368]">
            <span>{locationLabel}</span>
            {experienceLabel && <span>· {experienceLabel} exp</span>}
            {salaryLabel && (
              <span className="font-medium text-[#137333]">· {salaryLabel}</span>
            )}
            {postedLabel && <span>· Posted {postedLabel}</span>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={`/jobs/${job.id}`}
            className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 py-2 text-xs font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
          >
            View Details
          </Link>
          {applyAction && (
            <a
              href={applyAction.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1557B0]"
            >
              {applyAction.label}
            </a>
          )}
        </div>
      </div>

      {visibleSkills.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {visibleSkills.map((skill) => (
            <Link
              key={skill}
              href={`/jobs?skill=${encodeURIComponent(skill)}`}
              className="inline-flex items-center rounded-full bg-[#E8F0FE] px-2.5 py-0.5 text-xs font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC]"
            >
              {skill}
            </Link>
          ))}
          {remainingSkills > 0 && (
            <span className="inline-flex items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-xs font-medium text-[#5F6368]">
              +{remainingSkills}
            </span>
          )}
        </div>
      )}
    </article>
  );
}
