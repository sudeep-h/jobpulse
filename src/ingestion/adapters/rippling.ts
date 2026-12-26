import { htmlToPlainText } from "@/ingestion/html";
import {
  fetchJsonWithRetry,
  isNotFoundError,
  mapWithConcurrency,
  type FetchJsonOptions,
} from "@/ingestion/http";
import { isIndiaOnlyEnabled, isIndiaRelevantJob } from "@/ingestion/india-filter";
import type {
  ATSAdapter,
  ExistingActiveJobSnapshot,
  FetchJobsContext,
  FetchJobsResult,
  JobSourceConfig,
  RawATSJob,
} from "@/ingestion/types";

const DETAIL_CONCURRENCY = 3;
const DETAIL_DELAY_MS = 200;

interface RipplingNamedObject {
  id?: string | null;
  name?: string | null;
  label?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
}

export interface RipplingSummaryJob {
  uuid?: string | null;
  id?: string | null;
  name?: string | null;
  title?: string | null;
  url?: string | null;
  workLocation?: RipplingNamedObject | string | null;
  department?: RipplingNamedObject | string | null;
  createdAt?: string | null;
  created_at?: string | null;
  updatedAt?: string | null;
  updated_at?: string | null;
  publishedAt?: string | null;
}

interface RipplingDescriptionObject {
  role?: string | null;
  company?: string | null;
  qualifications?: string | null;
  responsibilities?: string | null;
  benefits?: string | null;
}

