import Link from "next/link";
import type {
  CompanyHealthStatus,
  CompanyVelocityDto,
} from "@/lib/intelligence/types";

interface CompanyPulseTableProps {
  companies: CompanyVelocityDto[];
}

const HEALTH_BADGES: Record<
  CompanyHealthStatus,
  { label: string; className: string }
> = {
  surging: {
    label: "Surging",
    className: "bg-[#E6F4EA] text-[#137333]",
  },
  active: {
    label: "Active",
    className: "bg-[#E8F0FE] text-[#1967D2]",
  },
  cooling: {
    label: "Cooling",
    className: "bg-[#FEF7E0] text-[#B06000]",
  },
  high_repost: {
    label: "High Repost Risk",
    className: "bg-[#FCE8E6] text-[#C5221F]",
  },
};

export function CompanyPulseTable({ companies }: CompanyPulseTableProps) {
  return (
    <section
      aria-label="Company hiring pulse leaderboard"
      className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#202124]">
            Company Hiring Pulse Leaderboard
          </h2>
          <p className="mt-0.5 text-xs text-[#5F6368]">
            Open roles, active India openings, 14-day net hiring velocity, and repost health
            across top companies.
          </p>
        </div>
        <Link href="/companies" className="text-xs font-medium text-[#1A73E8] hover:underline">
          View All Companies →
        </Link>
      </div>

      {companies.length === 0 ? (
        <p className="text-sm text-[#5F6368]">No active company hiring telemetry yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DADCE0] text-[11px] font-semibold uppercase tracking-wider text-[#5F6368]">
                <th className="py-3 pr-4">Company</th>
                <th className="py-3 px-3 text-right">Open Roles</th>
                <th className="py-3 px-3 text-right">India Roles</th>
                <th className="py-3 px-3 text-right">14d Net Velocity</th>
                <th className="py-3 px-3 text-right">Ghost-Risk Roles</th>
                <th className="py-3 pl-3 text-right">Health</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F4]">
              {companies.map((company) => {
                const health = HEALTH_BADGES[company.healthStatus];
                const indiaCount = company.indiaJobsCount ?? 0;
                const indiaSharePct =
                  company.openJobsCount > 0
                    ? Math.round((indiaCount / company.openJobsCount) * 100)
                    : 0;
                const netLabel =
                  company.netVelocity14d > 0
                    ? `+${company.netVelocity14d}`
                    : String(company.netVelocity14d);
                const netClass =
                  company.netVelocity14d > 0
                    ? "bg-[#E6F4EA] text-[#137333]"
                    : company.netVelocity14d < 0
                      ? "bg-[#FEF7E0] text-[#B06000]"
                      : "bg-[#F1F3F4] text-[#5F6368]";

                return (
                  <tr key={company.slug} className="hover:bg-[#F8F9FA]">
                    <td className="py-3 pr-4 font-semibold text-[#202124]">
                      <Link
                        href={`/companies/${company.slug}`}
                        className="hover:text-[#1A73E8] hover:underline"
                      >
                        {company.name}
                      </Link>
                    </td>
                    <td className="py-3 px-3 text-right font-medium text-[#202124]">
                      {company.openJobsCount}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {indiaCount > 0 ? (
                        <Link
                          href={`/jobs?company=${encodeURIComponent(company.slug)}&country=India`}
                          className="font-medium text-[#1A73E8] hover:underline"
                        >
                          {indiaCount}{" "}
                          <span className="text-[11px] font-normal text-[#5F6368]">
                            ({indiaSharePct}%)
                          </span>
                        </Link>
                      ) : (
                        <span className="text-[#80868B]">0</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span
                        title={`+${company.opened14d} opened / -${company.closed14d} closed in 14d`}
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${netClass}`}
                      >
                        {netLabel}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right text-[#5F6368]">
                      {company.ghostRiskJobsCount}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${health.className}`}
                      >
                        {health.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
