import { htmlToPlainText } from "@/ingestion/html";
import {
  fetchJsonWithRetry,
  RequestThrottle,
  type FetchJsonOptions,
} from "@/ingestion/http";
import type { ATSAdapter, JobSourceConfig, RawATSJob } from "@/ingestion/types";

const WORKABLE_MIN_DELAY_MS = 350;
// Workable throttles bursts aggressively: enforce strict 1-at-a-time pacing >= 350ms
const workableThrottle = new RequestThrottle(1, WORKABLE_MIN_DELAY_MS);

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
  department?: string | null;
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

function buildWorkableDescription(job: WorkableJobPayload): {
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

export function buildWorkablePublicUrl(slug: string, shortcode: string): string {
  return `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(shortcode)}/`;
}

/** Parse a raw Workable widget API response into canonical RawATSJob records. */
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
      department: job.department?.trim() || null,
      team: null,
      office: null,
      employmentTypeRaw: job.employment_type?.trim() || null,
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

  constructor(private readonly fetchOptions: FetchJsonOptions = {}) {}

  async fetchJobs(source: JobSourceConfig): Promise<RawATSJob[]> {
    const url = source.feedUrl || buildWorkableFeedUrl(source.boardIdentifier);
    const payload = await fetchJsonWithRetry<WorkableBoardResponse>(url, {
      ...this.fetchOptions,
      throttle:
        this.fetchOptions.throttle !== undefined
          ? this.fetchOptions.throttle
          : this.fetchOptions.fetchImpl
            ? false
            : workableThrottle,
    });
    return parseWorkablePayload(payload, source.boardIdentifier);
  }
}

export const workableAdapter = new WorkableAdapter();
