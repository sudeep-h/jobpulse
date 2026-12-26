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

const PAGE_SIZE = 100;
const MAX_PAGES = 20; // Hard safety cap: 2,000 jobs per company
const DETAIL_CONCURRENCY = 3;
const DETAIL_DELAY_MS = 200;

interface SmartRecruitersLocation {
  city?: string | null;
  region?: string | null;
  country?: string | null;
  remote?: boolean | null;
  hybrid?: boolean | null;
  fullLocation?: string | null;
}

interface SmartRecruitersLabeled {
  id?: string | null;
  label?: string | null;
}

export interface SmartRecruitersSummaryPosting {
  id?: string | number;
  uuid?: string;
  name?: string;
  releasedDate?: string | null;
  location?: SmartRecruitersLocation | null;
  department?: SmartRecruitersLabeled | null;
  typeOfEmployment?: SmartRecruitersLabeled | null;
  experienceLevel?: SmartRecruitersLabeled | null;
  ref?: string | null;
}

export interface SmartRecruitersListResponse {
  offset?: number;
  limit?: number;
  totalFound?: number;
  content?: SmartRecruitersSummaryPosting[];
}

interface SmartRecruitersSection {
  title?: string | null;
  text?: string | null;
}

export interface SmartRecruitersDetailPayload {
  id?: string | number;
  uuid?: string;
  name?: string;
  releasedDate?: string | null;
  postingUrl?: string | null;
  applyUrl?: string | null;
  location?: SmartRecruitersLocation | null;
  department?: SmartRecruitersLabeled | null;
  typeOfEmployment?: SmartRecruitersLabeled | null;
  jobAd?: {
    sections?: {
      companyDescription?: SmartRecruitersSection | null;
      jobDescription?: SmartRecruitersSection | null;
      qualifications?: SmartRecruitersSection | null;
      additionalInformation?: SmartRecruitersSection | null;
    } | null;
  } | null;
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatLocation(loc: SmartRecruitersLocation | null | undefined): string {
  if (!loc) return "Unspecified";
  if (loc.fullLocation?.trim()) {
    return loc.fullLocation.trim();
  }
  const parts = [loc.city?.trim(), loc.region?.trim(), loc.country?.trim()?.toUpperCase()].filter(
    (p): p is string => Boolean(p),
  );
  if (parts.length > 0) {
    return parts.join(", ");
  }
  if (loc.remote === true) {
    return "Remote";
  }
  return "Unspecified";
}

function resolveWorkplaceType(loc: SmartRecruitersLocation | null | undefined): string | null {
  if (loc?.hybrid === true) return "hybrid";
  if (loc?.remote === true) return "remote";
  return null;
}

function stitchJobAdSections(detail: SmartRecruitersDetailPayload): {
  descriptionText: string;
  descriptionHtml: string | null;
} {
  const sections = detail.jobAd?.sections;
  if (!sections) {
    return { descriptionText: "", descriptionHtml: null };
  }

  const ordered = [
    sections.companyDescription,
    sections.jobDescription,
    sections.qualifications,
    sections.additionalInformation,
  ];

  const htmlParts: string[] = [];
  const textParts: string[] = [];

  for (const section of ordered) {
    if (!section) continue;
    const rawText = section.text?.trim() ?? "";
    const heading = section.title?.trim() ?? "";
    if (!rawText) continue;

    htmlParts.push(heading ? `<h3>${heading}</h3>\n${rawText}` : rawText);
    const plain = htmlToPlainText(rawText);
    if (plain) {
      textParts.push(heading ? `${heading}\n${plain}` : plain);
    }
  }

  return {
    descriptionText: textParts.join("\n\n").trim(),
    descriptionHtml: htmlParts.length > 0 ? htmlParts.join("\n\n") : null,
  };
}

export function buildSmartRecruitersListUrl(
  slug: string,
  offset = 0,
  limit = PAGE_SIZE,
): string {
  return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=${limit}&offset=${offset}`;
}

export function buildSmartRecruitersFeedUrl(slug: string): string {
  return buildSmartRecruitersListUrl(slug, 0, PAGE_SIZE);
}

export function buildSmartRecruitersDetailUrl(slug: string, postingId: string): string {
  return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings/${encodeURIComponent(postingId)}`;
}

export function buildSmartRecruitersPublicUrl(slug: string, postingId: string): string {
  return `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(postingId)}`;
}

/** Determine whether an active job requires a fresh /detail fetch. */
export function shouldFetchSmartRecruitersDetail(
  summary: SmartRecruitersSummaryPosting,
  existing: ExistingActiveJobSnapshot | undefined,
): boolean {
  if (!existing) return true;
  if (!existing.hasDescription) return true;

  const releasedDate = parseOptionalDate(summary.releasedDate);
  if (!releasedDate) return false;

  const reference = existing.publishedAt ?? existing.updatedAt;
  if (!reference) return true;

  return releasedDate.getTime() > reference.getTime();
}

/** Parse a SmartRecruiters detail payload (with summary fallback) into a RawATSJob. */
export function parseSmartRecruitersDetail(
  slug: string,
  summary: SmartRecruitersSummaryPosting,
  detail: SmartRecruitersDetailPayload,
): RawATSJob | null {
  const id = String(detail.id ?? summary.id ?? "").trim();
  const title = (detail.name ?? summary.name ?? "").trim();
  if (!id || !title) {
    return null;
  }

  const locationObj = detail.location ?? summary.location;
  const publicUrl = buildSmartRecruitersPublicUrl(slug, id);
  const jobUrl = detail.postingUrl?.trim() || publicUrl;
  const applyUrl = detail.applyUrl?.trim() || jobUrl;
  const { descriptionText, descriptionHtml } = stitchJobAdSections(detail);
  const releasedDate = parseOptionalDate(detail.releasedDate ?? summary.releasedDate);

  return {
    externalJobId: id,
    title,
    location: formatLocation(locationObj),
    descriptionText,
    descriptionHtml,
    jobUrl,
    applyUrl,
    department: detail.department?.label?.trim() || summary.department?.label?.trim() || null,
    team: null,
    office: null,
    employmentTypeRaw:
      detail.typeOfEmployment?.label?.trim() || summary.typeOfEmployment?.label?.trim() || null,
    workplaceTypeRaw: resolveWorkplaceType(locationObj),
    isRemoteHint: typeof locationObj?.remote === "boolean" ? locationObj.remote : null,
    publishedAt: releasedDate,
    updatedAt: releasedDate,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryInterval: null,
  };
}

export class SmartRecruitersAdapter implements ATSAdapter {
  public readonly provider = "SMARTRECRUITERS" as const;
  public readonly supportsDiffFetch = true;

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  async fetchJobs(
    source: JobSourceConfig,
    context?: FetchJobsContext,
  ): Promise<FetchJobsResult> {
    const slug = source.boardIdentifier;
    const summaries: SmartRecruitersSummaryPosting[] = [];
    const seenIds = new Set<string>();

    // 1. Fetch ALL paginated summary pages first. Any failure bubbles up to abort closure.
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const offset = page * PAGE_SIZE;
      const listUrl = buildSmartRecruitersListUrl(slug, offset, PAGE_SIZE);
      const payload = await fetchJsonWithRetry<SmartRecruitersListResponse>(
        listUrl,
        this.fetchOptions,
      );

      if (!payload || typeof payload !== "object" || !Array.isArray(payload.content)) {
        throw new Error(`Malformed SmartRecruiters list response from ${listUrl}`);
      }

      const content = payload.content;
      for (const item of content) {
        if (!item || item.id === undefined || item.id === null) continue;
        const id = String(item.id).trim();
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        summaries.push(item);
      }

      if (content.length === 0) break;
      if (typeof payload.totalFound === "number") {
        if (offset + content.length >= payload.totalFound) break;
      } else if (content.length < PAGE_SIZE) {
        break;
      }
    }

