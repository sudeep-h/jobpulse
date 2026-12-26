import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import {
  buildCanonicalFeedUrl,
  buildLightweightProbeUrl,
  normalizeCompanySlug,
  parseBoardsCsv,
  selectTopBoardsPerProvider,
  type RawBoardCsvRow,
} from "@/ingestion/discovery";
import { DEFAULT_USER_AGENT, mapWithConcurrency } from "@/ingestion/http";
import { isIndiaRelevantJob } from "@/ingestion/india-filter";
import type { VerifiedCompanySource } from "@/ingestion/registry";
import { ATS_PROVIDERS, type SupportedAtsProvider } from "@/ingestion/types";

loadEnvConfig(process.cwd());

const BOARDS_CSV_URL =
  "https://raw.githubusercontent.com/storesignalhq/ats-job-boards/main/boards.csv";
const CACHE_DIR = path.join(process.cwd(), ".cache");
const CACHE_CSV_PATH = path.join(CACHE_DIR, "boards.csv");
const DISCOVERED_CATALOG_PATH = path.join(
  process.cwd(),
  "src",
  "ingestion",
  "discovered-catalog.json",
);
const PROBE_TIMEOUT_MS = 10_000;
const WORKABLE_DELAY_MS = 1_500;
const NON_WORKABLE_DELAY_MS = 200;
const MAX_CONSECUTIVE_429_PER_PROVIDER = 3;

interface DiscoveryOptions {
  providers: SupportedAtsProvider[];
  limitPerProvider: number;
  minIndiaJobs: number;
  saveDb: boolean;
  writeCatalog: boolean;
  refreshCache: boolean;
}

interface DiscoveredBoard {
  row: RawBoardCsvRow;
  totalOpen: number;
  indiaOpen: number;
  indiaHubs: string[];
}

function parseArgs(argv: string[]): DiscoveryOptions {
  const providerArg = argv.find((a) => a.startsWith("--providers="));
  const limitArg = argv.find((a) => a.startsWith("--limit-per-provider="));
  const minIndiaArg = argv.find((a) => a.startsWith("--min-india-jobs="));

  const validSet = new Set<string>(ATS_PROVIDERS);
  const providers: SupportedAtsProvider[] = providerArg
    ? providerArg
        .slice("--providers=".length)
        .split(",")
        .map((p) => p.trim().toUpperCase())
        .filter((p): p is SupportedAtsProvider => validSet.has(p))
    : [...ATS_PROVIDERS];

  const limitRaw = limitArg ? Number.parseInt(limitArg.split("=")[1] ?? "80", 10) : 80;
  const minIndiaRaw = minIndiaArg ? Number.parseInt(minIndiaArg.split("=")[1] ?? "1", 10) : 1;

  return {
    providers: providers.length > 0 ? providers : [...ATS_PROVIDERS],
    limitPerProvider: Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 80,
    minIndiaJobs: Number.isFinite(minIndiaRaw) && minIndiaRaw > 0 ? minIndiaRaw : 1,
    saveDb: argv.includes("--save-db"),
    writeCatalog: argv.includes("--write-catalog"),
    refreshCache: argv.includes("--refresh-cache"),
  };
}

async function loadBoardsCsv(refreshCache: boolean): Promise<string> {
  if (!refreshCache && existsSync(CACHE_CSV_PATH)) {
    console.log(`Using cached boards CSV: ${CACHE_CSV_PATH}`);
    return readFileSync(CACHE_CSV_PATH, "utf8");
  }

  console.log(`Downloading ${BOARDS_CSV_URL} ...`);
  const response = await fetch(BOARDS_CSV_URL, {
    headers: { "User-Agent": DEFAULT_USER_AGENT },
  });
  if (!response.ok) {
    if (existsSync(CACHE_CSV_PATH)) {
      console.warn(`Download failed (HTTP ${response.status}); falling back to ${CACHE_CSV_PATH}`);
      return readFileSync(CACHE_CSV_PATH, "utf8");
    }
    throw new Error(`Failed to download boards.csv: HTTP ${response.status}`);
  }

  const text = await response.text();
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(CACHE_CSV_PATH, text, "utf8");
  return text;
}

