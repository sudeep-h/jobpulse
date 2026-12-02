import type { JobPulseDto } from "@/lib/intelligence/types";

interface JobPulseBadgeProps {
  pulse: JobPulseDto;
  className?: string;
}

function getPulseStyle(pulse: JobPulseDto): string {
  if (pulse.ghostRisk === "likely_ghost") {
    return "bg-[#FCE8E6] text-[#C5221F]";
  }
  if (pulse.ghostRisk === "stale_watch") {
    return "bg-[#FEF7E0] text-[#B06000]";
  }
  if (pulse.freshness === "just_opened") {
    return "bg-[#E6F4EA] text-[#137333]";
  }
  if (pulse.freshness === "fresh") {
    return "bg-[#E8F0FE] text-[#1967D2]";
  }
  return "bg-[#F1F3F4] text-[#5F6368]";
}

/**
 * Material Design 3 tonal pill showing deterministic ATS freshness and ghost-risk signals.
 */
export function JobPulseBadge({ pulse, className = "" }: JobPulseBadgeProps) {
  return (
    <span
      title={pulse.tooltip}
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getPulseStyle(
        pulse,
      )} ${className}`.trim()}
    >
      {pulse.badgeLabel}
    </span>
  );
}
