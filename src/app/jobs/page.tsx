import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { JobCard } from "@/components/jobs/job-card";
import { JobsFilterBar } from "@/components/jobs/jobs-filter-bar";
import { JobsListSkeleton } from "@/components/ui/m3-skeletons";
import { getApplicationStatusMapForJobs } from "@/lib/applications/service";
import { getOptionalSession } from "@/lib/auth-guard";
import {
  jobsFilterSchema,
  queryActiveJobs,
  type JobsFilterInput,
} from "@/lib/jobs-query";
import { computeJobListMatchContext } from "@/lib/matching/service";

export const metadata: Metadata = {
  title: "Jobs",
  description:
    "Search and filter live verified ATS engineering, data, and product jobs across India IT hubs and remote teams.",
};

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function pickFirst(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function parseJobFilters(raw: SearchParamsRecord): JobsFilterInput {
  const parsed = jobsFilterSchema.safeParse({
    q: pickFirst(raw.q),
    location: pickFirst(raw.location),
    city: pickFirst(raw.city),
    country: pickFirst(raw.country),
    workMode: pickFirst(raw.workMode),
    provider: pickFirst(raw.provider),
    skill: pickFirst(raw.skill),
    company: pickFirst(raw.company),
    experience: pickFirst(raw.experience),
    datePosted: pickFirst(raw.datePosted),
    freshness: pickFirst(raw.freshness),
    hideGhostRisk: pickFirst(raw.hideGhostRisk),
    hasSalary: pickFirst(raw.hasSalary),
    sort: pickFirst(raw.sort),
    page: pickFirst(raw.page),
    pageSize: pickFirst(raw.pageSize),
  });

  if (parsed.success) {
    return parsed.data;
  }

  return jobsFilterSchema.parse({});
}

function buildPageHref(filters: JobsFilterInput, targetPage: number): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.country) params.set("country", filters.country);
  if (filters.location) params.set("location", filters.location);
  if (filters.workMode) params.set("workMode", filters.workMode);
  if (filters.provider) params.set("provider", filters.provider);
  if (filters.company) params.set("company", filters.company);
  if (filters.skill) params.set("skill", filters.skill);
  if (filters.experience) params.set("experience", filters.experience);
  if (filters.datePosted) params.set("datePosted", filters.datePosted);
  if (filters.freshness) params.set("freshness", filters.freshness);
  if (filters.hideGhostRisk) params.set("hideGhostRisk", "true");
  if (filters.hasSalary) params.set("hasSalary", "true");
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  if (targetPage > 1) params.set("page", String(targetPage));

  const qs = params.toString();
  return qs ? `/jobs?${qs}` : "/jobs";
}

async function JobsDiscoveryContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<SearchParamsRecord>;
}) {
  await connection();
  const rawParams = await searchParamsPromise;
  const filters = parseJobFilters(rawParams);
  const [result, session] = await Promise.all([
    queryActiveJobs(filters),
    getOptionalSession(),
  ]);

  const userId = session?.user?.id;
  const jobIds = result.jobs.map((job) => job.id);
  const [matchContext, applicationStatuses] = await Promise.all([
    computeJobListMatchContext(userId, jobIds),
    getApplicationStatusMapForJobs(userId, jobIds),
  ]);

  const displayedJobs =
    filters.sort === "match" && Object.keys(matchContext.badges).length > 0
      ? [...result.jobs].sort(
          (a, b) =>
            (matchContext.badges[b.id]?.overallScore ?? -1) -
            (matchContext.badges[a.id]?.overallScore ?? -1),
        )
      : result.jobs;

  return (
    <div className="space-y-5">
      <JobsFilterBar facets={result.facets} basePath="/jobs" />

      {/* Results Summary & Resume Context Strip */}
      <div className="flex flex-col gap-1.5 px-0.5 text-xs text-[#5F6368] sm:flex-row sm:items-center sm:justify-between">
        <p>
          Showing{" "}
          <span className="font-semibold text-[#202124]">
            {result.totalCount.toLocaleString("en-IN")}
          </span>{" "}
          verified IT openings
          {result.totalPages > 1 && (
            <span>
              {" "}
              · Page {result.page} of {result.totalPages}
            </span>
          )}
        </p>

        <div>
          {matchContext.resumeLabel ? (
            <span>
              Scored against:{" "}
              <Link
                href="/resumes"
                className="font-medium text-[#1A73E8] hover:underline"
              >
                {matchContext.resumeLabel}
              </Link>
            </span>
          ) : userId ? (
            <Link
              href="/resumes"
              className="font-medium text-[#1A73E8] hover:underline"
            >
              Upload a resume to see Match % scores →
            </Link>
          ) : (
            <Link
              href="/signin?callbackUrl=%2Fjobs"
              className="font-medium text-[#1A73E8] hover:underline"
            >
              Sign in to score openings against your resume →
            </Link>
          )}
        </div>
      </div>

      {displayedJobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-[#202124]">
            No matching openings found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#5F6368]">
            Try broadening your search keywords, clearing one of the active filters, or
            resetting to view all live verified ATS jobs.
          </p>
          <Link
            href="/jobs"
            className="mt-5 inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1557B0]"
          >
            Clear all filters
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {displayedJobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              matchSummary={matchContext.badges[job.id]}
              applicationStatus={applicationStatuses[job.id]}
              isSignedIn={Boolean(userId)}
            />
          ))}
        </div>
      )}

      {result.totalPages > 1 && (
        <nav
          aria-label="Job results pagination"
          className="flex items-center justify-between rounded-2xl border border-[#DADCE0] bg-white px-5 py-3"
        >
          {result.page > 1 ? (
            <Link
              href={buildPageHref(filters, result.page - 1)}
              className="rounded-full border border-[#DADCE0] bg-white px-4 py-1.5 text-xs font-medium text-[#202124] hover:bg-[#F1F3F4]"
            >
              ← Previous
            </Link>
          ) : (
            <span className="text-xs text-[#80868B]">← Previous</span>
          )}

          <span className="text-xs font-medium text-[#5F6368]">
            Page {result.page} of {result.totalPages} (
            {result.totalCount.toLocaleString("en-IN")} results)
          </span>

          {result.page < result.totalPages ? (
            <Link
              href={buildPageHref(filters, result.page + 1)}
              className="rounded-full bg-[#1A73E8] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1557B0]"
            >
              Next →
            </Link>
          ) : (
            <span className="text-xs text-[#80868B]">Next →</span>
          )}
        </nav>
      )}
    </div>
  );
}

export default function JobsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<JobsListSkeleton />}>
        <JobsDiscoveryContent searchParamsPromise={searchParams} />
      </Suspense>
    </main>
  );
}
