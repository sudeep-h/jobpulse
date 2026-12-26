import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TrackJobButton } from "@/components/applications/track-job-button";
import { JobCard } from "@/components/jobs/job-card";
import { JobPulseBadge } from "@/components/jobs/job-pulse-badge";
import { ApplyKitPanel } from "@/components/matching/apply-kit-panel";
import {
  JobMatchPanel,
  type JobMatchInitialState,
} from "@/components/matching/job-match-panel";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { getApplicationStatusForJob } from "@/lib/applications/service";
import type { JobApplicationStatusDto } from "@/lib/applications/types";
import { getOptionalSession } from "@/lib/auth-guard";
import { NotFoundError } from "@/lib/errors";
import {
  formatDisclosedSalary,
  formatEmploymentType,
  formatExperienceRange,
  formatJobLocation,
  formatPostedDate,
  formatProviderLabel,
  formatRelativeFreshness,
  formatWorkModeLabel,
  resolveApplyAction,
} from "@/lib/format";
import { getJobDetailById } from "@/lib/jobs-query";
import { getCachedApplyKit } from "@/lib/matching/apply-kit";
import {
  computeMatchBadgesForUser,
  getOrComputeJobMatch,
} from "@/lib/matching/service";
import type { ApplyKitResponseDto } from "@/lib/matching/types";
import { listUserResumes } from "@/lib/resumes";
import { findExistingJobRoadmapsByResume } from "@/lib/roadmaps/service";

type JobPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: JobPageProps): Promise<Metadata> {
  const { id } = await params;
  const job = await getJobDetailById(id);

  if (!job) {
    return {
      title: "Job Not Found",
      description: "The requested ATS job listing could not be found.",
    };
  }

  const location = formatJobLocation(job);
  return {
    title: `${job.title} at ${job.company.name}`,
    description: `${job.title} (${formatWorkModeLabel(job.workMode)}) at ${job.company.name} in ${location}. Sourced via ${formatProviderLabel(job.source.provider)}.`,
  };
}

