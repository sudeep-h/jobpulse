import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { JobCard } from "@/components/jobs/job-card";
import { JobsListSkeleton, KpiGridSkeleton } from "@/components/ui/m3-skeletons";
import { getOptionalSession } from "@/lib/auth-guard";
import { formatRelativeFreshness } from "@/lib/format";
import {
  jobsFilterSchema,
  queryActiveJobs,
  queryDashboardStats,
} from "@/lib/jobs-query";
import { computeMatchBadgesForUser } from "@/lib/matching/service";

async function DashboardOverview() {
  await connection();

  const recentFilters = jobsFilterSchema.parse({
    sort: "newest",
    page: 1,
    pageSize: 6,
  });

  const [stats, recentJobs, session] = await Promise.all([
    queryDashboardStats(),
    queryActiveJobs(recentFilters),
    getOptionalSession(),
  ]);
  const matchBadges = await computeMatchBadgesForUser(
    session?.user?.id,
    recentJobs.jobs.map((job) => job.id),
  );

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2]">
              Verified Public ATS Feeds · Live PostgreSQL Data
            </span>
            <h1 className="text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
              India-First IT Job Market Intelligence
            </h1>
            <p className="text-sm leading-relaxed text-[#5F6368]">
              Explore real openings ingested directly from company Greenhouse, Lever, and Ashby
              boards—with transparent skill extraction, city-hub demand, and verified timestamps.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/jobs"
              className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
            >
              Browse All Jobs
            </Link>
            <Link
              href="/companies"
              className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-6 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
            >
              Explore Companies
            </Link>
          </div>
        </div>
      </section>

      {/* M3 KPI Cards */}
      <section
        aria-label="Market metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
            Active ATS Jobs
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-[#202124]">
            {stats.totalActiveJobs.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-[#5F6368]">
            {stats.jobsWithSalary.toLocaleString("en-IN")} with disclosed salary
          </p>
        </div>

        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
            India IT Roles
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-[#1A73E8]">
            {stats.indiaJobs.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs">
            <Link href="/jobs?country=India" className="text-[#1A73E8] hover:underline">
              View India openings →
            </Link>
          </p>
        </div>

        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
            Remote / Hybrid
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-[#202124]">
            {stats.remoteJobs.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-[#5F6368]">
            {stats.hybridJobs.toLocaleString("en-IN")} hybrid ·{" "}
            {stats.onsiteJobs.toLocaleString("en-IN")} onsite
          </p>
        </div>

        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-[#5F6368]">
            Verified ATS Boards
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-[#202124]">
            {stats.verifiedBoardsCount}
          </p>
          <p className="mt-1 text-xs text-[#5F6368]">
            {stats.lastSyncedAt
              ? formatRelativeFreshness(stats.lastSyncedAt)
              : "Awaiting first ingestion run"}
          </p>
        </div>
      </section>

      {/* Hubs, Skills & Top Hiring Companies */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#202124]">Top Indian Tech Hubs</h2>
          {stats.topCities.length === 0 ? (
            <p className="mt-3 text-xs text-[#5F6368]">No city-level India roles ingested yet.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {stats.topCities.map((item) => (
                <Link
                  key={item.city}
                  href={`/jobs?country=India&location=${encodeURIComponent(item.city)}`}
                  className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-1 text-xs font-medium text-[#1967D2] transition-colors hover:bg-[#D2E3FC]"
                >
                  {item.city} ({item.count})
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#202124]">Top Demanded Skills</h2>
          {stats.topSkills.length === 0 ? (
            <p className="mt-3 text-xs text-[#5F6368]">No skills extracted yet.</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {stats.topSkills.map((item) => (
                <Link
                  key={item.skill}
                  href={`/jobs?skill=${encodeURIComponent(item.skill)}`}
                  className="inline-flex items-center rounded-full border border-[#DADCE0] bg-[#F8F9FA] px-3 py-1 text-xs font-medium text-[#202124] transition-colors hover:border-[#1A73E8] hover:text-[#1A73E8]"
                >
                  {item.skill} ({item.count})
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DADCE0] bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#202124]">Active Hiring Companies</h2>
            <Link href="/companies" className="text-xs font-medium text-[#1A73E8] hover:underline">
              View all
            </Link>
          </div>
          {stats.topCompanies.length === 0 ? (
            <p className="mt-3 text-xs text-[#5F6368]">No active companies ingested yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {stats.topCompanies.slice(0, 6).map((company) => (
                <li key={company.slug} className="flex items-center justify-between text-xs">
                  <Link
                    href={`/companies/${company.slug}`}
                    className="font-medium text-[#202124] hover:text-[#1A73E8]"
                  >
                    {company.name}
                  </Link>
                  <span className="rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[#5F6368]">
                    {company.activeJobs} jobs
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Latest Verified Jobs */}
      <section aria-label="Latest openings" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#202124]">Latest Verified Openings</h2>
            <p className="text-xs text-[#5F6368]">
              Most recently published roles across verified ATS boards
            </p>
          </div>
          <Link
            href="/jobs"
            className="rounded-full border border-[#DADCE0] bg-white px-4 py-1.5 text-xs font-medium text-[#1A73E8] transition-colors hover:bg-[#E8F0FE]"
          >
            All {stats.totalActiveJobs.toLocaleString("en-IN")} jobs →
          </Link>
        </div>

        {stats.totalActiveJobs === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
            <h3 className="text-base font-semibold text-[#202124]">No active jobs ingested yet</h3>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[#5F6368]">
              JobPulse never displays fabricated listings. Seed the verified ATS boards and run the
              live ingestion pipeline to populate real jobs from Greenhouse, Lever, and Ashby.
            </p>
            <pre className="mx-auto mt-4 inline-block rounded-xl bg-[#F1F3F4] px-4 py-2 font-mono text-xs text-[#202124]">
              npx tsx prisma/seed-sources.ts &amp;&amp; npm run ingest
            </pre>
          </div>
        ) : (
          <div className="space-y-3">
            {recentJobs.jobs.map((job) => (
              <JobCard key={job.id} job={job} matchSummary={matchBadges[job.id]} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-8">
            <KpiGridSkeleton />
            <JobsListSkeleton />
          </div>
        }
      >
        <DashboardOverview />
      </Suspense>
    </main>
  );
}
