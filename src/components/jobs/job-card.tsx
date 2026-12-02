import Link from "next/link";
import { JobCardActions } from "@/components/jobs/job-card-actions";
import { JobPulseBadge } from "@/components/jobs/job-pulse-badge";
import { MatchBadge } from "@/components/matching/match-badge";
import type { JobApplicationStatusDto } from "@/lib/applications/types";
import {
  formatCompactDisclosedSalary,
  formatExperienceRange,
  formatJobLocation,
  formatProviderLabel,
  formatRelativeFreshness,
  formatRelativePosted,
  formatWorkModeLabel,
  resolveApplyAction,
} from "@/lib/format";
import type { PublicJobItem } from "@/lib/jobs-query";
import type { MatchTier } from "@/lib/matching/types";

interface JobCardMatchSummary {
  overallScore: number;
  tier: MatchTier;
  matchedSkills?: string[];
}

export function JobCard({
  job,
  matchSummary,
  applicationStatus,
  isSignedIn = false,
}: {
  job: PublicJobItem;
  matchSummary?: JobCardMatchSummary;
  applicationStatus?: JobApplicationStatusDto;
  isSignedIn?: boolean;
}) {
  const locationLabel = formatJobLocation(job);
  const postedRelative = formatRelativePosted(job.publishedAt ?? job.firstSeenAt);
  const freshnessLabel = formatRelativeFreshness(job.lastVerifiedAt ?? job.lastSeenAt);
  const salaryLabel = formatCompactDisclosedSalary(job);
  const experienceLabel = formatExperienceRange(
    job.experienceMinYears,
    job.experienceMaxYears,
  );
  const applyAction = resolveApplyAction(job);
  const visibleSkills = job.skills.slice(0, 5);
  const remainingSkills = Math.max(0, job.totalSkillCount - visibleSkills.length);

  const matchedSkillSet = new Set(
    (matchSummary?.matchedSkills ?? []).map((skill) => skill.toLowerCase()),
  );

  const showPulseBadge =
    job.pulse &&
    (job.pulse.freshness === "just_opened" || job.pulse.ghostRisk !== "healthy");

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-5 transition-colors hover:border-[#BDC1C6]">
      <div>
        {/* Header Row: Title + Company/Location | Match & Pulse Badges */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold leading-snug text-[#202124]">
              <Link
                href={`/jobs/${job.id}`}
                className="transition-colors hover:text-[#1A73E8]"
              >
                {job.title}
              </Link>
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#5F6368]">
              <Link
                href={`/companies/${job.companySlug}`}
                className="font-medium text-[#3C4043] hover:text-[#1A73E8] hover:underline"
              >
                {job.companyName}
              </Link>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <svg
                  className="h-3.5 w-3.5 shrink-0 text-[#80868B]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 21s-6-5.686-6-10a6 6 0 1112 0c0 4.314-6 10-6 10z"
                  />
                  <circle cx="12" cy="11" r="2.25" />
                </svg>
                <span>{locationLabel}</span>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
            {showPulseBadge && <JobPulseBadge pulse={job.pulse} />}
            {matchSummary && (
              <MatchBadge score={matchSummary.overallScore} tier={matchSummary.tier} />
            )}
          </div>
        </div>

        {/* Metadata Pills Row: Work Mode, Experience, Salary, ATS Provider */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#3C4043]">
            {formatWorkModeLabel(job.workMode)}
          </span>
          {experienceLabel && (
            <span className="inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#3C4043]">
              {experienceLabel}
            </span>
          )}
          <span
            className={`inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium ${
              salaryLabel ? "text-[#137333]" : "text-[#5F6368]"
            }`}
          >
            {salaryLabel ?? "Salary not disclosed"}
          </span>
          <span className="inline-flex items-center rounded-md bg-[#E8F0FE] px-2 py-0.5 text-[11px] font-medium text-[#1967D2]">
            {formatProviderLabel(job.provider)}
          </span>
        </div>

        {/* Skills Row (matched skills highlighted green when resume is scored) */}
        {visibleSkills.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {visibleSkills.map((skill) => {
              const isMatched = matchedSkillSet.has(skill.toLowerCase());
              return (
                <Link
                  key={skill}
                  href={`/jobs?skill=${encodeURIComponent(skill)}`}
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    isMatched
                      ? "border-[#CEEAD6] bg-[#E6F4EA] text-[#137333] hover:bg-[#D7EFE0]"
                      : "border-[#E8EAED] bg-[#F8F9FA] text-[#3C4043] hover:border-[#AECBFA] hover:text-[#1A73E8]"
                  }`}
                >
                  {skill}
                </Link>
              );
            })}
            {remainingSkills > 0 && (
              <span className="inline-flex items-center rounded-md bg-[#F1F3F4] px-2 py-0.5 text-[11px] font-medium text-[#5F6368]">
                +{remainingSkills}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer Divider + Freshness & Action Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F1F3F4] pt-3.5">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5F6368]">
          {postedRelative && (
            <span className="inline-flex items-center gap-1">
              <svg
                className="h-3.5 w-3.5 text-[#80868B]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
              </svg>
              <span>{postedRelative}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1 font-medium text-[#137333]">
            <svg
              className="h-3.5 w-3.5 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 12.5l2.5 2.5 4.5-5" />
            </svg>
            <span>{freshnessLabel}</span>
          </span>
        </div>

        <JobCardActions
          jobId={job.id}
          applyAction={applyAction}
          initialStatus={applicationStatus}
          isSignedIn={isSignedIn}
        />
      </div>
    </article>
  );
}