function DescriptionBlocks({ text, status }: { text: string; status: string }) {
  if (!text.trim()) {
    if (status === "CLOSED") {
      return (
        <p className="text-sm text-[#5F6368]">
          Description archived after 45 days closed.
        </p>
      );
    }
    return (
      <p className="text-sm text-[#5F6368]">
        No full description text was provided by the ATS feed. Use the apply link above to view the
        original posting.
      </p>
    );
  }

  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4 text-sm leading-relaxed text-[#202124]">
      {blocks.map((block, index) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const bulletLines = lines.filter((l) => l.startsWith("- ") || l.startsWith("* "));

        if (bulletLines.length > 0 && bulletLines.length === lines.length) {
          return (
            <ul key={index} className="list-disc space-y-1.5 pl-5 text-[#3C4043]">
              {lines.map((line, lineIdx) => (
                <li key={lineIdx}>{line.replace(/^[-*]\s+/, "")}</li>
              ))}
            </ul>
          );
        }

        return (
          <div key={index} className="space-y-1.5">
            {lines.map((line, lineIdx) => (
              <p key={lineIdx} className="whitespace-pre-line text-[#3C4043]">
                {line}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

async function JobDetailContent({ paramsPromise }: { paramsPromise: Promise<{ id: string }> }) {
  await connection();
  const { id } = await paramsPromise;
  const [job, session] = await Promise.all([getJobDetailById(id), getOptionalSession()]);

  if (!job) {
    notFound();
  }

  let matchState: JobMatchInitialState = { status: "signed_out" };
  let relatedMatchBadges: Awaited<ReturnType<typeof computeMatchBadgesForUser>> = {};
  let initialApplicationStatus: JobApplicationStatusDto = {
    tracked: false,
    applicationId: null,
    stage: null,
  };
  let initialApplyKit: ApplyKitResponseDto | null = null;
  let isSignedIn = false;
  let hasResume = false;

  if (session?.user?.id) {
    try {
      const [resumes, appStatus] = await Promise.all([
        listUserResumes(session.user.id),
        getApplicationStatusForJob(session.user.id, job.id),
      ]);
      isSignedIn = true;
      initialApplicationStatus = appStatus;

      if (resumes.length === 0) {
        matchState = { status: "no_resume" };
      } else {
        hasResume = true;
        const [initialMatch, badges, existingRoadmapsByResume, cachedKit] = await Promise.all([
          getOrComputeJobMatch({
            sessionUserId: session.user.id,
            jobId: job.id,
          }),
          computeMatchBadgesForUser(
            session.user.id,
            job.relatedJobs.map((related) => related.id),
          ),
          findExistingJobRoadmapsByResume({
            userId: session.user.id,
            jobId: job.id,
          }),
          getCachedApplyKit(session.user.id, {
            jobId: job.id,
          }),
        ]);
        matchState = {
          status: "ready",
          resumes: resumes.map((r) => ({ id: r.id, label: r.label, isDefault: r.isDefault })),
          initialMatch,
          existingRoadmapsByResume,
        };
        relatedMatchBadges = badges;
        initialApplyKit = cachedKit;
      }
    } catch (error) {
      if (error instanceof NotFoundError) {
        matchState = { status: "signed_out" };
        isSignedIn = false;
      } else {
        throw error;
      }
    }
  }

  const location = formatJobLocation({
    city: job.city,
    country: job.country,
    locationRaw: job.locationRaw,
  });
  const salaryLabel = formatDisclosedSalary(job);
  const experienceLabel = formatExperienceRange(
    job.experienceMinYears,
    job.experienceMaxYears,
  );
  const postedLabel = formatPostedDate(job.publishedAt);
  const verifiedFreshness = formatRelativeFreshness(job.lastVerifiedAt ?? job.lastSeenAt);
  const applyAction = resolveApplyAction({
    applyUrl: job.applyUrl,
    jobUrl: job.jobUrl,
    companyCareersUrl: job.company.careersUrl,
  });

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#5F6368]">
        <Link href="/jobs" className="hover:text-[#1A73E8]">
          Jobs
        </Link>
        <span>/</span>
        <Link href={`/companies/${job.company.slug}`} className="hover:text-[#1A73E8]">
          {job.company.name}
        </Link>
        <span>/</span>
        <span className="truncate text-[#202124]">{job.title}</span>
      </nav>

      {/* Header Card */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/companies/${job.company.slug}`}
                className="text-sm font-semibold text-[#1A73E8] hover:underline"
              >
                {job.company.name}
              </Link>
              <span className="rounded-full bg-[#E8F0FE] px-3 py-0.5 text-xs font-medium text-[#1967D2]">
                {formatProviderLabel(job.source.provider)}
              </span>
              <span className="rounded-full bg-[#F1F3F4] px-3 py-0.5 text-xs font-medium text-[#3C4043]">
                {formatWorkModeLabel(job.workMode)}
              </span>
              <span className="rounded-full bg-[#E6F4EA] px-3 py-0.5 text-xs font-medium text-[#137333]">
                {verifiedFreshness}
              </span>
              {job.pulse && <JobPulseBadge pulse={job.pulse} className="px-3 py-0.5 text-xs" />}
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
              {job.title}
            </h1>

            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-[#5F6368]">
              <span>{location}</span>
              <span>· {formatEmploymentType(job.employmentType)}</span>
              {job.department && <span>· {job.department}</span>}
              {experienceLabel && <span>· {experienceLabel} experience</span>}
              {salaryLabel && <span className="font-medium text-[#137333]">· {salaryLabel}</span>}
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5F6368]">
              <span>{postedLabel ? `Posted ${postedLabel}` : "Posted date not disclosed"}</span>
              <span>· First seen {formatPostedDate(job.firstSeenAt)}</span>
              {job.lastVerifiedAt && (
                <span>· Last verified {formatPostedDate(job.lastVerifiedAt)}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <TrackJobButton
              jobId={job.id}
              initialStatus={initialApplicationStatus}
              isSignedIn={isSignedIn}
            />
            {applyAction && (
              <a
                href={applyAction.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
              >
                {applyAction.label} ↗
              </a>
            )}
            <Link
              href={`/companies/${job.company.slug}`}
              className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-5 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
            >
              Company Profile
            </Link>
          </div>
        </div>
      </section>

      <JobMatchPanel jobId={job.id} state={matchState} />

      <ApplyKitPanel
        jobId={job.id}
        jobTitle={job.title}
        companyName={job.company.name}
        initialData={initialApplyKit}
        hasResume={hasResume}
        isSignedIn={isSignedIn}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Description */}
        <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8 lg:col-span-2">
          <h2 className="mb-4 text-lg font-semibold text-[#202124]">Role Description</h2>
          <DescriptionBlocks text={job.descriptionText} status={job.status} />
        </section>

        {/* Sidebar: Skills & Source Attribution */}
        <aside className="space-y-6">
          <div className="rounded-2xl border border-[#DADCE0] bg-white p-6">
            <h2 className="text-sm font-semibold text-[#202124]">Extracted Skills</h2>
            {job.skills.length === 0 ? (
              <p className="mt-2 text-xs text-[#5F6368]">
                No standardized IT skills matched from the description text.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <Link
                    key={skill.normalizedSkill}
                    href={`/jobs?skill=${encodeURIComponent(skill.skillName)}`}
                    className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC]"
                  >
                    {skill.skillName}
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#202124]">ATS Source Attribution</h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#5F6368]">Provider</dt>
                <dd className="font-medium text-[#202124]">
                  {formatProviderLabel(job.source.provider)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#5F6368]">Board</dt>
                <dd className="font-mono text-[#202124]">{job.source.boardIdentifier}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#5F6368]">Verification</dt>
                <dd className="font-medium text-[#137333]">{job.source.verificationStatus}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#5F6368]">Status</dt>
                <dd className="font-medium text-[#202124]">{job.status}</dd>
              </div>
              {job.jobUrl && (
                <div className="pt-2 border-t border-[#DADCE0]">
                  <a
                    href={job.jobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1A73E8] hover:underline"
                  >
                    View original ATS posting ↗
                  </a>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>

      {/* More Openings at Company */}
      {job.relatedJobs.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#202124]">
              More openings at {job.company.name}
            </h2>
            <Link
              href={`/companies/${job.company.slug}`}
              className="text-xs font-medium text-[#1A73E8] hover:underline"
            >
              View all openings →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {job.relatedJobs.map((related) => (
              <JobCard
                key={related.id}
                job={related}
                matchSummary={relatedMatchBadges[related.id]}
                isSignedIn={isSignedIn}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default function JobDetailPage({ params }: JobPageProps) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <JobDetailContent paramsPromise={params} />
      </Suspense>
    </main>
  );
}
