import { buildAshbyFeedUrl } from "@/ingestion/adapters/ashby";
import { buildBreezyFeedUrl } from "@/ingestion/adapters/breezy";
import { buildGreenhouseFeedUrl } from "@/ingestion/adapters/greenhouse";
import { buildLeverFeedUrl } from "@/ingestion/adapters/lever";
import { buildPinpointFeedUrl } from "@/ingestion/adapters/pinpoint";
import { buildRecruiteeFeedUrl } from "@/ingestion/adapters/recruitee";
import { buildRipplingFeedUrl } from "@/ingestion/adapters/rippling";
import { buildSmartRecruitersFeedUrl } from "@/ingestion/adapters/smartrecruiters";
import { buildWorkableFeedUrl } from "@/ingestion/adapters/workable";
import { ATS_PROVIDERS, type SupportedAtsProvider } from "@/ingestion/types";

export interface RawBoardCsvRow {
  provider: SupportedAtsProvider;
  slug: string;
  companyName: string;
  openJobs: number;
  boardUrl: string;
  apiUrl: string;
}

const PROVIDER_MAP: Record<string, SupportedAtsProvider> = {
  greenhouse: "GREENHOUSE",
  lever: "LEVER",
  ashby: "ASHBY",
  smartrecruiters: "SMARTRECRUITERS",
  workable: "WORKABLE",
  recruitee: "RECRUITEE",
  rippling: "RIPPLING",
  breezy: "BREEZY",
  breezyhr: "BREEZY",
  "breezy-hr": "BREEZY",
  pinpoint: "PINPOINT",
  pinpointhq: "PINPOINT",
};

/** Parse a single RFC-4180 CSV line supporting quoted fields and escaped quotes. */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      fields.push(current);
      current = "";
      continue;
    }
    current += ch;
  }

  fields.push(current);
  return fields;
}

export function normalizeCompanySlug(nameOrSlug: string): string {
  return nameOrSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Parse storesignalhq boards.csv into typed rows for the supported Wave 1 ATS providers,
 * deduplicated by (provider, slug).
 */
export function parseBoardsCsv(
  csvText: string,
  allowedProviders: readonly SupportedAtsProvider[] = ATS_PROVIDERS,
): RawBoardCsvRow[] {
  const allowedSet = new Set<SupportedAtsProvider>(allowedProviders);
  const lines = csvText.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];

  const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const colIdx = (names: string[]): number =>
    header.findIndex((h) => names.includes(h));

  const atsIdx = colIdx(["ats", "provider", "platform"]);
  const slugIdx = colIdx(["slug", "board", "board_identifier", "company_slug"]);
  const nameIdx = colIdx(["company_name", "company", "name"]);
  const openIdx = colIdx(["open_jobs", "jobs_count", "job_count", "count"]);
  const boardUrlIdx = colIdx(["board_url", "careers_url", "url"]);
  const apiUrlIdx = colIdx(["api_url", "feed_url"]);

  if (atsIdx === -1 || slugIdx === -1) {
    throw new Error("Invalid boards.csv format: missing ats/slug columns");
  }

  const seen = new Set<string>();
  const rows: RawBoardCsvRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const rawAts = (cols[atsIdx] ?? "").trim().toLowerCase();
    const provider = PROVIDER_MAP[rawAts];
    if (!provider || !allowedSet.has(provider)) continue;

    const slug = (cols[slugIdx] ?? "").trim();
    if (!slug) continue;

    const dedupeKey = `${provider}::${slug.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const openJobsRaw = openIdx >= 0 ? Number.parseInt(cols[openIdx] ?? "0", 10) : 0;
    const openJobs = Number.isFinite(openJobsRaw) && openJobsRaw > 0 ? openJobsRaw : 0;
    const companyName = (nameIdx >= 0 ? cols[nameIdx] : slug)?.trim() || slug;
    const boardUrl = (boardUrlIdx >= 0 ? cols[boardUrlIdx] : "")?.trim() || "";
    const apiUrl = (apiUrlIdx >= 0 ? cols[apiUrlIdx] : "")?.trim() || "";

    rows.push({ provider, slug, companyName, openJobs, boardUrl, apiUrl });
  }

  return rows;
}

/**
 * Select the top N largest boards per provider sorted by open_jobs descending.
 */
export function selectTopBoardsPerProvider(
  rows: readonly RawBoardCsvRow[],
  limitPerProvider: number,
  providers: readonly SupportedAtsProvider[],
): Map<SupportedAtsProvider, RawBoardCsvRow[]> {
  const safeLimit = Math.max(1, limitPerProvider);
  const grouped = new Map<SupportedAtsProvider, RawBoardCsvRow[]>();

  for (const provider of providers) {
    const candidates = rows
      .filter((r) => r.provider === provider)
      .sort((a, b) => b.openJobs - a.openJobs || a.slug.localeCompare(b.slug))
      .slice(0, safeLimit);
    grouped.set(provider, candidates);
  }

  return grouped;
}

export function buildCanonicalFeedUrl(provider: SupportedAtsProvider, slug: string): string {
  switch (provider) {
    case "GREENHOUSE":
      return buildGreenhouseFeedUrl(slug);
    case "LEVER":
      return buildLeverFeedUrl(slug);
    case "ASHBY":
      return buildAshbyFeedUrl(slug);
    case "SMARTRECRUITERS":
      return buildSmartRecruitersFeedUrl(slug);
    case "WORKABLE":
      return buildWorkableFeedUrl(slug);
    case "RECRUITEE":
      return buildRecruiteeFeedUrl(slug);
    case "RIPPLING":
      return buildRipplingFeedUrl(slug);
    case "BREEZY":
      return buildBreezyFeedUrl(slug);
    case "PINPOINT":
      return buildPinpointFeedUrl(slug);
  }
}

export function buildLightweightProbeUrl(provider: SupportedAtsProvider, slug: string): string {
  switch (provider) {
    case "GREENHOUSE":
      return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`;
    case "LEVER":
      return `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;
    case "ASHBY":
      return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;
    case "SMARTRECRUITERS":
      return `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=100&offset=0`;
    case "WORKABLE":
      return `https://apply.workable.com/api/v3/accounts/${encodeURIComponent(slug)}/jobs`;
    case "RECRUITEE":
      return `https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`;
    case "RIPPLING":
      return `https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(slug)}/jobs`;
    case "BREEZY":
      return `https://${encodeURIComponent(slug)}.breezy.hr/json`;
    case "PINPOINT":
      return `https://${encodeURIComponent(slug)}.pinpointhq.com/postings.json`;
  }
}
