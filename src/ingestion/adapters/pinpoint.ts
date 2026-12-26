import { htmlToPlainText } from "@/ingestion/html";
import { fetchJsonWithRetry, type FetchJsonOptions } from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface PinpointLocation {
  id?: string | number | null;
  name?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
}

interface PinpointNamed {
  id?: string | number | null;
  name?: string | null;
}

export interface PinpointPostingPayload {
  id?: string | number | null;
  title?: string | null;
  description?: string | null;
  key_responsibilities?: string | null;
  skills_knowledge_expertise?: string | null;
  benefits?: string | null;
  url?: string | null;
  job_url?: string | null;
  apply_url?: string | null;
  location?: PinpointLocation | null;
  workplace_type?: string | null;
  workplace_type_text?: string | null;
  employment_type?: string | null;
  employment_type_text?: string | null;
  department?: PinpointNamed | null;
  job?: {
    id?: string | number | null;
    department?: PinpointNamed | null;
  } | null;
  created_at?: string | null;
  updated_at?: string | null;
  deadline_at?: string | null;
  compensation_visible?: boolean | null;
  compensation_minimum?: number | null;
  compensation_maximum?: number | null;
  compensation_currency?: string | null;
  compensation_frequency?: string | null;
}

export interface PinpointBoardResponse {
  data?: PinpointPostingPayload[];
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseOptionalInt(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value);
}

function buildPinpointDescription(item: PinpointPostingPayload): {
  descriptionText: string;
  descriptionHtml: string | null;
} {
  const sections: Array<{ heading: string; html: string | null | undefined }> = [
    { heading: "", html: item.description },
    { heading: "Key Responsibilities", html: item.key_responsibilities },
    { heading: "Skills, Knowledge & Expertise", html: item.skills_knowledge_expertise },
    { heading: "Benefits", html: item.benefits },
  ];

  const textParts: string[] = [];
  const htmlParts: string[] = [];

  for (const section of sections) {
    const raw = section.html?.trim();
    if (!raw) continue;
    const plain = htmlToPlainText(raw);
    if (plain) {
      textParts.push(section.heading ? `${section.heading}\n${plain}` : plain);
    }
    htmlParts.push(section.heading ? `<h3>${section.heading}</h3>\n${raw}` : raw);
  }

  return {
    descriptionText: textParts.join("\n\n").trim(),
    descriptionHtml: htmlParts.length > 0 ? htmlParts.join("\n\n") : null,
  };
}

function formatPinpointLocation(loc: PinpointLocation | null | undefined): string {
  if (!loc) return "Unspecified";
  if (loc.name?.trim()) return loc.name.trim();
  const parts = [loc.city?.trim(), loc.province?.trim(), loc.country?.trim()].filter(
    (p): p is string => Boolean(p),
  );
  return parts.length > 0 ? parts.join(", ") : "Unspecified";
}

export function buildPinpointFeedUrl(slug: string): string {
  return `https://${encodeURIComponent(slug)}.pinpointhq.com/postings.json`;
}

/** Parse a raw Pinpoint postings.json response into canonical RawATSJob records. */
export function parsePinpointPayload(payload: unknown): RawATSJob[] {
  if (!payload || typeof payload !== "object") {
    throw new Error("Malformed Pinpoint response: expected JSON object");
  }
  const data = payload as PinpointBoardResponse;
  if (!Array.isArray(data.data)) {
    throw new Error("Malformed Pinpoint response: missing data array");
  }

  const results: RawATSJob[] = [];
  for (const item of data.data) {
    if (!item || item.id === undefined || item.id === null || !item.title?.trim()) {
      continue;
    }

    const jobUrl = item.url?.trim() || item.job_url?.trim();
    const applyUrl = item.apply_url?.trim() || jobUrl;
    if (!jobUrl || !applyUrl) continue;

    const { descriptionText, descriptionHtml } = buildPinpointDescription(item);
    const workplaceTypeRaw =
      item.workplace_type_text?.trim() || item.workplace_type?.trim() || null;

    const hasSalary =
      item.compensation_visible === true &&
      (typeof item.compensation_minimum === "number" ||
        typeof item.compensation_maximum === "number");
    const salaryMin = hasSalary ? parseOptionalInt(item.compensation_minimum) : null;
    const salaryMax = hasSalary ? parseOptionalInt(item.compensation_maximum) : null;

    results.push({
      externalJobId: String(item.id),
      title: item.title.trim(),
      location: formatPinpointLocation(item.location),
      descriptionText,
      descriptionHtml,
      jobUrl,
      applyUrl,
      department:
        item.job?.department?.name?.trim() || item.department?.name?.trim() || null,
      team: null,
      office: null,
      employmentTypeRaw:
        item.employment_type_text?.trim() || item.employment_type?.trim() || null,
      workplaceTypeRaw,
      isRemoteHint: workplaceTypeRaw?.toLowerCase().includes("remote") ? true : null,
      publishedAt: parseOptionalDate(item.created_at ?? item.updated_at),
      updatedAt: parseOptionalDate(item.updated_at),
      salaryMin,
      salaryMax,
      salaryCurrency:
        salaryMin !== null || salaryMax !== null
          ? item.compensation_currency?.trim().toUpperCase() || null
          : null,
      salaryInterval:
        salaryMin !== null || salaryMax !== null
          ? item.compensation_frequency?.trim().toUpperCase() || null
          : null,
    });
  }

  return results;
}

export class PinpointAdapter implements ATSAdapter {
  public readonly provider = "PINPOINT" as const;

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildPinpointFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<PinpointBoardResponse>(url, this.fetchOptions);
    return parsePinpointPayload(payload);
  }
}

export const pinpointAdapter = new PinpointAdapter();