    // 2. Diff-first + India-first partition: skip /detail for non-India and unchanged active jobs
    const existingActiveJobs = context?.existingActiveJobs;
    const indiaOnly = context?.indiaOnly ?? isIndiaOnlyEnabled();
    const toFetchDetails: SmartRecruitersSummaryPosting[] = [];
    const unchangedExternalIds: string[] = [];

    for (const summary of summaries) {
      if (
        indiaOnly &&
        !isIndiaRelevantJob({
          title: summary.name,
          location: formatLocation(summary.location),
          country: summary.location?.country,
          isRemote: summary.location?.remote,
          workMode: resolveWorkplaceType(summary.location),
        })
      ) {
        continue;
      }
      const id = String(summary.id).trim();
      const existing = existingActiveJobs?.get(id);
      if (shouldFetchSmartRecruitersDetail(summary, existing)) {
        toFetchDetails.push(summary);
      } else {
        unchangedExternalIds.push(id);
      }
    }

    // 3. Fetch /detail only for new, reopened, updated, or missing-description jobs
    const fetchedDetails = await mapWithConcurrency(
      toFetchDetails,
      DETAIL_CONCURRENCY,
      async (summary) => {
        const id = String(summary.id).trim();
        const detailUrl = buildSmartRecruitersDetailUrl(slug, id);
        try {
          const detail = await fetchJsonWithRetry<SmartRecruitersDetailPayload>(
            detailUrl,
            this.fetchOptions,
          );
          if (!detail || typeof detail !== "object") {
            throw new Error(`Malformed SmartRecruiters detail response from ${detailUrl}`);
          }
          return parseSmartRecruitersDetail(slug, summary, detail);
        } catch (error) {
          // Posting was removed between list and detail call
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

export const smartRecruitersAdapter = new SmartRecruitersAdapter();
