"use client";

import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";

const emptySubscribe = () => () => {};

/**
 * React 19 hydration-safe client mount check without setState-in-effect,
 * preventing Recharts ResponsiveContainer initial -1x-1 SSR warnings.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

interface ChartFrameProps {
  heightClassName?: string;
  children: ReactNode;
}

export function ChartFrame({
  heightClassName = "h-[280px]",
  children,
}: ChartFrameProps) {
  const isClient = useIsClient();

  if (!isClient) {
    return (
      <div
        className={`${heightClassName} w-full animate-pulse rounded-xl bg-[#F8F9FA]`}
        aria-hidden="true"
      />
    );
  }

  return <div className={`${heightClassName} w-full min-w-0`}>{children}</div>;
}

interface TooltipLine {
  label: string;
  value: string;
  dotColor?: string;
}

export function ChartTooltipCard({
  title,
  lines,
  hint,
}: {
  title: string;
  lines: TooltipLine[];
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-[#DADCE0] bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-[#202124]">{title}</p>
      <div className="mt-1 space-y-0.5">
        {lines.map((line) => (
          <div key={line.label} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[#5F6368]">
              {line.dotColor && (
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: line.dotColor }}
                />
              )}
              {line.label}
            </span>
            <span className="font-semibold text-[#202124]">{line.value}</span>
          </div>
        ))}
      </div>
      {hint && <p className="mt-1.5 text-[10px] text-[#1A73E8]">{hint}</p>}
    </div>
  );
}
