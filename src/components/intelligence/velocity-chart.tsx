import type { PostingVelocityPointDto } from "@/lib/intelligence/types";

interface VelocityChartProps {
  velocity14d: PostingVelocityPointDto[];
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

export function VelocityChart({ velocity14d }: VelocityChartProps) {
  const maxDaily = Math.max(
    1,
    ...velocity14d.map((point) => Math.max(point.opened + point.reposted, point.closed)),
  );
  const totalOpened = velocity14d.reduce((sum, p) => sum + p.opened, 0);
  const totalClosed = velocity14d.reduce((sum, p) => sum + p.closed, 0);
  const totalReposted = velocity14d.reduce((sum, p) => sum + p.reposted, 0);

  return (
    <section
      aria-label="14-Day Hiring Velocity and ATS Pulse"
      className="rounded-2xl border border-[#DADCE0] bg-white p-6 space-y-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-[#202124]">
            14-Day Hiring Velocity &amp; ATS Pulse
          </h2>
          <p className="mt-0.5 text-xs text-[#5F6368]">
            Daily roles opened, closed, and reposted across verified company ATS feeds (UTC).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[#3C4043]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#1A73E8]" />
            Opened ({totalOpened})
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#3C4043]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#F9AB00]" />
            Reposted ({totalReposted})
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#3C4043]">
            <span className="h-2.5 w-2.5 rounded-xs bg-[#DADCE0]" />
            Closed ({totalClosed})
          </span>
        </div>
      </div>

      <div className="grid grid-cols-14 items-end gap-1.5 sm:gap-2 pt-2">
        {velocity14d.map((point) => {
          const openedTotal = point.opened + point.reposted;
          const openedHeightPct = Math.round((openedTotal / maxDaily) * 100);
          const closedHeightPct = Math.round((point.closed / maxDaily) * 100);
          const repostRatio =
            openedTotal > 0 ? Math.round((point.reposted / openedTotal) * 100) : 0;
          const label = formatDayLabel(point.date);
          const tooltip = `${label}: ${point.opened} opened, ${point.reposted} reposted, ${point.closed} closed`;

          return (
            <div
              key={point.date}
              title={tooltip}
              className="group flex flex-col items-center gap-2"
            >
              <div className="flex h-36 w-full items-end justify-center gap-0.5 sm:gap-1 rounded-lg bg-[#F8F9FA] px-0.5 py-1">
                <div
                  className="relative flex w-1/2 max-w-[14px] flex-col justify-end overflow-hidden rounded-t-sm bg-[#1A73E8] transition-all group-hover:opacity-90"
                  style={{
                    height: openedTotal > 0 ? `${Math.max(8, openedHeightPct)}%` : "2px",
                    opacity: openedTotal > 0 ? 1 : 0.2,
                  }}
                >
                  {point.reposted > 0 && (
                    <div
                      className="w-full bg-[#F9AB00]"
                      style={{ height: `${repostRatio}%` }}
                    />
                  )}
                </div>

                <div
                  className="w-1/2 max-w-[14px] rounded-t-sm bg-[#BDC1C6] transition-all group-hover:bg-[#80868B]"
                  style={{
                    height: point.closed > 0 ? `${Math.max(8, closedHeightPct)}%` : "2px",
                    opacity: point.closed > 0 ? 1 : 0.25,
                  }}
                />
              </div>

              <span className="text-[10px] font-medium text-[#5F6368] whitespace-nowrap">
                {label.split(" ")[0]}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
