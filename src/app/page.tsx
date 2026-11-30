import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  jobsFilterSchema,
  queryActiveJobs,
  queryDashboardStats,
  type JobsFilterInput,
  type PublicJobItem,
} from "@/lib/jobs-query";

type SearchParamsRecord = Record<string, string | string[] | undefined>;

function pickFirst(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function parseFilters(raw: SearchParamsRecord): JobsFilterInput {
  const parsed = jobsFilterSchema.safeParse({
    q: pickFirst(raw.q) || undefined,
    country: pickFirst(raw.country) || undefined,
    city: pickFirst(raw.city) || undefined,
    workMode: pickFirst(raw.workMode) || undefined,
    provider: pickFirst(raw.provider) || undefined,
    skill: pickFirst(raw.skill) || undefined,
    company: pickFirst(raw.company) || undefined,
    page: pickFirst(raw.page) || undefined,
    limit: pickFirst(raw.limit) || undefined,
  });

  if (parsed.success) {
    return parsed.data;
  }

  return { page: 1, limit: 20 };
}

function buildFilterHref(
  current: JobsFilterInput,
  overrides: Partial<Record<keyof JobsFilterInput, string | number | undefined>>,
): string {
  const merged: Record<string, string> = {};
  const next: Record<string, string | number | undefined> = {
    q: current.q,
    country: current.country,
    city: current.city,
    workMode: current.workMode,
    provider: current.provider,
    skill: current.skill,
    company: current.company,
    page: current.page,
    ...overrides,
  };

  for (const [key, val] of Object.entries(next)) {
    if (val !== undefined && val !== "" && !(key === "page" && val === 1)) {
      merged[key] = String(val);
    }
  }

  const qs = new URLSearchParams(merged).toString();
  return qs ? `/?${qs}` : "/";
}

function formatSalary(job: PublicJobItem): string | null {
  if (job.salaryMin === null && job.salaryMax === null) {
    return null;
  }
  const currency = job.salaryCurrency ?? "";
  const fmt = (n: number) => n.toLocaleString("en-IN");
  const range =
    job.salaryMin !== null && job.salaryMax !== null
      ? `${fmt(job.salaryMin)} - ${fmt(job.salaryMax)}`
      : job.salaryMin !== null
        ? `From ${fmt(job.salaryMin)}`
        : `Up to ${fmt(job.salaryMax as number)}`;
  const interval = job.salaryInterval ? ` / ${job.salaryInterval.toLowerCase()}` : "";
  return `${currency} ${range}${interval}`.trim();
}

function formatDate(iso: string | null): string {
  if (!iso) return "Publish date not disclosed";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-24 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"
          />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950" />
    </div>
  );
}

