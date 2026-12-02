import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { JobCard } from "@/components/jobs/job-card";
import { JobsFilterBar } from "@/components/jobs/jobs-filter-bar";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { getApplicationStatusMapForJobs } from "@/lib/applications/service";
import { getOptionalSession } from "@/lib/auth-guard";
import { queryCompanyDetailBySlug } from "@/lib/companies-query";
import { formatProviderLabel, formatRelativeFreshness } from "@/lib/format";
import { computeMatchBadgesForUser } from "@/lib/matching/service";

type CompanyPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: CompanyPageProps): Promise<Metadata> {
  const { slug } = await params;
  const detail = await queryCompanyDetailBySlug(slug);

  if (!detail) {
    return {
      title: "Company Not Found",
      description: "The requested company intelligence page could not be found.",
    };
  }

  return {
    title: `${detail.company.name} Hiring Intelligence & Jobs`,
    description: `${detail.metrics.activeJobsCount} active verified ATS openings at ${detail.company.name}. Explore hiring locations, work-mode split, and demanded skills.`,
  };
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

async function CompanyDetailContent({
  paramsPromise,
  searchParamsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const [{ slug }, rawSearchParams, session] = await Promise.all([
    paramsPromise,
    searchParamsPromise,
    getOptionalSession(),
  ]);
  const detail = await queryCompanyDetailBySlug(slug, rawSearchParams);

  if (!detail) {
    notFound();
  }

  const { company, sources, metrics, openings } = detail;
  const openingIds = openings.jobs.map((job) => job.id);
  const [matchBadges, applicationStatuses] = await Promise.all([
    computeMatchBadgesForUser(session?.user?.id, openingIds),
    getApplicationStatusMapForJobs(session?.user?.id, openingIds),
  ]);
  const totalMode =
    metrics.workModeDistribution.remote +
    metrics.workModeDistribution.hybrid +
    metrics.workModeDistribution.onsite +
    metrics.workModeDistribution.unknown;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#5F6368]">
        <Link href="/companies" className="hover:text-[#1A73E8]">
          Companies
        </Link>
        <span>/</span>
        <span className="text-[#202124]">{company.name}</span>
      </nav>

      {/* Company Overview Card */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {sources.map((src) => (
                <span
                  key={src.id}
                  className="rounded-full bg-[#E8F0FE] px-3 py-0.5 text-xs font-medium text-[#1967D2]"
                >
                  {formatProviderLabel(src.provider)} ({src.boardIdentifier})
                </span>
              ))}
              {company.isVerified && (
                <span className="rounded-full bg-[#E6F4EA] px-3 py-0.5 text-xs font-medium text-[#137333]">
                  Verified Board
                </span>
              )}
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
              {company.name}
            </h1>

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#5F6368]">
              {company.industry && <span>{company.industry}</span>}
              {company.headquartersCity && <span>· HQ: {company.headquartersCity}</span>}
              <span>· {metrics.activeJobsCount} active openings</span>
              <span>· {metrics.indiaJobsCount} in India</span>
              {sources[0]?.lastSyncedAt && (
                <span>· {formatRelativeFreshness(sources[0].lastSyncedAt)}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            {company.careersUrl && (
              <a
                href={company.careersUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
              >
                Company Careers Page ↗
              </a>
            )}
            {company.websiteUrl && (
              <a
                href={company.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-5 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
              >
                Website ↗
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Metrics Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Work-mode Breakdown Bar */}
        <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[#202124]">Work-Mode Breakdown</h2>
          {totalMode === 0 ? (
            <p className="text-xs text-[#5F6368]">No active jobs to summarize.</p>
          ) : (
            <>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
                {metrics.workModeDistribution.remote > 0 && (
                  <div
                    style={{ width: `${pct(metrics.workModeDistribution.remote, totalMode)}%` }}
                    className="bg-[#137333]"
                    title={`Remote: ${metrics.workModeDistribution.remote}`}
                  />
                )}
                {metrics.workModeDistribution.hybrid > 0 && (
                  <div
                    style={{ width: `${pct(metrics.workModeDistribution.hybrid, totalMode)}%` }}
                    className="bg-[#F9AB00]"
                    title={`Hybrid: ${metrics.workModeDistribution.hybrid}`}
                  />
                )}
                {metrics.workModeDistribution.onsite > 0 && (
                  <div
                    style={{ width: `${pct(metrics.workModeDistribution.onsite, totalMode)}%` }}
                    className="bg-[#1A73E8]"
                    title={`Onsite: ${metrics.workModeDistribution.onsite}`}
                  />
                )}
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-[#5F6368]">Remote</dt>
                  <dd className="font-medium text-[#137333]">
                    {metrics.workModeDistribution.remote}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#5F6368]">Hybrid</dt>
                  <dd className="font-medium text-[#B06000]">
                    {metrics.workModeDistribution.hybrid}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#5F6368]">Onsite</dt>
                  <dd className="font-medium text-[#1A73E8]">
                    {metrics.workModeDistribution.onsite}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#5F6368]">Not Disclosed</dt>
                  <dd className="font-medium text-[#5F6368]">
                    {metrics.workModeDistribution.unknown}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </div>

        {/* Hiring Locations */}
        <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-3">
          <h2 className="text-sm font-semibold text-[#202124]">Hiring Locations</h2>
          {metrics.hiringLocations.length === 0 ? (
            <p className="text-xs text-[#5F6368]">No active hiring locations.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {metrics.hiringLocations.map((loc) => (
                <span
                  key={loc.location}
                  className="inline-flex items-center rounded-full border border-[#DADCE0] bg-[#F8F9FA] px-3 py-1 text-xs text-[#202124]"
                >
                  {loc.location} ({loc.count})
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Disclosed Salary Summary */}
        <div className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-3">
          <h2 className="text-sm font-semibold text-[#202124]">Disclosed Salary Summary</h2>
          {metrics.salaryStats.disclosedCount === 0 ? (
            <div className="rounded-xl bg-[#F8F9FA] p-4">
              <p className="text-sm font-medium text-[#5F6368]">Not disclosed</p>
              <p className="mt-1 text-xs text-[#80868B]">
                This company&apos;s public ATS feed does not publish structured salary ranges on
                active openings.
              </p>
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              <p className="text-sm font-semibold text-[#137333]">
                {metrics.salaryStats.currencies.join(", ")}{" "}
                {metrics.salaryStats.minSalary?.toLocaleString("en-IN") ?? "—"} –{" "}
                {metrics.salaryStats.maxSalary?.toLocaleString("en-IN") ?? "—"}
              </p>
              <p className="text-[#5F6368]">
                Across {metrics.salaryStats.disclosedCount} active{" "}
                {metrics.salaryStats.disclosedCount === 1 ? "opening" : "openings"} with disclosed
                compensation
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Top Demanded Technologies */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-3">
        <h2 className="text-sm font-semibold text-[#202124]">Top Demanded Technologies</h2>
        {metrics.topSkills.length === 0 ? (
          <p className="text-xs text-[#5F6368]">No extracted skills across active openings yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {metrics.topSkills.map((item) => (
              <Link
                key={item.normalizedSkill}
                href={`/companies/${company.slug}?skill=${encodeURIComponent(item.skill)}`}
                className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC]"
              >
                {item.skill} ({item.count})
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Filterable Company Openings */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#202124]">
            Active Openings at {company.name} ({openings.totalCount})
          </h2>
        </div>

        <JobsFilterBar
          facets={openings.facets}
          basePath={`/companies/${company.slug}`}
          hideCompanyFilter
        />

        {openings.jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-8 text-center">
            <p className="text-sm text-[#5F6368]">
              No openings at {company.name} match your active filters.
            </p>
            <Link
              href={`/companies/${company.slug}`}
              className="mt-3 inline-block text-sm font-medium text-[#1A73E8] hover:underline"
            >
              Reset company filters
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {openings.jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                matchSummary={matchBadges[job.id]}
                applicationStatus={applicationStatuses[job.id]}
                isSignedIn={Boolean(session?.user?.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function CompanyDetailPage({ params, searchParams }: CompanyPageProps) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <CompanyDetailContent paramsPromise={params} searchParamsPromise={searchParams} />
      </Suspense>
    </main>
  );
}
