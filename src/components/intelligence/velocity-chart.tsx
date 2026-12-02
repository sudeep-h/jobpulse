"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipContentProps } from "recharts";
import type { PostingVelocityPointDto } from "@/lib/intelligence/types";
import { ChartFrame, ChartTooltipCard } from "@/components/intelligence/chart-frame";

interface VelocityChartProps {
  velocity14d: PostingVelocityPointDto[];
}

interface VelocityChartRow extends PostingVelocityPointDto {
  label: string;
}

function formatDayLabel(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

function VelocityTooltip({
  active,
  payload,
}: TooltipContentProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload as VelocityChartRow | undefined;
  if (!point) return null;

  return (
    <ChartTooltipCard
      title={point.label}
      lines={[
        { label: "Opened", value: String(point.opened), dotColor: "#1A73E8" },
        { label: "Reposted", value: String(point.reposted), dotColor: "#F9AB00" },
        { label: "Closed", value: String(point.closed), dotColor: "#80868B" },
      ]}
    />
  );
}

export function VelocityChart({ velocity14d }: VelocityChartProps) {
  const [mode, setMode] = useState<"openings" | "pulse">("openings");

  const chartData: VelocityChartRow[] = velocity14d.map((point) => ({
    ...point,
    label: formatDayLabel(point.date),
  }));

  const totalOpened = velocity14d.reduce((sum, p) => sum + p.opened, 0);
  const totalReposted = velocity14d.reduce((sum, p) => sum + p.reposted, 0);
  const totalClosed = velocity14d.reduce((sum, p) => sum + p.closed, 0);

  return (
    <section
      aria-label="Job openings over time"
      className="flex h-full flex-col justify-between rounded-2xl border border-[#DADCE0] bg-white p-6"
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#202124]">
              Job Openings Over Time
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6368]">
              Ingestion velocity by posting window (14d UTC)
            </p>
          </div>

          <div
            role="group"
            aria-label="Velocity chart mode"
            className="inline-flex shrink-0 rounded-full border border-[#DADCE0] bg-[#F8F9FA] p-0.5 text-[11px] font-medium"
          >
            <button
              type="button"
              onClick={() => setMode("openings")}
              className={`rounded-full px-2.5 py-0.5 transition-colors ${
                mode === "openings"
                  ? "bg-white text-[#1A73E8] shadow-2xs"
                  : "text-[#5F6368] hover:text-[#202124]"
              }`}
            >
              Openings
            </button>
            <button
              type="button"
              onClick={() => setMode("pulse")}
              className={`rounded-full px-2.5 py-0.5 transition-colors ${
                mode === "pulse"
                  ? "bg-white text-[#1A73E8] shadow-2xs"
                  : "text-[#5F6368] hover:text-[#202124]"
              }`}
            >
              All Pulse
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5F6368]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#1A73E8]" />
            Opened ({totalOpened})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F9AB00]" />
            Reposted ({totalReposted})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#80868B]" />
            Closed ({totalClosed})
          </span>
        </div>
      </div>

      <div className="mt-4 flex-1">
        {chartData.length === 0 ? (
          <div className="flex h-[270px] items-center justify-center rounded-xl bg-[#F8F9FA] text-xs text-[#5F6368]">
            No velocity data available yet.
          </div>
        ) : (
          <ChartFrame heightClassName="h-[270px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 10, right: 8, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="jobPulseVelocityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1A73E8" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#1A73E8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E8EAED"
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={18}
                  tick={{ fontSize: 11, fill: "#5F6368" }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "#5F6368" }}
                />
                <Tooltip content={VelocityTooltip} />
                <Area
                  type="monotone"
                  dataKey="opened"
                  name="Opened"
                  stroke="#1A73E8"
                  strokeWidth={2.25}
                  fill="url(#jobPulseVelocityFill)"
                  activeDot={{ r: 4, fill: "#1A73E8", stroke: "#FFFFFF", strokeWidth: 2 }}
                />
                {mode === "pulse" && (
                  <>
                    <Area
                      type="monotone"
                      dataKey="reposted"
                      name="Reposted"
                      stroke="#F9AB00"
                      strokeWidth={1.75}
                      fillOpacity={0}
                      dot={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="closed"
                      name="Closed"
                      stroke="#80868B"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      fillOpacity={0}
                      dot={false}
                    />
                  </>
                )}
              </AreaChart>
            </ResponsiveContainer>
          </ChartFrame>
        )}
      </div>
    </section>
  );
}
