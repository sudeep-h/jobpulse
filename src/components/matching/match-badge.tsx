import type { MatchTier } from "@/lib/matching/types";

interface MatchBadgeProps {
  score: number;
  tier: MatchTier;
  className?: string;
}

const TIER_STYLES: Record<MatchTier, string> = {
  strong: "bg-[#E6F4EA] text-[#137333]",
  good: "bg-[#E8F0FE] text-[#1A73E8]",
  stretch: "bg-[#FEF7E0] text-[#B06000]",
  low: "bg-[#F1F3F4] text-[#5F6368]",
};

export const TIER_LABELS: Record<MatchTier, string> = {
  strong: "Strong Match",
  good: "Good Match",
  stretch: "Stretch Fit",
  low: "Low Match",
};

/**
 * Material Design 3 tonal pill displaying a deterministic resume-to-job match percentage.
 */
export function MatchBadge({ score, tier, className = "" }: MatchBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${TIER_STYLES[tier]} ${className}`.trim()}
    >
      {score}% Match
    </span>
  );
}
