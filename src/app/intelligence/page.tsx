import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CompanyPulseTable } from "@/components/intelligence/company-pulse-table";
import { DemandBreakdowns } from "@/components/intelligence/demand-breakdowns";
import { IntelligenceKpis } from "@/components/intelligence/intelligence-kpis";
import { VelocityChart } from "@/components/intelligence/velocity-chart";
import { DetailPageSkeleton } from "@/components/ui/m3-skeletons";
import { getMarketIntelligence } from "@/lib/intelligence/service";

export const metadata: Metadata = {
  title: "India IT Market Intelligence",
  description:
    "Live India IT hiring intelligence, 14-day ATS velocity, top in-demand skills, city hubs, disclosed compensation, and ghost-job radar.",
};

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

async function IntelligenceContent() {
  await connection();
  const data = await getMarketIntelligence();

  return (
    <div className="space-y-6">
      {/* Header & Last-Synced Banner */}
      <section className="rounded-2xl border border-[#DADCE0] bg-white p-6 sm:p-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#E8F0FE] px-3 py-0.5 text-xs font-medium text-[#1967D2]">
                Public ATS Telemetry
              </span>
              <span className="text-xs text-[#5F6368]">
                Last snapshot synced {formatSnapshotTimestamp(data.generatedAt)}
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#202124] sm:text-3xl">
              India IT Market Intelligence &amp; Ghost-Job Radar
            </h1>
            <p className="max-w-3xl text-sm text-[#5F6368]">
              Real-time skill demand, city hiring hubs, 14-day ATS posting velocity, and
              longitudinal repost signals computed directly from verified company career boards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/jobs?freshness=6h"
              className="inline-flex items-center justify-center rounded-full bg-[#1A73E8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-[#1557B0]"
            >
              Browse Just Opened (&lt; 6h)
            </Link>
            <Link
              href="/jobs?hideGhostRisk=true"
              className="inline-flex items-center justify-center rounded-full border border-[#DADCE0] bg-white px-4 py-2.5 text-sm font-medium text-[#202124] transition-colors hover:bg-[#F1F3F4]"
            >
              Healthy Roles Only
            </Link>
          </div>
        </div>
      </section>

      <IntelligenceKpis kpis={data.kpis} />

      <VelocityChart velocity14d={data.velocity14d} />

      <DemandBreakdowns
        topSkills={data.topSkills}
        topCities={data.topCities}
        workModeSplit={data.workModeSplit}
        experienceBands={data.experienceBands}
        salaryInsights={data.salaryInsights}
        disclosedSalaryCount={data.kpis.disclosedSalaryCount}
      />

      <CompanyPulseTable companies={data.companyVelocity} />
    </div>
  );
}

export default function IntelligencePage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Suspense fallback={<DetailPageSkeleton />}>
        <IntelligenceContent />
      </Suspense>
    </main>
  );
}
