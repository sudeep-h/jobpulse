import { decodeHtmlEntities, htmlToPlainText } from "@/ingestion/html";
import { fetchJsonWithRetry } from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface GreenhouseNamedRef {
  name?: string;
}

interface GreenhouseJobPayload {
  id: number | string;
  title?: string;
  location?: GreenhouseNamedRef | null;
  content?: string | null;
  absolute_url?: string;
  departments?: GreenhouseNamedRef[];
  offices?: GreenhouseNamedRef[];
  first_published?: string | null;
  updated_at?: string | null;
}

interface GreenhouseBoardResponse {
  jobs?: GreenhouseJobPayload[];
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function buildGreenhouseFeedUrl(boardToken: string): string {
  return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`;
}

/** Parse a raw Greenhouse boards API response into canonical RawATSJob records. */
export function parseGreenhousePayload(payload: unknown): RawATSJob[] {
  const data = payload as GreenhouseBoardResponse | null | undefined;
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];

  const results: RawATSJob[] = [];
  for (const job of jobs) {
    if (!job || job.id === undefined || job.id === null || !job.title || !job.absolute_url) {
      continue;
    }

    const rawContent = job.content ?? "";
    const decodedHtml = rawContent ? decodeHtmlEntities(rawContent) : null;
    const descriptionText = rawContent ? htmlToPlainText(rawContent) : "";

    results.push({
      externalJobId: String(job.id),
      title: decodeHtmlEntities(job.title).trim(),
      location: decodeHtmlEntities(job.location?.name ?? "").trim() || "Unspecified",
      descriptionText,
      descriptionHtml: decodedHtml,
      jobUrl: job.absolute_url,
      applyUrl: job.absolute_url,
      department: job.departments?.[0]?.name?.trim() || null,
      office: job.offices?.[0]?.name?.trim() || null,
      publishedAt: parseOptionalDate(job.first_published),
      updatedAt: parseOptionalDate(job.updated_at),
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryInterval: null,
    });
  }

  return results;
}

export class GreenhouseAdapter implements ATSAdapter {
  public readonly provider = "GREENHOUSE" as const;

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildGreenhouseFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<GreenhouseBoardResponse>(url);
    return parseGreenhousePayload(payload);
  }
}

export const greenhouseAdapter = new GreenhouseAdapter();
