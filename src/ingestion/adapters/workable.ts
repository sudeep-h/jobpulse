import { htmlToPlainText } from "@/ingestion/html";
import {
  fetchJsonWithRetry,
  isNotFoundError,
  mapWithConcurrency,
  RequestThrottle,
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

const WORKABLE_DETAIL_DELAY_MS = 1_200;
const WORKABLE_MAX_PAGES = 25;
// Workable throttles bursts aggressively: enforce strict 1-at-a-time pacing >= 1200ms
const workableThrottle = new RequestThrottle(1, WORKABLE_DETAIL_DELAY_MS);

interface WorkableLocationEntry {
  country?: string | null;
  countryCode?: string | null;
  city?: string | null;
  region?: string | null;
  hidden?: boolean | null;
}

export interface WorkableJobPayload {
  id?: string | number | null;
  title?: string | null;
  shortcode?: string | null;
  code?: string | null;
  employment_type?: string | null;
  telecommuting?: boolean | null;
  workplace_type?: string | null;
  department?: string | string[] | null;
  url?: string | null;
  shortlink?: string | null;
  application_url?: string | null;
  published_on?: string | null;
  created_at?: string | null;
  country?: string | null;
  city?: string | null;
  state?: string | null;
  description?: string | null;
  requirements?: string | null;
  benefits?: string | null;
  locations?: WorkableLocationEntry[] | null;
}

export interface WorkableBoardResponse {
  name?: string | null;
  description?: string | null;
  jobs?: WorkableJobPayload[];
}

export interface WorkableV3SummaryJob {
  id?: string | number | null;
  shortcode?: string | null;
  title?: string | null;
  remote?: boolean | null;
  workplace?: string | null;
  type?: string | null;
  state?: string | null;
  isInternal?: boolean | null;
  published?: string | null;
  department?: string[] | string | null;
  location?: WorkableLocationEntry | null;
  locations?: WorkableLocationEntry[] | null;
}

export interface WorkableV3ListResponse {
  total?: number | null;
  nextPage?: string | null;
  results?: WorkableV3SummaryJob[];
}

export interface WorkableV2DetailJob extends WorkableV3SummaryJob {
  description?: string | null;
  requirements?: string | null;
  benefits?: string | null;
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatLocationParts(parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => p?.trim() ?? "")
    .filter(Boolean)
    .join(", ");
}

function formatDepartment(value: string[] | string | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  const parts = value.map((item) => item?.trim() ?? "").filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : null;
}

function mapWorkableEmploymentType(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (value === "full" || value === "full_time" || value === "full-time") return "Full-time";
  if (value === "part" || value === "part_time" || value === "part-time") return "Part-time";
  if (value === "contract" || value === "temporary") return "Contract";
  if (value === "internship" || value === "intern") return "Internship";
  return raw?.trim() || null;
}

function buildWorkableDescription(job: {
  description?: string | null;
  requirements?: string | null;
  benefits?: string | null;
}): {
  descriptionText: string;
  descriptionHtml: string | null;
} {
  const sections: Array<{ heading: string; html: string }> = [];
  if (job.description?.trim()) {
    sections.push({ heading: "", html: job.description.trim() });
  }
  if (job.requirements?.trim()) {
    sections.push({ heading: "Requirements", html: job.requirements.trim() });
  }
  if (job.benefits?.trim()) {
    sections.push({ heading: "Benefits", html: job.benefits.trim() });
  }

  const textParts: string[] = [];
  const htmlParts: string[] = [];

  for (const section of sections) {
    const plain = htmlToPlainText(section.html);
    if (plain) {
      textParts.push(section.heading ? `${section.heading}\n${plain}` : plain);
    }
    htmlParts.push(
      section.heading ? `<h3>${section.heading}</h3>\n${section.html}` : section.html,
    );
  }

  return {
    descriptionText: textParts.join("\n\n").trim(),
    descriptionHtml: htmlParts.length > 0 ? htmlParts.join("\n\n") : null,
  };
}

export function buildWorkableFeedUrl(slug: string): string {
  return `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(slug)}?details=true`;
}

export function buildWorkableV3ListUrl(slug: string): string {
  return `https://apply.workable.com/api/v3/accounts/${encodeURIComponent(slug)}/jobs`;
}

export function buildWorkableV2DetailUrl(slug: string, shortcode: string): string {
  return `https://apply.workable.com/api/v2/accounts/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(shortcode)}`;
}

export function buildWorkablePublicUrl(slug: string, shortcode: string): string {
  return `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(shortcode)}/`;
}

/** Determine whether a Workable v3 summary job requires a v2 /detail fetch. */
export function shouldFetchWorkableDetail(
  summary: WorkableV3SummaryJob,
  existing: ExistingActiveJobSnapshot | undefined,
): boolean {
  if (!existing) return true;
  if (!existing.hasDescription) return true;

  const publishedDate = parseOptionalDate(summary.published);
  if (!publishedDate) return false;

  const reference = existing.publishedAt ?? existing.updatedAt;
  if (!reference) return true;

  return publishedDate.getTime() > reference.getTime();
}

/** Parse a Workable v2 detail payload (with v3 summary fallback) into RawATSJob. */
export function parseWorkableV2Detail(
  slug: string,
  summary: WorkableV3SummaryJob,
  detail: WorkableV2DetailJob,
): RawATSJob | null {
  const shortcode = String(detail.shortcode ?? summary.shortcode ?? detail.id ?? summary.id ?? "").trim();
  const title = (detail.title ?? summary.title ?? "").trim();
  if (!shortcode || !title) {
    return null;
  }

  const jobUrl = buildWorkablePublicUrl(slug, shortcode);
  const locObj = detail.location ?? summary.location;
  const primaryLocation = formatLocationParts([locObj?.city, locObj?.region, locObj?.country]);

  const rawLocations = detail.locations ?? summary.locations ?? [];
  const extraLocations = Array.isArray(rawLocations)
    ? rawLocations
        .filter((l) => l && !l.hidden)
        .map((l) => formatLocationParts([l.city, l.region, l.country]))
        .filter(Boolean)
    : [];

  const isRemote = typeof detail.remote === "boolean"
    ? detail.remote
    : typeof summary.remote === "boolean"
      ? summary.remote
      : null;

  const location =
    primaryLocation || extraLocations[0] || (isRemote === true ? "Remote" : "Unspecified");
  const secondaryLocations = extraLocations.filter((loc) => loc !== location);

  const workplaceTypeRaw =
    detail.workplace?.trim() ||
    summary.workplace?.trim() ||
    (isRemote === true ? "remote" : null);

  const { descriptionText, descriptionHtml } = buildWorkableDescription(detail);
  const publishedAt = parseOptionalDate(detail.published ?? summary.published);

  return {
    externalJobId: shortcode,
    title,
    location,
    secondaryLocations,
    descriptionText,
    descriptionHtml,
    jobUrl,
    applyUrl: jobUrl,
    department: formatDepartment(detail.department ?? summary.department),
    team: null,
    office: null,
    employmentTypeRaw: mapWorkableEmploymentType(detail.type ?? summary.type),
    workplaceTypeRaw,
    isRemoteHint: isRemote,
    publishedAt,
    updatedAt: publishedAt,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryInterval: null,
  };
}

/** Parse a raw Workable v1 widget API response (fallback) into canonical RawATSJob records. */
export function parseWorkablePayload(payload: unknown, slug = ""): RawATSJob[] {
  if (!payload || typeof payload !== "object") {
    throw new Error("Malformed Workable response: expected JSON object");
  }
  const data = payload as WorkableBoardResponse;
  if (!Array.isArray(data.jobs)) {
    throw new Error("Malformed Workable response: missing jobs array");
  }

  const results: RawATSJob[] = [];
  for (const job of data.jobs) {
    if (!job || !job.title?.trim()) continue;
    const externalId = String(job.shortcode ?? job.id ?? "").trim();
    if (!externalId) continue;

    const fallbackUrl = slug ? buildWorkablePublicUrl(slug, externalId) : "";
    const jobUrl = job.url?.trim() || job.shortlink?.trim() || fallbackUrl;
    const applyUrl = job.application_url?.trim() || jobUrl;
    if (!jobUrl || !applyUrl) continue;

    const primaryLocation = formatLocationParts([job.city, job.state, job.country]);
    const extraLocations = Array.isArray(job.locations)
      ? job.locations
          .filter((l) => l && !l.hidden)
          .map((l) => formatLocationParts([l.city, l.region, l.country]))
          .filter(Boolean)
      : [];

    const location =
      primaryLocation ||
      extraLocations[0] ||
      (job.telecommuting === true ? "Remote" : "Unspecified");
    const secondaryLocations = extraLocations.filter((loc) => loc !== location);

    const workplaceTypeRaw =
      job.workplace_type?.trim() || (job.telecommuting === true ? "remote" : null);
    const { descriptionText, descriptionHtml } = buildWorkableDescription(job);

    results.push({
      externalJobId: externalId,
      title: job.title.trim(),
      location,
      secondaryLocations,
      descriptionText,
      descriptionHtml,
      jobUrl,
      applyUrl,
      department: formatDepartment(job.department),
      team: null,
      office: null,
      employmentTypeRaw: mapWorkableEmploymentType(job.employment_type),
      workplaceTypeRaw,
      isRemoteHint: typeof job.telecommuting === "boolean" ? job.telecommuting : null,
      publishedAt: parseOptionalDate(job.published_on ?? job.created_at),
      updatedAt: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryInterval: null,
    });
  }

  return results;
}

export class WorkableAdapter implements ATSAdapter {
  public readonly provider = "WORKABLE" as const;
  public readonly supportsDiffFetch = true;

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  private resolveRequestOptions(): FetchJsonOptions {
    return {
      ...this.fetchOptions,
      throttle:
        this.fetchOptions.throttle !== undefined
          ? this.fetchOptions.throttle
          : this.fetchOptions.fetchImpl
            ? false
            : workableThrottle,
    };
  }

  private async fetchWidgetFallback(slug: string, feedUrl?: string): Promise<FetchJobsResult> {
    const url = feedUrl || buildWorkableFeedUrl(slug);
    const payload = await fetchJsonWithRetry<WorkableBoardResponse>(
      url,
      this.resolveRequestOptions(),
    );
    return { jobs: parseWorkablePayload(payload, slug), unchangedExternalIds: [] };
  }

  async fetchJobs(
    source: JobSourceConfig,
    context?: FetchJobsContext,
  ): Promise<FetchJobsResult> {
    const slug = source.boardIdentifier;
    const reqOpts = this.resolveRequestOptions();
    const summaries: WorkableV3SummaryJob[] = [];
    const seenIds = new Set<string>();
    const seenTokens = new Set<string>();
    let token: string | null = null;

    // 1. Fetch ALL paginated v3 summary pages first. Any non-404 failure aborts closure.
    for (let page = 0; page < WORKABLE_MAX_PAGES; page += 1) {
      const listUrl = buildWorkableV3ListUrl(slug);
      const bodyPayload: Record<string, unknown> = {
        query: "",
        location: [],
        department: [],
        worktype: [],
        remote: [],
        ...(token ? { token } : {}),
      };

      let payload: WorkableV3ListResponse;
      try {
        payload = await fetchJsonWithRetry<WorkableV3ListResponse>(listUrl, {
          ...reqOpts,
          method: "POST",
          body: JSON.stringify(bodyPayload),
        });
      } catch (error) {
        // Fallback to v1 widget endpoint ONLY if v3 endpoint itself returns 404 on page 0
        if (page === 0 && isNotFoundError(error)) {
          return this.fetchWidgetFallback(slug, source.feedUrl);
        }
        throw error;
      }

      if (!payload || typeof payload !== "object" || !Array.isArray(payload.results)) {
        throw new Error(`Malformed Workable v3 list response from ${listUrl}`);
      }

      const results = payload.results;
      for (const item of results) {
        if (!item || item.isInternal === true) continue;
        if (item.state && item.state.toLowerCase() !== "published") continue;
        const shortcode = String(item.shortcode ?? item.id ?? "").trim();
        if (!shortcode || seenIds.has(shortcode)) continue;
        seenIds.add(shortcode);
        summaries.push(item);
      }

      const nextToken =
        typeof payload.nextPage === "string" && payload.nextPage.trim().length > 0
          ? payload.nextPage.trim()
          : null;
      if (!nextToken || results.length === 0 || seenTokens.has(nextToken)) {
        break;
      }
      seenTokens.add(nextToken);
      token = nextToken;
    }

    // 2. Diff-first + India-first partition: skip v2 /detail for non-India and unchanged active jobs
    const existingActiveJobs = context?.existingActiveJobs;
    const indiaOnly = context?.indiaOnly ?? isIndiaOnlyEnabled();
    const toFetchDetails: WorkableV3SummaryJob[] = [];
    const unchangedExternalIds: string[] = [];

    for (const summary of summaries) {
      if (indiaOnly) {
        const primaryLoc = formatLocationParts([
          summary.location?.city,
          summary.location?.region,
          summary.location?.country,
        ]);
        const secondaryLocs = Array.isArray(summary.locations)
          ? summary.locations
              .filter((l) => l && !l.hidden)
              .map((l) => formatLocationParts([l.city, l.region, l.country]))
              .filter(Boolean)
          : [];
        if (
          !isIndiaRelevantJob({
            title: summary.title,
            location: primaryLoc || secondaryLocs[0],
            secondaryLocations: secondaryLocs,
            country: summary.location?.country ?? summary.location?.countryCode,
            isRemote: summary.remote,
            workMode: summary.workplace,
          })
        ) {
          continue;
        }
      }
      const shortcode = String(summary.shortcode ?? summary.id ?? "").trim();
      const existing = existingActiveJobs?.get(shortcode);
      if (shouldFetchWorkableDetail(summary, existing)) {
        toFetchDetails.push(summary);
      } else {
        unchangedExternalIds.push(shortcode);
      }
    }

    // 3. Strictly sequential v2 detail fetches (concurrency = 1, 1200ms spacing)
    const fetchedDetails = await mapWithConcurrency(
      toFetchDetails,
      1,
      async (summary) => {
        const shortcode = String(summary.shortcode ?? summary.id ?? "").trim();
        const detailUrl = buildWorkableV2DetailUrl(slug, shortcode);
        try {
          const detail = await fetchJsonWithRetry<WorkableV2DetailJob>(detailUrl, reqOpts);
          if (!detail || typeof detail !== "object") {
            throw new Error(`Malformed Workable v2 detail response from ${detailUrl}`);
          }
          return parseWorkableV2Detail(slug, summary, detail);
        } catch (error) {
          if (isNotFoundError(error)) {
            return null;
          }
          throw error;
        }
      },
      {
        delayMs: this.fetchOptions.sleepImpl ? 0 : WORKABLE_DETAIL_DELAY_MS,
        sleepImpl: this.fetchOptions.sleepImpl,
      },
    );

    const jobs = fetchedDetails.filter((job): job is RawATSJob => job !== null);
    return { jobs, unchangedExternalIds };
  }
}

export const workableAdapter = new WorkableAdapter();