export interface RipplingDetailJob extends RipplingSummaryJob {
  applyUrl?: string | null;
  apply_url?: string | null;
  description?: RipplingDescriptionObject | string | null;
  workLocations?: Array<RipplingNamedObject | string> | null;
  locations?: Array<RipplingNamedObject | string> | null;
  workplaceType?: string | null;
  workplace_type?: string | null;
  locationType?: string | null;
  isRemote?: boolean | null;
  employmentType?: RipplingNamedObject | string | null;
  employment_type?: string | null;
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function extractLocationString(loc: RipplingNamedObject | string | null | undefined): string {
  if (!loc) return "";
  if (typeof loc === "string") return loc.trim();
  if (loc.label?.trim()) return loc.label.trim();
  if (loc.name?.trim()) return loc.name.trim();
  return [loc.city?.trim(), loc.state?.trim(), loc.country?.trim()]
    .filter((p): p is string => Boolean(p))
    .join(", ");
}

function extractNamedLabel(value: RipplingNamedObject | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  return value.label?.trim() || value.name?.trim() || null;
}

function buildRipplingDescription(desc: RipplingDetailJob["description"]): {
  descriptionText: string;
  descriptionHtml: string | null;
} {
  if (!desc) {
    return { descriptionText: "", descriptionHtml: null };
  }
  if (typeof desc === "string") {
    const trimmed = desc.trim();
    return {
      descriptionText: trimmed ? htmlToPlainText(trimmed) : "",
      descriptionHtml: trimmed || null,
    };
  }

  const ordered: Array<{ heading: string; html: string | null | undefined }> = [
    { heading: "", html: desc.company },
    { heading: "", html: desc.role },
    { heading: "Responsibilities", html: desc.responsibilities },
    { heading: "Qualifications", html: desc.qualifications },
    { heading: "Benefits", html: desc.benefits },
  ];

  const textParts: string[] = [];
  const htmlParts: string[] = [];

  for (const part of ordered) {
    const raw = part.html?.trim();
    if (!raw) continue;
    const plain = htmlToPlainText(raw);
    if (plain) {
      textParts.push(part.heading ? `${part.heading}\n${plain}` : plain);
    }
    htmlParts.push(part.heading ? `<h3>${part.heading}</h3>\n${raw}` : raw);
  }

  return {
    descriptionText: textParts.join("\n\n").trim(),
    descriptionHtml: htmlParts.length > 0 ? htmlParts.join("\n\n") : null,
  };
}

export function buildRipplingFeedUrl(slug: string): string {
  return `https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(slug)}/jobs`;
}

export function buildRipplingDetailUrl(slug: string, uuid: string): string {
  return `https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(uuid)}`;
}

export function buildRipplingPublicUrl(slug: string, uuid: string): string {
  return `https://ats.rippling.com/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(uuid)}`;
}

function extractSummaryList(payload: unknown, url: string): RipplingSummaryJob[] {
  if (Array.isArray(payload)) {
    return payload as RipplingSummaryJob[];
  }
  if (payload && typeof payload === "object") {
    const record = payload as { jobs?: unknown; data?: unknown };
    if (Array.isArray(record.jobs)) {
      return record.jobs as RipplingSummaryJob[];
    }
    if (Array.isArray(record.data)) {
      return record.data as RipplingSummaryJob[];
    }
  }
  throw new Error(`Malformed Rippling list response from ${url}`);
}

/** Determine whether a Rippling job requires a /detail request. */
export function shouldFetchRipplingDetail(
  summary: RipplingSummaryJob,
  existing: ExistingActiveJobSnapshot | undefined,
): boolean {
  if (!existing) return true;
  if (!existing.hasDescription) return true;

  const summaryUpdated = parseOptionalDate(summary.updatedAt ?? summary.updated_at);
  const summaryPublished = parseOptionalDate(
    summary.publishedAt ?? summary.createdAt ?? summary.created_at,
  );
  const candidateDate = summaryUpdated ?? summaryPublished;
  if (!candidateDate) return false;

  const reference = summaryUpdated
    ? existing.updatedAt ?? existing.publishedAt
    : existing.publishedAt ?? existing.updatedAt;
  if (!reference) return true;

  return candidateDate.getTime() > reference.getTime();
}

/** Parse a Rippling detail job payload (with summary fallback) into RawATSJob. */
export function parseRipplingDetail(
  slug: string,
  summary: RipplingSummaryJob,
  detail: RipplingDetailJob,
): RawATSJob | null {
  const uuid = String(detail.uuid ?? detail.id ?? summary.uuid ?? summary.id ?? "").trim();
  const title = (detail.name ?? detail.title ?? summary.name ?? summary.title ?? "").trim();
  if (!uuid || !title) {
    return null;
  }

  const publicUrl = buildRipplingPublicUrl(slug, uuid);
  const jobUrl = detail.url?.trim() || summary.url?.trim() || publicUrl;
  const applyUrl = detail.applyUrl?.trim() || detail.apply_url?.trim() || jobUrl;

  const locationList: string[] = [];
  const rawLocations = detail.workLocations ?? detail.locations ?? [];
  if (Array.isArray(rawLocations)) {
    for (const loc of rawLocations) {
      const text = extractLocationString(loc);
      if (text && !locationList.includes(text)) {
        locationList.push(text);
      }
    }
  }
  const singleLocation = extractLocationString(detail.workLocation ?? summary.workLocation);
  if (singleLocation && !locationList.includes(singleLocation)) {
    locationList.unshift(singleLocation);
  }

  const location = locationList[0] || (detail.isRemote ? "Remote" : "Unspecified");
  const secondaryLocations = locationList.slice(1);
  const workplaceTypeRaw =
    detail.workplaceType?.trim() ||
    detail.workplace_type?.trim() ||
    detail.locationType?.trim() ||
    (detail.isRemote ? "remote" : null);

  const { descriptionText, descriptionHtml } = buildRipplingDescription(detail.description);
  const publishedAt = parseOptionalDate(
    detail.publishedAt ??
      detail.createdAt ??
      detail.created_at ??
      summary.publishedAt ??
      summary.createdAt ??
      summary.created_at,
  );
  const updatedAt = parseOptionalDate(
    detail.updatedAt ?? detail.updated_at ?? summary.updatedAt ?? summary.updated_at,
  );

  return {
    externalJobId: uuid,
    title,
    location,
    secondaryLocations,
    descriptionText,
    descriptionHtml,
    jobUrl,
    applyUrl,
    department: extractNamedLabel(detail.department ?? summary.department),
    team: null,
    office: null,
    employmentTypeRaw:
      extractNamedLabel(detail.employmentType) ?? detail.employment_type?.trim() ?? null,
    workplaceTypeRaw,
    isRemoteHint: typeof detail.isRemote === "boolean" ? detail.isRemote : null,
    publishedAt,
    updatedAt,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryInterval: null,
  };
}

export class RipplingAdapter implements ATSAdapter {
  public readonly provider = "RIPPLING" as const;
  public readonly supportsDiffFetch = true;

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  async fetchJobs(
    source: JobSourceConfig,
    context?: FetchJobsContext,
  ): Promise<FetchJobsResult> {
    const slug = source.boardIdentifier;
    const listUrl = source.feedUrl || buildRipplingFeedUrl(slug);
    const payload = await fetchJsonWithRetry<unknown>(listUrl, this.fetchOptions);
    const rawSummaries = extractSummaryList(payload, listUrl);

    const summaries: RipplingSummaryJob[] = [];
    const seenIds = new Set<string>();
    for (const item of rawSummaries) {
      if (!item) continue;
      const uuid = String(item.uuid ?? item.id ?? "").trim();
      if (!uuid || seenIds.has(uuid)) continue;
      seenIds.add(uuid);
      summaries.push(item);
    }

    const existingActiveJobs = context?.existingActiveJobs;
    const indiaOnly = context?.indiaOnly ?? isIndiaOnlyEnabled();
    const toFetchDetails: RipplingSummaryJob[] = [];
    const unchangedExternalIds: string[] = [];

    for (const summary of summaries) {
      const summaryLocation = extractLocationString(summary.workLocation);
      if (
        indiaOnly &&
        summaryLocation &&
        !isIndiaRelevantJob({
          title: summary.name ?? summary.title,
          location: summaryLocation,
        })
      ) {
        continue;
      }
      const uuid = String(summary.uuid ?? summary.id ?? "").trim();
      const existing = existingActiveJobs?.get(uuid);
      if (shouldFetchRipplingDetail(summary, existing)) {
        toFetchDetails.push(summary);
      } else {
        unchangedExternalIds.push(uuid);
      }
    }

    const fetchedDetails = await mapWithConcurrency(
      toFetchDetails,
      DETAIL_CONCURRENCY,
      async (summary) => {
        const uuid = String(summary.uuid ?? summary.id ?? "").trim();
        const detailUrl = buildRipplingDetailUrl(slug, uuid);
        try {
          const detail = await fetchJsonWithRetry<RipplingDetailJob>(detailUrl, this.fetchOptions);
          if (!detail || typeof detail !== "object") {
            throw new Error(`Malformed Rippling detail response from ${detailUrl}`);
          }
          return parseRipplingDetail(slug, summary, detail);
        } catch (error) {
          if (isNotFoundError(error)) {
            return null;
          }
          throw error;
        }
      },
      {
        delayMs: this.fetchOptions.sleepImpl ? 0 : DETAIL_DELAY_MS,
        sleepImpl: this.fetchOptions.sleepImpl,
      },
    );

    const jobs = fetchedDetails.filter((job): job is RawATSJob => job !== null);
    return { jobs, unchangedExternalIds };
  }
}

export const ripplingAdapter = new RipplingAdapter();
