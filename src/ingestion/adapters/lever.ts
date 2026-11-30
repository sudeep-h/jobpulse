import { htmlToPlainText } from "@/ingestion/html";
import { fetchJsonWithRetry } from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface LeverCategories {
  location?: string | null;
  team?: string | null;
  department?: string | null;
  commitment?: string | null;
}

interface LeverSalaryRange {
  min?: number | null;
  max?: number | null;
  currency?: string | null;
  interval?: string | null;
}

interface LeverPostingPayload {
  id?: string;
  text?: string;
  categories?: LeverCategories | null;
  description?: string | null;
  descriptionPlain?: string | null;
  additional?: string | null;
  additionalPlain?: string | null;
  lists?: Array<{ text?: string; content?: string }>;
  workplaceType?: string | null;
  hostedUrl?: string | null;
  applyUrl?: string | null;
  createdAt?: number | null;
  salaryRange?: LeverSalaryRange | null;
  country?: string | null;
}

function parseEpochMs(value: number | null | undefined): Date | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function buildLeverPlainDescription(job: LeverPostingPayload): string {
  const parts: string[] = [];

  if (job.descriptionPlain?.trim()) {
    parts.push(job.descriptionPlain.trim());
  } else if (job.description?.trim()) {
    parts.push(htmlToPlainText(job.description));
  }

  if (Array.isArray(job.lists)) {
    for (const list of job.lists) {
      const heading = list.text?.trim();
      const body = list.content ? htmlToPlainText(list.content) : "";
      if (heading || body) {
        parts.push([heading, body].filter(Boolean).join("\n"));
      }
    }
  }

  if (job.additionalPlain?.trim()) {
    parts.push(job.additionalPlain.trim());
  } else if (job.additional?.trim()) {
    parts.push(htmlToPlainText(job.additional));
  }

  return parts.filter(Boolean).join("\n\n").trim();
}

function parseOptionalInt(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value);
}

export function buildLeverFeedUrl(companySlug: string): string {
  return `https://api.lever.co/v0/postings/${encodeURIComponent(companySlug)}?mode=json`;
}

/** Parse a raw Lever postings API response into canonical RawATSJob records. */
export function parseLeverPayload(payload: unknown): RawATSJob[] {
  const jobs = Array.isArray(payload) ? (payload as LeverPostingPayload[]) : [];
  const results: RawATSJob[] = [];

  for (const job of jobs) {
    if (!job || !job.id || !job.text) {
      continue;
    }

    const jobUrl = job.hostedUrl?.trim() || job.applyUrl?.trim();
    const applyUrl = job.applyUrl?.trim() || jobUrl;
    if (!jobUrl || !applyUrl) {
      continue;
    }

    const salaryMin = parseOptionalInt(job.salaryRange?.min);
    const salaryMax = parseOptionalInt(job.salaryRange?.max);
    const hasSalary = salaryMin !== null || salaryMax !== null;

    results.push({
      externalJobId: String(job.id),
      title: job.text.trim(),
      location: job.categories?.location?.trim() || job.country?.trim() || "Unspecified",
      descriptionText: buildLeverPlainDescription(job),
      descriptionHtml: job.description ?? null,
      jobUrl,
      applyUrl,
      department: job.categories?.department?.trim() || null,
      team: job.categories?.team?.trim() || null,
      office: null,
      employmentTypeRaw: job.categories?.commitment?.trim() || null,
      workplaceTypeRaw: job.workplaceType?.trim() || null,
      isRemoteHint: job.workplaceType?.toLowerCase() === "remote" ? true : null,
      publishedAt: parseEpochMs(job.createdAt),
      updatedAt: null,
      salaryMin,
      salaryMax,
      salaryCurrency: hasSalary ? job.salaryRange?.currency?.trim().toUpperCase() || null : null,
      salaryInterval: hasSalary ? job.salaryRange?.interval?.trim().toUpperCase() || null : null,
    });
  }

  return results;
}

export class LeverAdapter implements ATSAdapter {
  public readonly provider = "LEVER" as const;

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildLeverFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<LeverPostingPayload[]>(url);
    return parseLeverPayload(payload);
  }
}

export const leverAdapter = new LeverAdapter();
