import { htmlToPlainText } from "@/ingestion/html";
import { fetchJsonWithRetry, type FetchJsonOptions } from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface RecruiteeLocationEntry {
  city?: string | null;
  state_name?: string | null;
  country?: string | null;
  name?: string | null;
}

export interface RecruiteeOfferPayload {
  id?: number | string | null;
  title?: string | null;
  description?: string | null;
  requirements?: string | null;
  careers_url?: string | null;
  careers_apply_url?: string | null;
  location?: string | null;
  city?: string | null;
  state_name?: string | null;
  country?: string | null;
  locations?: RecruiteeLocationEntry[] | null;
  remote?: boolean | null;
  hybrid?: boolean | null;
  on_site?: boolean | null;
  published_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  department?: string | null;
  employment_type_code?: string | null;
  employment_type?: string | null;
  status?: string | null;
}

export interface RecruiteeBoardResponse {
  offers?: RecruiteeOfferPayload[];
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

function buildRecruiteeDescription(offer: RecruiteeOfferPayload): {
  descriptionText: string;
  descriptionHtml: string | null;
} {
  const textParts: string[] = [];
  const htmlParts: string[] = [];

  if (offer.description?.trim()) {
    const plain = htmlToPlainText(offer.description);
    if (plain) textParts.push(plain);
    htmlParts.push(offer.description.trim());
  }

  if (offer.requirements?.trim()) {
    const plain = htmlToPlainText(offer.requirements);
    if (plain) textParts.push(`Requirements\n${plain}`);
    htmlParts.push(`<h3>Requirements</h3>\n${offer.requirements.trim()}`);
  }

  return {
    descriptionText: textParts.join("\n\n").trim(),
    descriptionHtml: htmlParts.length > 0 ? htmlParts.join("\n\n") : null,
  };
}

export function buildRecruiteeFeedUrl(slug: string): string {
  return `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`;
}

/** Parse a raw Recruitee offers API response into canonical RawATSJob records. */
export function parseRecruiteePayload(payload: unknown): RawATSJob[] {
  if (!payload || typeof payload !== "object") {
    throw new Error("Malformed Recruitee response: expected JSON object");
  }
  const data = payload as RecruiteeBoardResponse;
  if (!Array.isArray(data.offers)) {
    throw new Error("Malformed Recruitee response: missing offers array");
  }

  const results: RawATSJob[] = [];
  for (const offer of data.offers) {
    if (!offer || offer.id === undefined || offer.id === null || !offer.title?.trim()) {
      continue;
    }
    if (offer.status && offer.status.toLowerCase() !== "published") {
      continue;
    }

    const jobUrl = offer.careers_url?.trim() || offer.careers_apply_url?.trim();
    const applyUrl = offer.careers_apply_url?.trim() || jobUrl;
    if (!jobUrl || !applyUrl) continue;

    const primaryLocation =
      offer.location?.trim() || formatLocationParts([offer.city, offer.state_name, offer.country]);
    const extraLocations = Array.isArray(offer.locations)
      ? offer.locations
          .map((loc) =>
            loc?.name?.trim() || formatLocationParts([loc?.city, loc?.state_name, loc?.country]),
          )
          .filter(Boolean)
      : [];

    const location =
      primaryLocation || extraLocations[0] || (offer.remote === true ? "Remote" : "Unspecified");
    const secondaryLocations = extraLocations.filter((loc) => loc !== location);

    const workplaceTypeRaw = offer.hybrid
      ? "hybrid"
      : offer.remote
        ? "remote"
        : offer.on_site
          ? "onsite"
          : null;

    const { descriptionText, descriptionHtml } = buildRecruiteeDescription(offer);

    results.push({
      externalJobId: String(offer.id),
      title: offer.title.trim(),
      location,
      secondaryLocations,
      descriptionText,
      descriptionHtml,
      jobUrl,
      applyUrl,
      department: offer.department?.trim() || null,
      team: null,
      office: null,
      employmentTypeRaw: offer.employment_type_code?.trim() || offer.employment_type?.trim() || null,
      workplaceTypeRaw,
      isRemoteHint: typeof offer.remote === "boolean" ? offer.remote : null,
      publishedAt: parseOptionalDate(offer.published_at ?? offer.created_at),
      updatedAt: parseOptionalDate(offer.updated_at),
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryInterval: null,
    });
  }

  return results;
}

export class RecruiteeAdapter implements ATSAdapter {
  public readonly provider = "RECRUITEE" as const;

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildRecruiteeFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<RecruiteeBoardResponse>(url, this.fetchOptions);
    return parseRecruiteePayload(payload);
  }
}

export const recruiteeAdapter = new RecruiteeAdapter();