function detectHubsFromLocations(locations: string[]): string[] {
  const hubs = new Set<string>();
  const checks: Array<[string, RegExp]> = [
    ["Bengaluru", /\b(bengaluru|bangalore|blr)\b/i],
    ["Hyderabad", /\bhyderabad\b/i],
    ["Pune", /\bpune\b/i],
    ["Mumbai", /\b(mumbai|navi mumbai|thane)\b/i],
    ["Chennai", /\bchennai\b/i],
    ["Gurugram", /\b(gurugram|gurgaon)\b/i],
    ["Noida", /\bnoida\b/i],
    ["New Delhi", /\b(new delhi|delhi)\b/i],
    ["Kolkata", /\bkolkata\b/i],
    ["Ahmedabad", /\bahmedabad\b/i],
    ["Kochi", /\bkochi\b/i],
    ["Remote", /\b(remote|worldwide|anywhere)\b/i],
  ];
  for (const loc of locations) {
    for (const [label, re] of checks) {
      if (re.test(loc)) hubs.add(label);
    }
  }
  return Array.from(hubs).slice(0, 6);
}

function countIndiaJobs(
  provider: SupportedAtsProvider,
  payload: unknown,
): { totalOpen: number; indiaOpen: number; indiaHubs: string[] } {
  const matchedLocations: string[] = [];
  let totalOpen = 0;
  let indiaOpen = 0;

  const check = (candidate: {
    title?: string | null;
    location?: string | null;
    secondaryLocations?: string[];
    country?: string | null;
    isRemote?: boolean | null;
    workMode?: string | null;
  }) => {
    totalOpen += 1;
    if (isIndiaRelevantJob(candidate)) {
      indiaOpen += 1;
      if (candidate.location) matchedLocations.push(candidate.location);
      if (candidate.country) matchedLocations.push(candidate.country);
      for (const sec of candidate.secondaryLocations ?? []) {
        matchedLocations.push(sec);
      }
    }
  };

  if (provider === "GREENHOUSE") {
    const jobs = Array.isArray((payload as { jobs?: unknown[] })?.jobs)
      ? ((payload as { jobs: Array<{ title?: string; location?: { name?: string } }> }).jobs)
      : [];
    for (const j of jobs) check({ title: j.title, location: j.location?.name });
  } else if (provider === "LEVER") {
    const jobs = Array.isArray(payload)
      ? (payload as Array<{
          text?: string;
          categories?: { location?: string };
          country?: string;
          workplaceType?: string;
        }>)
      : [];
    for (const j of jobs) {
      check({
        title: j.text,
        location: j.categories?.location,
        country: j.country,
        workMode: j.workplaceType,
        isRemote: j.workplaceType?.toLowerCase() === "remote",
      });
    }
  } else if (provider === "ASHBY") {
    const jobs = Array.isArray((payload as { jobs?: unknown[] })?.jobs)
      ? ((payload as {
          jobs: Array<{
            title?: string;
            isListed?: boolean;
            location?: string;
            secondaryLocations?: Array<{ location?: string }>;
            isRemote?: boolean;
            workplaceType?: string;
          }>;
        }).jobs.filter((j) => j.isListed !== false))
      : [];
    for (const j of jobs) {
      check({
        title: j.title,
        location: j.location,
        secondaryLocations: (j.secondaryLocations ?? []).map((s) => s.location ?? "").filter(Boolean),
        isRemote: j.isRemote,
        workMode: j.workplaceType,
      });
    }
  } else if (provider === "SMARTRECRUITERS") {
    const data = payload as {
      totalFound?: number;
      content?: Array<{
        name?: string;
        location?: { city?: string; region?: string; country?: string; remote?: boolean; hybrid?: boolean };
      }>;
    };
    const items = Array.isArray(data?.content) ? data.content : [];
    for (const j of items) {
      const loc = [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(", ");
      check({
        title: j.name,
        location: loc,
        country: j.location?.country,
        isRemote: j.location?.remote,
        workMode: j.location?.hybrid ? "hybrid" : j.location?.remote ? "remote" : null,
      });
    }
    if (typeof data?.totalFound === "number" && data.totalFound > totalOpen) {
      totalOpen = data.totalFound;
    }
  } else if (provider === "WORKABLE") {
    const data = payload as {
      total?: number;
      results?: Array<{
        title?: string;
        remote?: boolean;
        workplace?: string;
        location?: { city?: string; region?: string; country?: string; countryCode?: string };
        locations?: Array<{ city?: string; region?: string; country?: string; hidden?: boolean }>;
      }>;
    };
    const items = Array.isArray(data?.results) ? data.results : [];
    for (const j of items) {
      const loc = [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(", ");
      const sec = (j.locations ?? [])
        .filter((l) => !l.hidden)
        .map((l) => [l.city, l.region, l.country].filter(Boolean).join(", "))
        .filter(Boolean);
      check({
        title: j.title,
        location: loc,
        secondaryLocations: sec,
        country: j.location?.country ?? j.location?.countryCode,
        isRemote: j.remote,
        workMode: j.workplace,
      });
    }
    if (typeof data?.total === "number" && data.total > totalOpen) {
      totalOpen = data.total;
    }
  } else if (provider === "RECRUITEE") {
    const offers = Array.isArray((payload as { offers?: unknown[] })?.offers)
      ? ((payload as {
          offers: Array<{
            title?: string;
            location?: string;
            city?: string;
            country?: string;
            remote?: boolean;
            hybrid?: boolean;
            status?: string;
          }>;
        }).offers.filter((o) => !o.status || o.status.toLowerCase() === "published"))
      : [];
    for (const o of offers) {
      check({
        title: o.title,
        location: o.location || [o.city, o.country].filter(Boolean).join(", "),
        country: o.country,
        isRemote: o.remote,
        workMode: o.hybrid ? "hybrid" : o.remote ? "remote" : null,
      });
    }
  } else if (provider === "RIPPLING") {
    const list = Array.isArray(payload)
      ? (payload as Array<{ name?: string; workLocation?: { label?: string; name?: string } | string }>)
      : Array.isArray((payload as { jobs?: unknown[] })?.jobs)
        ? ((payload as {
            jobs: Array<{ name?: string; workLocation?: { label?: string; name?: string } | string }>;
          }).jobs)
        : [];
    for (const j of list) {
      const loc =
        typeof j.workLocation === "string"
          ? j.workLocation
          : j.workLocation?.label || j.workLocation?.name || "";
      check({ title: j.name, location: loc });
    }
  } else if (provider === "BREEZY") {
    const positions = Array.isArray(payload)
      ? (payload as Array<{
          name?: string;
          location?: { name?: string; city?: string; country?: { name?: string }; is_remote?: boolean };
        }>)
      : [];
    for (const p of positions) {
      check({
        title: p.name,
        location: p.location?.name || [p.location?.city, p.location?.country?.name].filter(Boolean).join(", "),
        country: p.location?.country?.name,
        isRemote: p.location?.is_remote,
      });
    }
  } else if (provider === "PINPOINT") {
    const items = Array.isArray((payload as { data?: unknown[] })?.data)
      ? ((payload as {
          data: Array<{
            title?: string;
            workplace_type?: string;
            workplace_type_text?: string;
            location?: { name?: string; city?: string; country?: string };
          }>;
        }).data)
      : [];
    for (const p of items) {
      check({
        title: p.title,
        location: p.location?.name || [p.location?.city, p.location?.country].filter(Boolean).join(", "),
        country: p.location?.country,
        workMode: p.workplace_type_text ?? p.workplace_type,
        isRemote: (p.workplace_type ?? "").toLowerCase().includes("remote"),
      });
    }
  }

  return { totalOpen, indiaOpen, indiaHubs: detectHubsFromLocations(matchedLocations) };
}

async function probeBoard(
  row: RawBoardCsvRow,
): Promise<{ ok: boolean; status: number | "ERR"; totalOpen: number; indiaOpen: number; indiaHubs: string[] }> {
  const url = buildLightweightProbeUrl(row.provider, row.slug);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const isWorkable = row.provider === "WORKABLE";
    const response = await fetch(url, {
      method: isWorkable ? "POST" : "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": DEFAULT_USER_AGENT,
        ...(isWorkable ? { "Content-Type": "application/json" } : {}),
      },
      ...(isWorkable
        ? {
            body: JSON.stringify({
              query: "",
              location: [],
              department: [],
              worktype: [],
              remote: [],
            }),
          }
        : {}),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, status: response.status, totalOpen: 0, indiaOpen: 0, indiaHubs: [] };
    }

    const payload = (await response.json()) as unknown;
    const { totalOpen, indiaOpen, indiaHubs } = countIndiaJobs(row.provider, payload);
    return { ok: true, status: 200, totalOpen, indiaOpen, indiaHubs };
  } catch {
    return { ok: false, status: "ERR", totalOpen: 0, indiaOpen: 0, indiaHubs: [] };
  } finally {
    clearTimeout(timer);
  }
}

