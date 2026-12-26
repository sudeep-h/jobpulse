import { htmlToPlainText } from "@/ingestion/html";
import { fetchJsonWithRetry, type FetchJsonOptions } from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

interface BreezyLocation {
  name?: string | null;
  city?: string | null;
  state?: { name?: string | null; id?: string | null } | null;
  country?: { name?: string | null; id?: string | null } | null;
  is_remote?: boolean | null;
  is_hybrid?: boolean | null;
}

interface BreezyNamed {
  id?: string | null;
  name?: string | null;
}

export interface BreezyPositionPayload {
  id?: string | number | null;
  friendly_id?: string | null;
  name?: string | null;
  url?: string | null;
  apply_url?: string | null;
  published_date?: string | null;
  creation_date?: string | null;
  description?: string | null;
  department?: string | null;
  category?: BreezyNamed | null;
  type?: BreezyNamed | null;
  location?: BreezyLocation | null;
  locations?: BreezyLocation[] | null;
  salary?: string | null;
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatBreezyLocation(loc: BreezyLocation | null | undefined): string {
  if (!loc) return "";
  if (loc.name?.trim()) return loc.name.trim();
  const parts = [
    loc.city?.trim(),
    loc.state?.name?.trim(),
    loc.country?.name?.trim(),
  ].filter((p): p is string => Boolean(p));
  if (parts.length > 0) return parts.join(", ");
  if (loc.is_remote === true) return "Remote";
  return "";
}

export function buildBreezyFeedUrl(slug: string): string {
  return `https://${encodeURIComponent(slug)}.breezy.hr/json?verbose=true`;
}

/** Parse a raw Breezy HR JSON feed into canonical RawATSJob records. */
export function parseBreezyPayload(payload: unknown): RawATSJob[] {
  if (!Array.isArray(payload)) {
    throw new Error("Malformed Breezy HR response: expected JSON array");
  }

  const results: RawATSJob[] = [];
  for (const pos of payload as BreezyPositionPayload[]) {
    if (!pos || !pos.name?.trim()) continue;
    const externalId = String(pos.id ?? pos.friendly_id ?? "").trim();
    const jobUrl = pos.url?.trim();
    if (!externalId || !jobUrl) continue;

    const applyUrl = pos.apply_url?.trim() || jobUrl;
    const primaryLocation = formatBreezyLocation(pos.location);
    const secondaryLocations = Array.isArray(pos.locations)
      ? pos.locations
          .map((loc) => formatBreezyLocation(loc))
          .filter((loc) => Boolean(loc) && loc !== primaryLocation)
      : [];

    const location =
      primaryLocation ||
      secondaryLocations[0] ||
      (pos.location?.is_remote ? "Remote" : "Unspecified");

    const workplaceTypeRaw = pos.location?.is_hybrid
      ? "hybrid"
      : pos.location?.is_remote
        ? "remote"
        : null;

    const rawDesc = pos.description?.trim() ?? "";

    results.push({
      externalJobId: externalId,
      title: pos.name.trim(),
      location,
      secondaryLocations,
      descriptionText: rawDesc ? htmlToPlainText(rawDesc) : "",
      descriptionHtml: rawDesc || null,
      jobUrl,
      applyUrl,
      department: pos.department?.trim() || pos.category?.name?.trim() || null,
      team: null,
      office: null,
      employmentTypeRaw: pos.type?.name?.trim() || null,
      workplaceTypeRaw,
      isRemoteHint:
        typeof pos.location?.is_remote === "boolean" ? pos.location.is_remote : null,
      publishedAt: parseOptionalDate(pos.published_date ?? pos.creation_date),
      updatedAt: null,
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: null,
      salaryInterval: null,
    });
  }

  return results;
}

export class BreezyAdapter implements ATSAdapter {
  public readonly provider = "BREEZY" as const;

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildBreezyFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<BreezyPositionPayload[]>(url, this.fetchOptions);
    return parseBreezyPayload(payload);
  }
}

export const breezyAdapter = new BreezyAdapter();
