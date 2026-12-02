import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompanyPulseTable } from "@/components/intelligence/company-pulse-table";
import { DemandBreakdowns } from "@/components/intelligence/demand-breakdowns";
import { IntelligenceKpis } from "@/components/intelligence/intelligence-kpis";
import { DetailPageSkeleton, KpiGridSkeleton } from "@/components/ui/m3-skeletons";
import { getMarketIntelligence } from "@/lib/intelligence/service";

function formatSnapshotTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

async function DashboardOverview() {
  await connection();
  const data = await getMarketIntelligence();

  return (
    <div className="space-y-6">
      {/* Hero & Snapshot Banner */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-0.5 text-xs font-medium text-[#1967D2]">
                Verified Public ATS Telemetry
              </span>
              {data.generatedAt && (
                <span className="text-xs text-[#5F6368]">
                  Last snapshot synced {formatSnapshotTimestamp(data.generatedAt)}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
              India-First IT Job Market Intelligence
            </h1>
            <p className="text-sm leading-relaxed text-[#5F6368]">
              Live hiring telemetry, India tech-hub demand, 14-day ATS velocity, and
              longitudinal ghost-job signals computed directly from verified Greenhouse,
              Lever, and Ashby boards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/jobs"
              className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
            >
              Browse All Jobs
            </Link>
            <Link
              href="/jobs?freshness=6h"
              className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
            >
              Just Opened (&lt; 6h)
            </Link>
            <Link
              href="/companies"
              className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
            >
              Explore Companies
            </Link>
          </div>
        </div>
      </section>

      {data.kpis.totalOpenJobs === 0 ? (
        <section className="rounded-2xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
          <h2 className="text-base font-semibold text-[#202124]">
            No active ATS market data ingested yet
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-[#5F6368]">
            JobPulse never fabricates listings or intelligence metrics. Seed the verified ATS
            boards and run the live ingestion pipeline to populate real jobs and analytics.
          </p>
          <pre className="mx-auto mt-4 inline-block rounded-xl bg-[#F1F3F4] px-4 py-2 font-mono text-xs text-[#202124]">
            npx tsx prisma/seed-sources.ts &amp;&amp; npm run ingest
          </pre>
        </section>
      ) : (
        <>
          <IntelligenceKpis kpis={data.kpis} />

          <DemandBreakdowns
            topSkills={data.topSkills}
            topCities={data.topCities}
            workModeSplit={data.workModeSplit}
            experienceBands={data.experienceBands}
            salaryInsights={data.salaryInsights}
            disclosedSalaryCount={data.kpis.disclosedSalaryCount}
            velocity14d={data.velocity14d}
          />

          <CompanyPulseTable companies={data.companyVelocity} />
        </>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="space-y-6">
            <KpiGridSkeleton />
            <DetailPageSkeleton />
          </div>
        }
      >
        <DashboardOverview />
      </Suspense>
    </main>
  );
}