function toVerifiedCatalogEntry(discovered: DiscoveredBoard): VerifiedCompanySource {
  const { row, indiaHubs } = discovered;
  const slug = normalizeCompanySlug(row.companyName || row.slug) || normalizeCompanySlug(row.slug);
  const feedUrl = buildCanonicalFeedUrl(row.provider, row.slug);
  const careersUrl = row.boardUrl || feedUrl;
  return {
    companyName: row.companyName,
    slug,
    websiteUrl: careersUrl,
    careersUrl,
    headquartersCity: indiaHubs[0] ?? "Remote",
    indiaHubs: indiaHubs.length > 0 ? indiaHubs : ["Remote"],
    industry: "Technology",
    provider: row.provider,
    boardIdentifier: row.slug,
    feedUrl,
    verificationStatus: "VERIFIED",
    pollingIntervalMinutes: 60,
    complianceStatus: "APPROVED",
  };
}

async function saveDiscoveredToDb(entries: VerifiedCompanySource[]): Promise<number> {
  const prisma = new PrismaClient();
  let upserted = 0;
  try {
    for (const entry of entries) {
      const company = await prisma.company.upsert({
        where: { slug: entry.slug },
        update: {
          name: entry.companyName,
          careersUrl: entry.careersUrl,
          indiaHubs: entry.indiaHubs,
          isVerified: true,
        },
        create: {
          name: entry.companyName,
          slug: entry.slug,
          websiteUrl: entry.websiteUrl,
          careersUrl: entry.careersUrl,
          headquartersCity: entry.headquartersCity,
          indiaHubs: entry.indiaHubs,
          industry: entry.industry,
          isVerified: true,
        },
      });

      await prisma.jobSource.upsert({
        where: {
          provider_boardIdentifier: {
            provider: entry.provider,
            boardIdentifier: entry.boardIdentifier,
          },
        },
        update: {
          companyId: company.id,
          feedUrl: entry.feedUrl,
          isActive: true,
          verificationStatus: "VERIFIED",
          complianceStatus: "APPROVED",
        },
        create: {
          companyId: company.id,
          provider: entry.provider,
          boardIdentifier: entry.boardIdentifier,
          feedUrl: entry.feedUrl,
          isActive: true,
          verificationStatus: "VERIFIED",
          pollingIntervalMinutes: entry.pollingIntervalMinutes,
          complianceStatus: "APPROVED",
        },
      });
      upserted += 1;
    }
    return upserted;
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const csvText = await loadBoardsCsv(opts.refreshCache);
  const rows = parseBoardsCsv(csvText, opts.providers);
  const grouped = selectTopBoardsPerProvider(rows, opts.limitPerProvider, opts.providers);

  const discovered: DiscoveredBoard[] = [];

  const scanProvider = async (provider: SupportedAtsProvider) => {
    const candidates = grouped.get(provider) ?? [];
    const isWorkable = provider === "WORKABLE";
    const concurrency = isWorkable ? 1 : 3;
    const delayMs = isWorkable ? WORKABLE_DELAY_MS : NON_WORKABLE_DELAY_MS;
    const startedMs = Date.now();
    let consecutive429 = 0;
    let stoppedEarly429 = false;
    let scanned = 0;
    let qualified = 0;
    let indiaRoles = 0;
    const providerHits: DiscoveredBoard[] = [];

    console.log(`[${provider}] Scanning ${candidates.length} candidate boards (concurrency=${concurrency}, delay=${delayMs}ms)...`);

    if (isWorkable) {
      for (let i = 0; i < candidates.length; i += 1) {
        if (i > 0) await new Promise((r) => setTimeout(r, delayMs));
        const res = await probeBoard(candidates[i]);
        scanned += 1;
        if (res.status === 429) {
          consecutive429 += 1;
          if (consecutive429 >= MAX_CONSECUTIVE_429_PER_PROVIDER) {
            stoppedEarly429 = true;
            console.warn(`[WORKABLE] Stopping early after ${consecutive429} consecutive 429 responses`);
            break;
          }
          continue;
        }
        consecutive429 = 0;
        if (res.ok && res.indiaOpen >= opts.minIndiaJobs) {
          providerHits.push({
            row: candidates[i],
            totalOpen: res.totalOpen,
            indiaOpen: res.indiaOpen,
            indiaHubs: res.indiaHubs,
          });
          qualified += 1;
          indiaRoles += res.indiaOpen;
        }
      }
    } else {
      await mapWithConcurrency(
        candidates,
        concurrency,
        async (row) => {
          if (stoppedEarly429) return;
          const res = await probeBoard(row);
          scanned += 1;
          if (res.status === 429) {
            consecutive429 += 1;
            if (consecutive429 >= MAX_CONSECUTIVE_429_PER_PROVIDER) {
              stoppedEarly429 = true;
              console.warn(`[${provider}] Stopping early after ${consecutive429} consecutive 429 responses`);
            }
            return;
          }
          consecutive429 = 0;
          if (res.ok && res.indiaOpen >= opts.minIndiaJobs) {
            providerHits.push({
              row,
              totalOpen: res.totalOpen,
              indiaOpen: res.indiaOpen,
              indiaHubs: res.indiaHubs,
            });
            qualified += 1;
            indiaRoles += res.indiaOpen;
          }
        },
        { delayMs },
      );
    }

    const elapsedSec = ((Date.now() - startedMs) / 1000).toFixed(1);
    console.log(
      `[${provider}] Done in ${elapsedSec}s: scanned=${scanned}, qualified=${qualified}, indiaRoles=${indiaRoles}${stoppedEarly429 ? " (stopped early: 429)" : ""}`,
    );

    return { providerHits, summary: { provider, scanned, qualified, indiaRoles, stoppedEarly429 } };
  };

  const providerOutcomes = await Promise.all(opts.providers.map((provider) => scanProvider(provider)));
  const summaryRows = providerOutcomes.map((o) => o.summary);
  for (const outcome of providerOutcomes) {
    discovered.push(...outcome.providerHits);
  }

  console.log("\n=== Discovery Summary ===");
  console.table(summaryRows);

  // Deduplicate catalog entries by (provider::boardIdentifier) and company slug
  const catalogEntries: VerifiedCompanySource[] = [];
  const seenSources = new Set<string>();
  const seenSlugs = new Set<string>();

  for (const item of discovered.sort((a, b) => b.indiaOpen - a.indiaOpen)) {
    const entry = toVerifiedCatalogEntry(item);
    const sourceKey = `${entry.provider}::${entry.boardIdentifier.toLowerCase()}`;
    if (seenSources.has(sourceKey)) continue;
    let uniqueSlug = entry.slug;
    if (seenSlugs.has(uniqueSlug)) {
      uniqueSlug = `${entry.slug}-${entry.provider.toLowerCase()}`;
    }
    if (seenSlugs.has(uniqueSlug)) continue;
    seenSources.add(sourceKey);
    seenSlugs.add(uniqueSlug);
    catalogEntries.push({ ...entry, slug: uniqueSlug });
  }

  console.log(`\nTotal qualified unique boards: ${catalogEntries.length}`);

  if (opts.writeCatalog) {
    writeFileSync(DISCOVERED_CATALOG_PATH, JSON.stringify(catalogEntries, null, 2) + "\n", "utf8");
    console.log(`Wrote discovered catalog to ${DISCOVERED_CATALOG_PATH}`);
  }

  if (opts.saveDb && catalogEntries.length > 0) {
    const upserted = await saveDiscoveredToDb(catalogEntries);
    console.log(`Upserted ${upserted} discovered companies & sources into PostgreSQL.`);
  }
}

main().catch((error) => {
  console.error("Board discovery failed:", error);
  process.exitCode = 1;
});
