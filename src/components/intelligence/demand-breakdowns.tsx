import Link from "next/link";
import type {
  CityDemandDto,
  ExperienceBandDto,
  SalaryInsightDto,
  SkillDemandDto,
  WorkModeSplitDto,
} from "@/lib/intelligence/types";

interface DemandBreakdownsProps {
  topSkills: SkillDemandDto[];
  topCities: CityDemandDto[];
  workModeSplit: WorkModeSplitDto[];
  experienceBands: ExperienceBandDto[];
  salaryInsights: SalaryInsightDto;
  disclosedSalaryCount: number;
}

const WORK_MODE_COLORS: Record<WorkModeSplitDto["workMode"], string> = {
  REMOTE: "bg-[#137333]",
  HYBRID: "bg-[#1A73E8]",
  ONSITE: "bg-[#F9AB00]",
  UNSPECIFIED: "bg-[#BDC1C6]",
};

export function DemandBreakdowns({
  topSkills,
  topCities,
  workModeSplit,
  experienceBands,
  salaryInsights,
  disclosedSalaryCount,
}: DemandBreakdownsProps) {
  const maxSkillCount = Math.max(1, ...topSkills.map((s) => s.openJobsCount));
  const maxCityCount = Math.max(1, ...topCities.map((c) => c.openJobsCount));
  const maxExpCount = Math.max(1, ...experienceBands.map((b) => b.count));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Top 15 In-Demand Skills */}
      <section
        aria-label="Top in-demand IT skills"
        className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-[#202124]">
            Top In-Demand Skills
          </h2>
          <p className="mt-0.5 text-xs text-[#5F6368]">
            Click any skill to filter matching active roles.
          </p>
        </div>

        {topSkills.length === 0 ? (
          <p className="text-sm text-[#5F6368]">No active skill demand data available yet.</p>
        ) : (
          <div className="space-y-2.5">
            {topSkills.map((skill) => {
              const barWidth = Math.round((skill.openJobsCount / maxSkillCount) * 100);
              return (
                <Link
                  key={skill.normalizedSkill}
                  href={`/jobs?skill=${encodeURIComponent(skill.skillName)}`}
                  className="group block space-y-1 rounded-xl px-2 py-1 transition-colors hover:bg-[#F8F9FA]"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#202124] group-hover:text-[#1A73E8]">
                      {skill.skillName}
                      {skill.category && (
                        <span className="ml-1.5 text-[11px] font-normal text-[#5F6368]">
                          · {skill.category}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-[#3C4043]">
                      {skill.openJobsCount} ({skill.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
                    <div
                      style={{ width: `${Math.max(4, barWidth)}%` }}
                      className="h-full rounded-full bg-[#1A73E8] transition-all"
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* India City Demand + Work-Mode Split */}
      <div className="space-y-6">
        <section
          aria-label="City demand distribution"
          className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#202124]">
              City &amp; Hub Demand
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Click any hub to open live roles in that location.
            </p>
          </div>

          {topCities.length === 0 ? (
            <p className="text-sm text-[#5F6368]">No active location data available yet.</p>
          ) : (
            <div className="space-y-2.5">
              {topCities.map((city) => {
                const barWidth = Math.round((city.openJobsCount / maxCityCount) * 100);
                const href =
                  city.location === "Remote"
                    ? "/jobs?workMode=REMOTE"
                    : `/jobs?location=${encodeURIComponent(city.location)}`;
                return (
                  <Link
                    key={city.location}
                    href={href}
                    className="group block space-y-1 rounded-xl px-2 py-1 transition-colors hover:bg-[#F8F9FA]"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#202124] group-hover:text-[#1A73E8]">
                        {city.location}
                      </span>
                      <span className="font-semibold text-[#3C4043]">
                        {city.openJobsCount} ({city.sharePercent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
                      <div
                        style={{ width: `${Math.max(4, barWidth)}%` }}
                        className="h-full rounded-full bg-[#1967D2] transition-all"
                      />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Work-mode distribution"
          className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#202124]">Work-Mode Split</h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Distribution across Remote, Hybrid, Onsite, and unspecified ATS postings.
            </p>
          </div>

          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
            {workModeSplit
              .filter((segment) => segment.count > 0)
              .map((segment) => (
                <div
                  key={segment.workMode}
                  title={`${segment.label}: ${segment.count} (${segment.percent}%)`}
                  style={{ width: `${segment.percent}%` }}
                  className={WORK_MODE_COLORS[segment.workMode]}
                />
              ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            {workModeSplit.map((segment) => (
              <div
                key={segment.workMode}
                className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${WORK_MODE_COLORS[segment.workMode]}`}
                  />
                  <span className="font-medium text-[#5F6368]">{segment.label}</span>
                </div>
                <p className="mt-1 font-semibold text-[#202124]">
                  {segment.count} ({segment.percent}%)
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Experience Bands */}
      <section
        aria-label="Experience level distribution"
        className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-[#202124]">
            Experience Bands
          </h2>
          <p className="mt-0.5 text-xs text-[#5F6368]">
            Breakdown of extracted experience requirements across active postings.
          </p>
        </div>

        <div className="space-y-3">
          {experienceBands.map((band) => {
            const width = Math.round((band.count / maxExpCount) * 100);
            const href =
              band.band === "unspecified"
                ? "/jobs"
                : `/jobs?experience=${encodeURIComponent(band.band)}`;
            return (
              <Link
                key={band.band}
                href={href}
                className="group block space-y-1 rounded-xl px-2 py-1 transition-colors hover:bg-[#F8F9FA]"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#202124] group-hover:text-[#1A73E8]">
                    {band.label}
                  </span>
                  <span className="font-semibold text-[#3C4043]">
                    {band.count} ({band.percent}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F3F4]">
                  <div
                    style={{ width: band.count > 0 ? `${Math.max(4, width)}%` : "0%" }}
                    className="h-full rounded-full bg-[#137333]"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Disclosed Compensation Insights */}
      <section
        aria-label="Disclosed compensation insights"
        className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#202124]">
              Disclosed Compensation (INR LPA)
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Calculated strictly from ATS postings that explicitly disclose INR salary bands.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] font-medium text-[#5F6368]">
            n = {salaryInsights.overall?.sampleSize ?? 0} INR
          </span>
        </div>

        {!salaryInsights.overall ? (
          <div className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-4 text-xs leading-relaxed text-[#5F6368]">
            {disclosedSalaryCount > 0
              ? `${disclosedSalaryCount} open roles disclose non-INR compensation; no INR LPA bands are currently present on active boards.`
              : "Active ATS boards currently omit structured INR salary bands. JobPulse never fabricates salary estimates when employers do not disclose them."}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-3">
                <p className="text-[11px] font-medium text-[#5F6368]">Min Disclosed</p>
                <p className="mt-1 text-lg font-semibold text-[#202124]">
                  ₹{salaryInsights.overall.minLpa} LPA
                </p>
              </div>
              <div className="rounded-xl border border-[#CEEAD6] bg-[#E6F4EA] p-3">
                <p className="text-[11px] font-medium text-[#137333]">Median</p>
                <p className="mt-1 text-lg font-semibold text-[#137333]">
                  ₹{salaryInsights.overall.medianLpa} LPA
                </p>
              </div>
              <div className="rounded-xl border border-[#DADCE0] bg-[#F8F9FA] p-3">
                <p className="text-[11px] font-medium text-[#5F6368]">Max Disclosed</p>
                <p className="mt-1 text-lg font-semibold text-[#202124]">
                  ₹{salaryInsights.overall.maxLpa} LPA
                </p>
              </div>
            </div>

            {salaryInsights.byExperienceBand.length > 0 && (
              <div className="space-y-2">
                {salaryInsights.byExperienceBand.map((band) => (
                  <div
                    key={band.band}
                    className="flex items-center justify-between rounded-xl border border-[#F1F3F4] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[#202124]">
                      {band.label}{" "}
                      <span className="text-[11px] text-[#5F6368]">(n={band.sampleSize})</span>
                    </span>
                    <span className="font-semibold text-[#3C4043]">
                      ₹{band.minLpa} – ₹{band.maxLpa} LPA (med ₹{band.medianLpa})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
