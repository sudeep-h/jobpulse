import { htmlToPlainText } from "@/ingestion/html";
import { fetchJsonWithRetry } from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface AshbySecondaryLocation {
  location?: string | null;
}

interface AshbyCompensationComponent {
  compensationType?: string | null;
  interval?: string | null;
  currencyCode?: string | null;
  minValue?: number | null;
  maxValue?: number | null;
}

interface AshbyCompensation {
  summaryComponents?: AshbyCompensationComponent[];
}

interface AshbyJobPayload {
  id?: string;
  title?: string;
  department?: string | null;
  team?: string | null;
  employmentType?: string | null;
  location?: string | null;
  secondaryLocations?: AshbySecondaryLocation[] | null;
  publishedAt?: string | null;
  isListed?: boolean | null;
  isRemote?: boolean | null;
  workplaceType?: string | null;
  jobUrl?: string | null;
  applyUrl?: string | null;
  descriptionHtml?: string | null;
  descriptionPlain?: string | null;
  compensation?: AshbyCompensation | null;
}

interface AshbyBoardResponse {
  jobs?: AshbyJobPayload[];
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractAshbyCompensation(compensation: AshbyCompensation | null | undefined): {
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryInterval: string | null;
} {
  const components = compensation?.summaryComponents;
  if (!Array.isArray(components) || components.length === 0) {
    return { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null };
  }

  const salaryComponent =
    components.find((c) => c.compensationType?.toLowerCase() === "salary") ??
    components.find((c) => typeof c.minValue === "number" || typeof c.maxValue === "number");

  if (!salaryComponent) {
    return { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null };
  }

  const salaryMin =
    typeof salaryComponent.minValue === "number" && Number.isFinite(salaryComponent.minValue)
      ? Math.round(salaryComponent.minValue)
      : null;
  const salaryMax =
    typeof salaryComponent.maxValue === "number" && Number.isFinite(salaryComponent.maxValue)
      ? Math.round(salaryComponent.maxValue)
      : null;

  if (salaryMin === null && salaryMax === null) {
    return { salaryMin: null, salaryMax: null, salaryCurrency: null, salaryInterval: null };
  }

  return {
    salaryMin,
    salaryMax,
    salaryCurrency: salaryComponent.currencyCode?.trim().toUpperCase() || null,
    salaryInterval: salaryComponent.interval?.trim().toUpperCase() || null,
  };
}

export function buildAshbyFeedUrl(boardName: string): string {
  return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardName)}?includeCompensation=true`;
}

/** Parse a raw Ashby job-board API response into canonical RawATSJob records. */
export function parseAshbyPayload(payload: unknown): RawATSJob[] {
  const data = payload as AshbyBoardResponse | null | undefined;
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  const results: RawATSJob[] = [];

  for (const job of jobs) {
    if (!job || job.isListed === false || !job.id || !job.title) {
      continue;
    }

    const jobUrl = job.jobUrl?.trim() || job.applyUrl?.trim();
    const applyUrl = job.applyUrl?.trim() || jobUrl;
    if (!jobUrl || !applyUrl) {
      continue;
    }

    const secondaryLocations = Array.isArray(job.secondaryLocations)
      ? job.secondaryLocations
          .map((item) => item?.location?.trim())
          .filter((loc): loc is string => Boolean(loc))
      : [];

    const descriptionText = job.descriptionPlain?.trim()
      ? job.descriptionPlain.trim()
      : job.descriptionHtml
        ? htmlToPlainText(job.descriptionHtml)
        : "";

    const comp = extractAshbyCompensation(job.compensation);

    results.push({
      externalJobId: String(job.id),
      title: job.title.trim(),
      location: job.location?.trim() || "Unspecified",
      secondaryLocations,
      descriptionText,
      descriptionHtml: job.descriptionHtml ?? null,
      jobUrl,
      applyUrl,
      department: job.department?.trim() || null,
      team: job.team?.trim() || null,
      office: null,
      employmentTypeRaw: job.employmentType?.trim() || null,
      workplaceTypeRaw: job.workplaceType?.trim() || null,
      isRemoteHint: typeof job.isRemote === "boolean" ? job.isRemote : null,
      publishedAt: parseOptionalDate(job.publishedAt),
      updatedAt: null,
      salaryMin: comp.salaryMin,
      salaryMax: comp.salaryMax,
      salaryCurrency: comp.salaryCurrency,
      salaryInterval: comp.salaryInterval,
    });
  }

  return results;
}

export class AshbyAdapter implements ATSAdapter {
  public readonly provider = "ASHBY" as const;

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildAshbyFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<AshbyBoardResponse>(url);
    return parseAshbyPayload(payload);
  }
}

export const ashbyAdapter = new AshbyAdapter();
