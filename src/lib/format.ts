import type { PublicJobItem } from "@/lib/jobs-query";

/** Format a verified timestamp as a concise relative freshness string. */
export function formatRelativeFreshness(isoDate: string | null, now = new Date()): string {
  if (!isoDate) return "Pending verification";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Pending verification";

  const diffMs = Math.max(0, now.getTime() - parsed.getTime());
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "Verified just now";
  if (diffMins < 60) return `Verified ${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `Verified ${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `Verified ${diffDays}d ago`;
}

/** Format a posting timestamp as a compact relative string (e.g. `2d ago`, `6h ago`). */
export function formatRelativePosted(isoDate: string | null, now = new Date()): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;

  const diffMs = Math.max(0, now.getTime() - parsed.getTime());
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

/** Format an optional ISO date string cleanly without fabricating missing dates. */
export function formatPostedDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;

  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Format disclosed salary range when present; return null when absent. */
export function formatDisclosedSalary(job: {
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
}): string | null {
  if (job.salaryMin === null && job.salaryMax === null) {
    return null;
  }

  const currency = job.salaryCurrency ?? "";
  const fmt = (n: number) => n.toLocaleString("en-IN");

  const range =
    job.salaryMin !== null && job.salaryMax !== null
      ? `${fmt(job.salaryMin)} – ${fmt(job.salaryMax)}`
      : job.salaryMin !== null
        ? `From ${fmt(job.salaryMin)}`
        : `Up to ${fmt(job.salaryMax as number)}`;

  const interval = job.salaryInterval
    ? ` / ${job.salaryInterval.replace(/_/g, " ").toLowerCase()}`
    : "";

  return `${currency} ${range}${interval}`.trim();
}

/** Format disclosed salary compactly for job cards (e.g. `₹12–18 LPA` for annual INR). */
export function formatCompactDisclosedSalary(job: {
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
}): string | null {
  if (job.salaryMin === null && job.salaryMax === null) {
    return null;
  }

  const isAnnualInr =
    job.salaryCurrency?.toUpperCase() === "INR" &&
    (!job.salaryInterval ||
      job.salaryInterval.toUpperCase() === "YEAR" ||
      job.salaryInterval.toUpperCase() === "YEARLY" ||
      job.salaryInterval.toUpperCase() === "ANNUAL");

  if (isAnnualInr) {
    const min = job.salaryMin;
    const max = job.salaryMax;
    const toLpa = (val: number) => {
      const lpa = val / 100_000;
      return Number.isInteger(lpa) ? String(lpa) : lpa.toFixed(1).replace(/\.0$/, "");
    };
    if ((min === null || min >= 100_000) && (max === null || max >= 100_000)) {
      if (min !== null && max !== null) {
        return `₹${toLpa(min)}–${toLpa(max)} LPA`;
      }
      if (min !== null) return `From ₹${toLpa(min)} LPA`;
      if (max !== null) return `Up to ₹${toLpa(max)} LPA`;
    }
  }

  return formatDisclosedSalary(job);
}

/** Format experience requirement only when explicitly present in ATS data. */
export function formatExperienceRange(
  minYears: number | null,
  maxYears: number | null,
): string | null {
  if (minYears === null && maxYears === null) {
    return null;
  }
  if (minYears !== null && maxYears !== null) {
    return `${minYears}–${maxYears} yrs`;
  }
  if (minYears !== null) {
    return `${minYears}+ yrs`;
  }
  return `Up to ${maxYears} yrs`;
}

/** Format ATS provider enum into display label. */
export function formatProviderLabel(provider: string): string {
  switch (provider.toUpperCase()) {
    case "GREENHOUSE":
      return "Greenhouse";
    case "LEVER":
      return "Lever";
    case "ASHBY":
      return "Ashby";
    case "SMARTRECRUITERS":
      return "SmartRecruiters";
    case "WORKABLE":
      return "Workable";
    case "RECRUITEE":
      return "Recruitee";
    case "RIPPLING":
      return "Rippling";
    case "BREEZY":
      return "Breezy HR";
    case "PINPOINT":
      return "Pinpoint";
    default:
      return provider;
  }
}

/** Format work mode enum into clean M3 label. */
export function formatWorkModeLabel(workMode: string): string {
  switch (workMode.toUpperCase()) {
    case "REMOTE":
      return "Remote";
    case "HYBRID":
      return "Hybrid";
    case "ONSITE":
      return "Onsite";
    default:
      return "Work Mode N/A";
  }
}

/** Format employment type enum into clean label. */
export function formatEmploymentType(type: string): string {
  switch (type.toUpperCase()) {
    case "FULL_TIME":
      return "Full-time";
    case "PART_TIME":
      return "Part-time";
    case "CONTRACT":
      return "Contract";
    case "INTERNSHIP":
      return "Internship";
    case "FREELANCE":
      return "Freelance";
    default:
      return "Unspecified";
  }
}

/**
 * Determine external apply CTA URL and truthful label without inventing URLs.
 * Labels generic career pages explicitly as "Company Careers Page".
 */
export function resolveApplyAction(job: {
  applyUrl: string | null;
  jobUrl: string | null;
  companyCareersUrl?: string | null;
}): { url: string; label: "Apply" | "Company Careers Page" } | null {
  const specificUrl = job.applyUrl?.trim() || job.jobUrl?.trim();
  if (specificUrl) {
    return { url: specificUrl, label: "Apply" };
  }
  if (job.companyCareersUrl?.trim()) {
    return { url: job.companyCareersUrl.trim(), label: "Company Careers Page" };
  }
  return null;
}

export function formatJobLocation(job: Pick<PublicJobItem, "city" | "country" | "locationRaw">): string {
  if (job.city && job.country && job.country !== "Unknown") {
    return `${job.city}, ${job.country}`;
  }
  return job.locationRaw;
}
