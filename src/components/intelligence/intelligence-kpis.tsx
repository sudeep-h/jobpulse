import Link from "next/link";
import type { MarketKpiDto } from "@/lib/intelligence/types";

interface IntelligenceKpisProps {
  kpis: MarketKpiDto;
}

export function IntelligenceKpis({ kpis }: IntelligenceKpisProps) {
  const cards = [
    {
      label: "Live Open Roles",
      value: kpis.totalOpenJobs.toLocaleString("en-IN"),
      hint: `${kpis.justOpened6hCount} opened in last 6h`,
      accentClass: "text-[#202124]",
      href: "/jobs",
    },
    {
      label: "Opened Last 24h",
      value: kpis.opened24hCount.toLocaleString("en-IN"),
      hint: `${kpis.opened7dCount.toLocaleString("en-IN")} opened in 7 days`,
      accentClass: "text-[#137333]",
      href: "/jobs?freshness=24h",
    },
    {
      label: "Actively Hiring Companies",
      value: kpis.activeCompaniesCount.toLocaleString("en-IN"),
      hint: "Verified ATS career boards",
      accentClass: "text-[#1A73E8]",
      href: "/companies",
    },
    {
      label: "Remote + Hybrid %",
      value: `${kpis.remoteOrHybridPercent}%`,
      hint: "Flexible work-mode share",
      accentClass: "text-[#1967D2]",
      href: "/jobs?workMode=REMOTE",
    },
    {
      label: "Ghost / Stale Flagged",
      value: kpis.ghostRiskCount.toLocaleString("en-IN"),
      hint:
        kpis.medianSalaryLpa !== null
          ? `Median ${kpis.medianSalaryLpa} LPA (${kpis.disclosedSalaryCount} disclosed)`
          : `${kpis.disclosedSalaryCount} roles disclose salary`,
      accentClass: kpis.ghostRiskCount > 0 ? "text-[#B06000]" : "text-[#137333]",
      href: "/jobs?hideGhostRisk=true",
    },
  ];

  return (
    <section
      aria-label="Market intelligence key metrics"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
    >
      {cards.map((card) => (
        <Link
          key={card.label}
          href={card.href}
          className="rounded-2xl border border-[#DADCE0] bg-white p-4 sm:p-5 transition-colors hover:border-[#AECBFA]"
        >
          <p className="text-xs font-medium text-[#5F6368]">{card.label}</p>
          <p className={`mt-2 text-2xl font-semibold tracking-tight ${card.accentClass}`}>
            {card.value}
          </p>
          <p className="mt-1 text-[11px] text-[#5F6368]">{card.hint}</p>
        </Link>
      ))}
    </section>
  );
}
