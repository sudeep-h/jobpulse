import Image from "next/image";

export type BrandLogoSize = "sm" | "md" | "lg";

export interface BrandLogoProps {
  /** Visual size preset for the icon and wordmark. Defaults to "md". */
  size?: BrandLogoSize;
  /** Render only the icon mark for compact mobile or auth headers. */
  iconOnly?: boolean;
  /** Optional extra classes on the outer container. */
  className?: string;
}

const SIZE_CONFIG: Record<
  BrandLogoSize,
  { iconPx: number; imageClass: string; textClass: string; gapClass: string }
> = {
  sm: {
    iconPx: 24,
    imageClass: "h-6 w-6 rounded-lg object-contain",
    textClass: "text-base",
    gapClass: "gap-2",
  },
  md: {
    iconPx: 32,
    imageClass: "h-8 w-8 rounded-lg object-contain",
    textClass: "text-lg",
    gapClass: "gap-2.5",
  },
  lg: {
    iconPx: 40,
    imageClass: "h-10 w-10 rounded-lg object-contain",
    textClass: "text-xl",
    gapClass: "gap-3",
  },
};

/**
 * JobPulse brand mark pairing the PNG icon with the two-tone wordmark.
 */
export function BrandLogo({
  size = "md",
  iconOnly = false,
  className = "",
}: BrandLogoProps) {
  const { iconPx, imageClass, textClass, gapClass } = SIZE_CONFIG[size];

  return (
    <span className={`inline-flex items-center ${gapClass} ${className}`.trim()}>
      <Image
        src="/jobpulse-icon.png"
        alt="JobPulse"
        width={iconPx}
        height={iconPx}
        className={imageClass}
        priority
      />
      {!iconOnly && (
        <span className={`${textClass} font-semibold tracking-tight leading-none`}>
          <span className="text-[#202124]">Job</span>
          <span className="text-[#1A73E8]">Pulse</span>
        </span>
      )}
    </span>
  );
}