async function JobPulseDashboard({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<SearchParamsRecord>;
}) {
  await connection();
  const rawSearchParams = await searchParamsPromise;
  const filters = parseFilters(rawSearchParams);

  const [stats, jobsResult] = await Promise.all([
    queryDashboardStats(),
    queryActiveJobs(filters),
  ]);

  return (
    <div className="space-y-8">
      {/* Real-time Aggregate KPI Cards */}
      <section aria-label="Market metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Active ATS Jobs
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            {stats.totalActiveJobs.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {stats.jobsWithSalary.toLocaleString("en-IN")} with disclosed salary
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            India IT Roles
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            {stats.indiaJobs.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            <Link
              href={buildFilterHref(filters, { country: "India", page: 1 })}
              className="underline decoration-zinc-300 underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              Filter India roles
            </Link>
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Remote / Hybrid
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            {stats.remoteJobs.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {stats.hybridJobs.toLocaleString("en-IN")} hybrid · {stats.onsiteJobs.toLocaleString("en-IN")} onsite
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Verified ATS Boards
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            {stats.verifiedBoardsCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {stats.lastSyncedAt
              ? `Last synced ${formatDate(stats.lastSyncedAt)}`
              : "Awaiting first ingestion run"}
          </p>
        </div>
      </section>

      {/* Top Cities & Skills from Live PostgreSQL */}
      {(stats.topCities.length > 0 || stats.topSkills.length > 0) && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Top Indian Tech Hubs
            </h2>
            {stats.topCities.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">No city-level India roles ingested yet.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {stats.topCities.map((item) => (
                  <Link
                    key={item.city}
                    href={buildFilterHref(filters, { country: "India", city: item.city, page: 1 })}
                    className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600"
                  >
                    {item.city} ({item.count})
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Top Extracted Skills
            </h2>
            {stats.topSkills.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">No skills extracted yet.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {stats.topSkills.map((item) => (
                  <Link
                    key={item.skill}
                    href={buildFilterHref(filters, { skill: item.skill, page: 1 })}
                    className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600"
                  >
                    {item.skill} ({item.count})
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <form method="GET" action="/" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="text"
            name="q"
            defaultValue={filters.q ?? ""}
            placeholder="Search role, company, keyword..."
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 lg:col-span-2"
          />

          <select
            name="country"
            defaultValue={filters.country ?? ""}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="">All Countries</option>
            <option value="India">India</option>
            <option value="United States">United States</option>
            <option value="Global">Global / Remote</option>
          </select>

          <select
            name="workMode"
            defaultValue={filters.workMode ?? ""}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="">All Work Modes</option>
            <option value="REMOTE">Remote</option>
            <option value="HYBRID">Hybrid</option>
            <option value="ONSITE">Onsite</option>
            <option value="UNKNOWN">Not Disclosed</option>
          </select>

          <select
            name="provider"
            defaultValue={filters.provider ?? ""}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="">All ATS Feeds</option>
            <option value="GREENHOUSE">Greenhouse</option>
            <option value="LEVER">Lever</option>
            <option value="ASHBY">Ashby</option>
          </select>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-zinc-950 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              Filter
            </button>
            <Link
              href="/"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Reset
            </Link>
          </div>
        </form>
      </section>

      {/* Job Results or Empty State */}
      <section aria-label="ATS job listings" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
            Live ATS Listings ({jobsResult.total.toLocaleString("en-IN")})
          </h2>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Page {jobsResult.page} of {jobsResult.totalPages}
          </span>
        </div>

        {stats.totalActiveJobs === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-700 dark:bg-zinc-950">
            <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              No active jobs ingested yet
            </h3>
            <p className="mx-auto mt-2 max-w-lg text-sm text-zinc-600 dark:text-zinc-400">
              JobPulse never displays fabricated listings. Seed the verified ATS boards and run the
              live ingestion pipeline to populate real jobs from Greenhouse, Lever, and Ashby.
            </p>
            <pre className="mx-auto mt-4 inline-block rounded-lg bg-zinc-100 px-4 py-2 font-mono text-xs text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
              npx tsx prisma/seed-sources.ts && npm run ingest
            </pre>
          </div>
        ) : jobsResult.jobs.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-950">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              No active jobs match your current filters.
            </p>
            <Link
              href="/"
              className="mt-3 inline-block text-sm font-medium text-zinc-900 underline dark:text-zinc-100"
            >
              Clear all filters
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {jobsResult.jobs.map((job) => {
              const salaryLabel = formatSalary(job);
              return (
                <article
                  key={job.id}
                  className="rounded-xl border border-zinc-200 bg-white p-5 transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                          {job.companyName}
                        </span>
                        <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
                          {job.provider}
                        </span>
                        <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                          {job.workMode}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-zinc-950 dark:text-zinc-50">
                        <a
                          href={job.jobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          {job.title}
                        </a>
                      </h3>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        {job.city ? `${job.city}, ${job.country}` : job.locationRaw}
                        {job.department ? ` · ${job.department}` : ""}
                        {` · ${formatDate(job.publishedAt)}`}
                        {salaryLabel ? ` · ${salaryLabel}` : ""}
                      </p>
                    </div>

                    <a
                      href={job.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center justify-center rounded-lg border border-zinc-300 px-3.5 py-1.5 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
                    >
                      Apply on ATS
                    </a>
                  </div>

                  {job.skills.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.skills.map((skill) => (
                        <Link
                          key={skill}
                          href={buildFilterHref(filters, { skill, page: 1 })}
                          className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          {skill}
                        </Link>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {jobsResult.totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            {jobsResult.page > 1 ? (
              <Link
                href={buildFilterHref(filters, { page: jobsResult.page - 1 })}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
              >
                Previous
              </Link>
            ) : (
              <span />
            )}

            {jobsResult.page < jobsResult.totalPages && (
              <Link
                href={buildFilterHref(filters, { page: jobsResult.page + 1 })}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
              >
                Next
              </Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default function Home({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-950 dark:bg-black dark:text-zinc-50">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <Link href="/" className="text-xl font-bold tracking-tight">
              JobPulse
            </Link>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              India-first IT job-market intelligence · Verified public ATS feeds
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400">
            <Link href="/api/jobs" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              /api/jobs
            </Link>
            <Link
              href="/api/dashboard/stats"
              className="hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              /api/dashboard/stats
            </Link>
            <Link href="/api/health" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              /api/health
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <Suspense fallback={<DashboardSkeleton />}>
          <JobPulseDashboard searchParamsPromise={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
