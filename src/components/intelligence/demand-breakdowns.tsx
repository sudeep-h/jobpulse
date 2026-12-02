"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipContentProps } from "recharts";
import type {
  CityDemandDto,
  ExperienceBandDto,
  PostingVelocityPointDto,
  SalaryInsightDto,
  SkillDemandDto,
  WorkModeSplitDto,
} from "@/lib/intelligence/types";
import { ChartFrame, ChartTooltipCard } from "@/components/intelligence/chart-frame";
import { VelocityChart } from "@/components/intelligence/velocity-chart";

interface DemandBreakdownsProps {
  topSkills: SkillDemandDto[];
  topCities: CityDemandDto[];
  workModeSplit: WorkModeSplitDto[];
  experienceBands: ExperienceBandDto[];
  salaryInsights: SalaryInsightDto;
  disclosedSalaryCount: number;
  velocity14d: PostingVelocityPointDto[];
}

const WORK_MODE_DOT_COLORS: Record<WorkModeSplitDto["workMode"], string> = {
  REMOTE: "bg-[#1E8E3E]",
  HYBRID: "bg-[#1A73E8]",
  ONSITE: "bg-[#F9AB00]",
  UNSPECIFIED: "bg-[#BDC1C6]",
};

const EXPERIENCE_SHORT_LABELS: Record<ExperienceBandDto["band"], string> = {
  "0-2": "0–2 yrs",
  "2-5": "2–5 yrs",
  "5-8": "5–8 yrs",
  "8+": "8+ yrs",
  unspecified: "Unlisted",
};

const EXPERIENCE_BAR_COLORS: Record<ExperienceBandDto["band"], string> = {
  "0-2": "#93C5FD",
  "2-5": "#60A5FA",
  "5-8": "#1A73E8",
  "8+": "#174EA6",
  unspecified: "#CBD5E1",
};

function SkillTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload as SkillDemandDto | undefined;
  if (!item) return null;

  return (
    <ChartTooltipCard
      title={item.skillName}
      lines={[
        {
          label: "Active openings",
          value: `${item.openJobsCount} (${item.sharePercent}%)`,
          dotColor: "#1A73E8",
        },
        ...(item.category
          ? [{ label: "Category", value: item.category }]
          : []),
      ]}
      hint="Click bar to browse matching roles"
    />
  );
}

function CityTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload as CityDemandDto | undefined;
  if (!item) return null;

  return (
    <ChartTooltipCard
      title={item.location}
      lines={[
        {
          label: "Active openings",
          value: `${item.openJobsCount} (${item.sharePercent}%)`,
          dotColor: "#2563EB",
        },
      ]}
      hint="Click bar to filter jobs by location"
    />
  );
}

function ExperienceTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload as (ExperienceBandDto & { shortLabel: string }) | undefined;
  if (!item) return null;

  return (
    <ChartTooltipCard
      title={item.label}
      lines={[
        {
          label: "Open roles",
          value: `${item.count} (${item.percent}%)`,
          dotColor: EXPERIENCE_BAR_COLORS[item.band],
        },
      ]}
      hint={item.band === "unspecified" ? undefined : "Click bar to filter this band"}
    />
  );
}

