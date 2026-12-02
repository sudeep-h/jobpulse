import type { ApplicationStatsDto } from "@/lib/applications/types";

interface ApplicationStatsProps {
  stats: ApplicationStatsDto;
}

export function ApplicationStats({ stats }: ApplicationStatsProps) {
  const cards = [
    {
      label: "Total Tracked",
      value: String(stats.total),
      hint: `${stats.byStage.SAVED} saved · ${stats.byStage.APPLIED} applied`,
      accentClass: "text-[#202124]",
    },
    {
      label: "Active Pipeline",
      value: String(stats.activeCount),
      hint: `${stats.byStage.SCREENING} screening · ${stats.byStage.INTERVIEW} interview`,
      accentClass: "text-[#1A73E8]",
    },
    {
      label: "Upcoming Interviews",
      value: String(stats.upcomingInterviewsCount),
      hint: `${stats.byStage.OFFER} offer${stats.byStage.OFFER === 1 ? "" : "s"} in progress`,
      accentClass: "text-[#7627BB]",
    },
    {
      label: "Follow-ups Due",
      value: String(stats.overdueFollowUpsCount),
      hint: stats.overdueFollowUpsCount > 0 ? "Needs follow-up" : "All caught up",
      accentClass: stats.overdueFollowUpsCount > 0 ? "text-[#B06000]" : "text-[#137333]",
    },
    {
      label: "Response Rate",
      value: `${stats.responseRatePercent}%`,
      hint: "Reached Screening+ stage",
      accentClass: "text-[#137333]",
    },
  ];

  return (
    <section
      aria-label="Application pipeline statistics"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
    >
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-2xl border border-[#DADCE0] bg-white p-4 sm:p-5"
        >
          <p className="text-xs font-medium text-[#5F6368]">{card.label}</p>
          <p className={`mt-2 text-2xl font-semibold tracking-tight ${card.accentClass}`}>
            {card.value}
          </p>
          <p className="mt-1 text-[11px] text-[#5F6368]">{card.hint}</p>
        </div>
      ))}
    </section>
  );
}