export function DemandBreakdowns({
  topSkills,
  topCities,
  workModeSplit,
  experienceBands,
  salaryInsights,
  disclosedSalaryCount,
  velocity14d,
}: DemandBreakdownsProps) {
  const router = useRouter();

  const displayedSkills = topSkills.slice(0, 10);
  const displayedCities = topCities.slice(0, 8);
  const displayedExperience = experienceBands
    .filter((b) => b.band !== "unspecified" || b.count > 0)
    .map((b) => ({
      ...b,
      shortLabel: EXPERIENCE_SHORT_LABELS[b.band],
    }));

  const primaryWorkModes = workModeSplit.filter(
    (segment) => segment.workMode !== "UNSPECIFIED",
  );
  const unspecifiedWorkMode = workModeSplit.find(
    (segment) => segment.workMode === "UNSPECIFIED",
  );

  return (
    <div className="space-y-6">
      {/* Row 1: Most Demanded Technologies + Top Hiring Locations in India */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section
          aria-label="Most demanded technologies"
          className="rounded-2xl border border-[#DADCE0] bg-white p-6"
        >
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#202124]">
              Most Demanded Technologies
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Required skill frequency across active ATS openings (click a bar to filter)
            </p>
          </div>

          {displayedSkills.length === 0 ? (
            <div className="flex h-[290px] items-center justify-center rounded-xl bg-[#F8F9FA] text-sm text-[#5F6368]">
              No active skill demand data available yet.
            </div>
          ) : (
            <ChartFrame heightClassName="h-[290px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={displayedSkills}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="#E8EAED"
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#5F6368" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="skillName"
                    width={102}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#3C4043", fontWeight: 500 }}
                  />
                  <Tooltip
                    cursor={{ fill: "#F1F3F4" }}
                    content={SkillTooltip}
                  />
                  <Bar
                    dataKey="openJobsCount"
                    radius={[0, 4, 4, 0]}
                    barSize={18}
                  >
                    {displayedSkills.map((skill) => (
                      <Cell
                        key={skill.normalizedSkill}
                        fill="#1A73E8"
                        className="cursor-pointer transition-opacity hover:opacity-85"
                        onClick={() =>
                          router.push(
                            `/jobs?skill=${encodeURIComponent(skill.skillName)}`,
                          )
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
          )}
        </section>

        <section
          aria-label="Top hiring locations in India"
          className="rounded-2xl border border-[#DADCE0] bg-white p-6"
        >
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#202124]">
              Top Hiring Locations in India
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Active openings by city and remote availability (click a bar to filter)
            </p>
          </div>

          {displayedCities.length === 0 ? (
            <div className="flex h-[290px] items-center justify-center rounded-xl bg-[#F8F9FA] text-sm text-[#5F6368]">
              No active location data available yet.
            </div>
          ) : (
            <ChartFrame heightClassName="h-[290px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={displayedCities}
                  margin={{ top: 8, right: 12, left: -16, bottom: 6 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E8EAED"
                  />
                  <XAxis
                    dataKey="location"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    tick={{ fontSize: 11, fill: "#3C4043" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#5F6368" }}
                  />
                  <Tooltip
                    cursor={{ fill: "#F1F3F4" }}
                    content={CityTooltip}
                  />
                  <Bar
                    dataKey="openJobsCount"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                  >
                    {displayedCities.map((city) => {
                      const href =
                        city.location === "Remote"
                          ? "/jobs?country=India&workMode=REMOTE"
                          : `/jobs?country=India&location=${encodeURIComponent(city.location)}`;
                      return (
                        <Cell
                          key={city.location}
                          fill="#2563EB"
                          className="cursor-pointer transition-opacity hover:opacity-85"
                          onClick={() => router.push(href)}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
          )}
        </section>
      </div>

      {/* Row 2: 3-column Bento — (Work Mode + Salary Insights) | Experience-Level | Job Openings Over Time */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6">
          {/* Work Mode Distribution */}
          <section
            aria-label="Work mode distribution"
            className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[#202124]">
                Work Mode Distribution
              </h2>
              <p className="mt-0.5 text-xs text-[#5F6368]">
                Remote vs. Hybrid vs. Onsite split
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
                    className={WORK_MODE_DOT_COLORS[segment.workMode]}
                  />
                ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              {primaryWorkModes.map((segment) => (
                <Link
                  key={segment.workMode}
                  href={`/jobs?workMode=${encodeURIComponent(segment.workMode)}`}
                  className="rounded-xl border border-[#E8EAED] bg-[#F8F9FA] p-2.5 transition-colors hover:border-[#AECBFA] hover:bg-white"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${WORK_MODE_DOT_COLORS[segment.workMode]}`}
                    />
                    <span className="font-medium text-[#5F6368]">{segment.label}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#202124]">
                    {segment.count}{" "}
                    <span className="text-[11px] font-normal text-[#5F6368]">
                      ({segment.percent}%)
                    </span>
                  </p>
                </Link>
              ))}
            </div>

            {unspecifiedWorkMode && unspecifiedWorkMode.count > 0 && (
              <p className="text-[11px] text-[#5F6368]">
                + {unspecifiedWorkMode.count} roles ({unspecifiedWorkMode.percent}%) without a specified ATS work mode.
              </p>
            )}
          </section>

          {/* Salary Insights (INR LPA) */}
          <section
            aria-label="Salary insights in INR LPA"
            className="flex-1 rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#202124]">
                  Salary Insights (INR LPA)
                </h2>
                <p className="mt-0.5 text-xs text-[#5F6368]">
                  Calculated strictly from jobs with published compensation
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#F1F3F4] px-2.5 py-0.5 text-[11px] font-medium text-[#5F6368]">
                n = {salaryInsights.overall?.sampleSize ?? 0} disclosed
              </span>
            </div>

            {!salaryInsights.overall ? (
              <div className="rounded-xl border border-[#E8EAED] bg-[#F8F9FA] p-4 text-xs leading-relaxed text-[#5F6368]">
                {disclosedSalaryCount > 0
                  ? `${disclosedSalaryCount} open roles disclose non-INR compensation; no INR LPA bands are currently present on active boards.`
                  : "Active ATS boards currently omit structured INR salary bands. JobPulse never fabricates salary estimates when employers do not disclose them."}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#E8EAED] bg-[#F8F9FA] p-3">
                    <p className="text-[11px] font-medium text-[#5F6368]">
                      Avg Disclosed Range
                    </p>
                    <p className="mt-1 text-lg font-semibold text-[#202124]">
                      ₹{salaryInsights.overall.minLpa}–{salaryInsights.overall.maxLpa}L
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#5F6368]">
                      Median ₹{salaryInsights.overall.medianLpa}L
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#CEEAD6] bg-[#E6F4EA] p-3">
                    <p className="text-[11px] font-medium text-[#137333]">Top Band</p>
                    <p className="mt-1 text-lg font-semibold text-[#137333]">
                      Up to ₹{salaryInsights.overall.maxLpa}L
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#137333]/80">
                      Across {salaryInsights.overall.sampleSize} INR roles
                    </p>
                  </div>
                </div>

                {salaryInsights.byExperienceBand.length > 0 && (
                  <div className="space-y-1.5">
                    {salaryInsights.byExperienceBand.slice(0, 3).map((band) => (
                      <div
                        key={band.band}
                        className="flex items-center justify-between rounded-lg border border-[#F1F3F4] px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-medium text-[#3C4043]">
                          {EXPERIENCE_SHORT_LABELS[band.band as ExperienceBandDto["band"]] ?? band.label}{" "}
                          (n={band.sampleSize})
                        </span>
                        <span className="font-semibold text-[#202124]">
                          ₹{band.minLpa}–{band.maxLpa}L
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Experience-Level Distribution */}
        <section
          aria-label="Experience-level distribution"
          className="flex h-full flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-6"
        >
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#202124]">
              Experience-Level Distribution
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Demand across career stages
            </p>
          </div>

          {displayedExperience.every((b) => b.count === 0) ? (
            <div className="flex h-[270px] items-center justify-center rounded-xl bg-[#F8F9FA] text-xs text-[#5F6368]">
              No experience breakdown available yet.
            </div>
          ) : (
            <ChartFrame heightClassName="h-[290px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={displayedExperience}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E8EAED"
                  />
                  <XAxis
                    dataKey="shortLabel"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    tick={{ fontSize: 11, fill: "#3C4043" }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#5F6368" }}
                  />
                  <Tooltip
                    cursor={{ fill: "#F1F3F4" }}
                    content={ExperienceTooltip}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    {displayedExperience.map((band) => (
                      <Cell
                        key={band.band}
                        fill={EXPERIENCE_BAR_COLORS[band.band]}
                        className={
                          band.band === "unspecified"
                            ? ""
                            : "cursor-pointer transition-opacity hover:opacity-85"
                        }
                        onClick={() => {
                          if (band.band !== "unspecified") {
                            router.push(
                              `/jobs?experience=${encodeURIComponent(band.band)}`,
                            );
                          }
                        }}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
          )}
        </section>

        {/* Job Openings Over Time (14-day Area Chart) */}
        <VelocityChart velocity14d={velocity14d} />
      </div>
    </div>
  );
}
