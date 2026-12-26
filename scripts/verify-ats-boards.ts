import { buildAshbyFeedUrl } from "@/ingestion/adapters/ashby";
import { buildBreezyFeedUrl } from "@/ingestion/adapters/breezy";
import { buildGreenhouseFeedUrl } from "@/ingestion/adapters/greenhouse";
import { buildLeverFeedUrl } from "@/ingestion/adapters/lever";
import { buildPinpointFeedUrl } from "@/ingestion/adapters/pinpoint";
import { buildRecruiteeFeedUrl } from "@/ingestion/adapters/recruitee";
import { buildRipplingFeedUrl } from "@/ingestion/adapters/rippling";
import { buildSmartRecruitersListUrl } from "@/ingestion/adapters/smartrecruiters";
import { buildWorkableV3ListUrl } from "@/ingestion/adapters/workable";
import { DEFAULT_USER_AGENT, mapWithConcurrency } from "@/ingestion/http";
import { VERIFIED_COMPANY_SOURCES, type VerifiedCompanySource } from "@/ingestion/registry";
import type { SupportedAtsProvider } from "@/ingestion/types";

const REQUEST_TIMEOUT_MS = 12_000;
const INDIA_OR_REMOTE_PATTERN =
  /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|navi mumbai|gurugram|gurgaon|noida|chennai|delhi|kolkata|ahmedabad|kochi|jaipur|indore|chandigarh|coimbatore|remote|anywhere|worldwide|global|apac)\b/i;

export interface BoardCheckResult {
  companyName: string;
  provider: SupportedAtsProvider;
  slug: string;
  status: number | "ERR";
  totalOpen: number;
  indiaOrRemoteOpen: number;
  error?: string;
}

function getListUrl(entry: VerifiedCompanySource): string {
  switch (entry.provider) {
    case "GREENHOUSE":
      return buildGreenhouseFeedUrl(entry.boardIdentifier);
    case "LEVER":
      return buildLeverFeedUrl(entry.boardIdentifier);
    case "ASHBY":
      return buildAshbyFeedUrl(entry.boardIdentifier);
    case "SMARTRECRUITERS":
      return buildSmartRecruitersListUrl(entry.boardIdentifier, 0, 100);
    case "WORKABLE":
      return buildWorkableV3ListUrl(entry.boardIdentifier);
    case "RECRUITEE":
      return buildRecruiteeFeedUrl(entry.boardIdentifier);
    case "RIPPLING":
      return buildRipplingFeedUrl(entry.boardIdentifier);
    case "BREEZY":
      return buildBreezyFeedUrl(entry.boardIdentifier);
    case "PINPOINT":
      return buildPinpointFeedUrl(entry.boardIdentifier);
  }
}

function isIndiaOrRemote(text: string, isRemoteFlag = false): boolean {
  return isRemoteFlag || INDIA_OR_REMOTE_PATTERN.test(text);
}

function extractCounts(
  provider: SupportedAtsProvider,
  payload: unknown,
): { totalOpen: number; indiaOrRemoteOpen: number } {
  if (provider === "GREENHOUSE") {
    const jobs = Array.isArray((payload as { jobs?: unknown[] })?.jobs)
      ? ((payload as { jobs: Array<{ location?: { name?: string }; title?: string }> }).jobs)
      : [];
    return {
      totalOpen: jobs.length,
      indiaOrRemoteOpen: jobs.filter((j) =>
        isIndiaOrRemote(`${j.location?.name ?? ""} ${j.title ?? ""}`),
      ).length,
    };
  }

  if (provider === "LEVER") {
    const jobs = Array.isArray(payload)
      ? (payload as Array<{
          categories?: { location?: string };
          country?: string;
          workplaceType?: string;
          text?: string;
        }>)
      : [];
    return {
      totalOpen: jobs.length,
      indiaOrRemoteOpen: jobs.filter((j) =>
        isIndiaOrRemote(
          `${j.categories?.location ?? ""} ${j.country ?? ""} ${j.workplaceType ?? ""} ${j.text ?? ""}`,
          j.workplaceType?.toLowerCase() === "remote",
        ),
      ).length,
    };
  }

  if (provider === "ASHBY") {
    const jobs = Array.isArray((payload as { jobs?: unknown[] })?.jobs)
      ? ((payload as {
          jobs: Array<{
            isListed?: boolean;
            location?: string;
            isRemote?: boolean;
            workplaceType?: string;
            secondaryLocations?: Array<{ location?: string }>;
          }>;
        }).jobs.filter((j) => j.isListed !== false))
      : [];
    return {
      totalOpen: jobs.length,
      indiaOrRemoteOpen: jobs.filter((j) => {
        const sec = (j.secondaryLocations ?? []).map((s) => s.location ?? "").join(" ");
        return isIndiaOrRemote(
          `${j.location ?? ""} ${sec} ${j.workplaceType ?? ""}`,
          j.isRemote === true,
        );
      }).length,
    };
  }

  if (provider === "SMARTRECRUITERS") {
    const data = payload as {
      totalFound?: number;
      content?: Array<{
        location?: { city?: string; region?: string; country?: string; remote?: boolean };
        name?: string;
      }>;
    };
    const items = Array.isArray(data?.content) ? data.content : [];
    const totalOpen = typeof data?.totalFound === "number" ? data.totalFound : items.length;
    const sampleHits = items.filter((j) => {
      const loc = j.location;
      const str = `${loc?.city ?? ""} ${loc?.region ?? ""} ${loc?.country ?? ""} ${j.name ?? ""}`;
      return (
        loc?.country?.toLowerCase() === "in" ||
        isIndiaOrRemote(str, loc?.remote === true)
      );
    }).length;
    return { totalOpen, indiaOrRemoteOpen: sampleHits };
  }

  if (provider === "WORKABLE") {
    const v3Results = (payload as { results?: unknown[]; total?: number })?.results;
    if (Array.isArray(v3Results)) {
      const typed = v3Results as Array<{
        remote?: boolean;
        workplace?: string;
        location?: { city?: string; region?: string; country?: string };
        locations?: Array<{ city?: string; country?: string }>;
      }>;
      const totalOpen =
        typeof (payload as { total?: number }).total === "number"
          ? (payload as { total: number }).total
          : typed.length;
      return {
        totalOpen,
        indiaOrRemoteOpen: typed.filter((j) => {
          const extra = (j.locations ?? []).map((l) => `${l.city ?? ""} ${l.country ?? ""}`).join(" ");
          return isIndiaOrRemote(
            `${j.location?.city ?? ""} ${j.location?.region ?? ""} ${j.location?.country ?? ""} ${j.workplace ?? ""} ${extra}`,
            j.remote === true,
          );
        }).length,
      };
    }

    const jobs = Array.isArray((payload as { jobs?: unknown[] })?.jobs)
      ? ((payload as {
          jobs: Array<{
            city?: string;
            state?: string;
            country?: string;
            telecommuting?: boolean;
            workplace_type?: string;
            locations?: Array<{ city?: string; country?: string }>;
          }>;
        }).jobs)
      : [];
    return {
      totalOpen: jobs.length,
      indiaOrRemoteOpen: jobs.filter((j) => {
        const extra = (j.locations ?? []).map((l) => `${l.city ?? ""} ${l.country ?? ""}`).join(" ");
        return isIndiaOrRemote(
          `${j.city ?? ""} ${j.state ?? ""} ${j.country ?? ""} ${j.workplace_type ?? ""} ${extra}`,
          j.telecommuting === true,
        );
      }).length,
    };
  }

  if (provider === "RECRUITEE") {
    const offers = Array.isArray((payload as { offers?: unknown[] })?.offers)
      ? ((payload as {
          offers: Array<{
            location?: string;
            city?: string;
            country?: string;
            remote?: boolean;
            status?: string;
          }>;
        }).offers.filter((o) => !o.status || o.status.toLowerCase() === "published"))
      : [];
    return {
      totalOpen: offers.length,
      indiaOrRemoteOpen: offers.filter((o) =>
        isIndiaOrRemote(
          `${o.location ?? ""} ${o.city ?? ""} ${o.country ?? ""}`,
          o.remote === true,
        ),
      ).length,
    };
  }

  if (provider === "RIPPLING") {
    const list = Array.isArray(payload)
      ? (payload as Array<{
          workLocation?: { label?: string; name?: string } | string;
          name?: string;
        }>)
      : Array.isArray((payload as { jobs?: unknown[] })?.jobs)
        ? ((payload as {
            jobs: Array<{
              workLocation?: { label?: string; name?: string } | string;
              name?: string;
            }>;
          }).jobs)
        : [];
    return {
      totalOpen: list.length,
      indiaOrRemoteOpen: list.filter((j) => {
        const loc =
          typeof j.workLocation === "string"
            ? j.workLocation
            : `${j.workLocation?.label ?? ""} ${j.workLocation?.name ?? ""}`;
        return isIndiaOrRemote(`${loc} ${j.name ?? ""}`);
      }).length,
    };
  }

  if (provider === "BREEZY") {
    const positions = Array.isArray(payload)
      ? (payload as Array<{
          name?: string;
          location?: {
            name?: string;
            city?: string;
            country?: { name?: string };
            is_remote?: boolean;
          };
        }>)
      : [];
    return {
      totalOpen: positions.length,
      indiaOrRemoteOpen: positions.filter((p) =>
        isIndiaOrRemote(
          `${p.location?.name ?? ""} ${p.location?.city ?? ""} ${p.location?.country?.name ?? ""} ${p.name ?? ""}`,
          p.location?.is_remote === true,
        ),
      ).length,
    };
  }

  if (provider === "PINPOINT") {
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
    return {
      totalOpen: items.length,
      indiaOrRemoteOpen: items.filter((p) =>
        isIndiaOrRemote(
          `${p.location?.name ?? ""} ${p.location?.city ?? ""} ${p.location?.country ?? ""} ${p.workplace_type ?? ""} ${p.workplace_type_text ?? ""} ${p.title ?? ""}`,
          (p.workplace_type ?? "").toLowerCase().includes("remote"),
        ),
      ).length,
    };
  }

  return { totalOpen: 0, indiaOrRemoteOpen: 0 };
}

async function checkBoard(entry: VerifiedCompanySource): Promise<BoardCheckResult> {
  const url = getListUrl(entry);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const isWorkableV3 = entry.provider === "WORKABLE";
    let response = await fetch(url, {
      method: isWorkableV3 ? "POST" : "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": DEFAULT_USER_AGENT,
        ...(isWorkableV3 ? { "Content-Type": "application/json" } : {}),
      },
      ...(isWorkableV3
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

    if (isWorkableV3 && response.status === 404) {
      response = await fetch(
        `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(entry.boardIdentifier)}?details=false`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            "User-Agent": DEFAULT_USER_AGENT,
          },
          signal: controller.signal,
        },
      );
    }

    if (!response.ok) {
      return {
        companyName: entry.companyName,
        provider: entry.provider,
        slug: entry.boardIdentifier,
        status: response.status,
        totalOpen: 0,
        indiaOrRemoteOpen: 0,
      };
    }

    const payload = (await response.json()) as unknown;
    const { totalOpen, indiaOrRemoteOpen } = extractCounts(entry.provider, payload);
    return {
      companyName: entry.companyName,
      provider: entry.provider,
      slug: entry.boardIdentifier,
      status: response.status,
      totalOpen,
      indiaOrRemoteOpen,
    };
  } catch (error) {
    return {
      companyName: entry.companyName,
      provider: entry.provider,
      slug: entry.boardIdentifier,
      status: "ERR",
      totalOpen: 0,
      indiaOrRemoteOpen: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

function formatRow(cols: string[], widths: number[]): string {
  return cols.map((col, idx) => col.padEnd(widths[idx])).join(" | ");
}

async function main() {
  const args = process.argv.slice(2);
  const strict = args.includes("--strict");
  const providerArg = args.find((a) => a.startsWith("--provider="));
  const filterProvider = providerArg?.split("=")[1]?.trim().toUpperCase();

  const targets = filterProvider
    ? VERIFIED_COMPANY_SOURCES.filter((s) => s.provider === filterProvider)
    : VERIFIED_COMPANY_SOURCES;

  if (targets.length === 0) {
    console.error(`No configured boards found${filterProvider ? ` for provider ${filterProvider}` : ""}.`);
    process.exitCode = 1;
    return;
  }

  const workableTargets = targets.filter((s) => s.provider === "WORKABLE");
  const otherTargets = targets.filter((s) => s.provider !== "WORKABLE");

  const [otherResults, workableResults] = await Promise.all([
    mapWithConcurrency(otherTargets, 2, checkBoard, { delayMs: 400 }),
    mapWithConcurrency(workableTargets, 1, checkBoard, { delayMs: 1_500 }),
  ]);
  const results = [...otherResults, ...workableResults];

  const header = ["Company", "Provider", "Slug", "HTTP Status", "Total Open", "India/Remote Open"];
  const rows = results.map((r) => [
    r.companyName,
    r.provider,
    r.slug,
    String(r.status),
    String(r.totalOpen),
    String(r.indiaOrRemoteOpen),
  ]);

  const widths = header.map((h, idx) =>
    Math.max(h.length, ...rows.map((row) => row[idx].length)),
  );

  console.log(formatRow(header, widths));
  console.log(widths.map((w) => "-".repeat(w)).join("-|-"));
  for (const row of rows) {
    console.log(formatRow(row, widths));
  }

  const failed = results.filter((r) => r.status === 404 || r.status === 403);
  const zeroOpen = results.filter((r) => r.status === 200 && r.totalOpen === 0);
  const okCount = results.filter((r) => r.status === 200).length;

  console.log(
    `\nSummary: ${okCount}/${results.length} returned HTTP 200 | ${failed.length} returned 403/404 | ${zeroOpen.length} returned 0 open jobs`,
  );

  if (strict && failed.length > 0) {
    console.error("Strict verification failed: one or more boards returned 403/404.");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Board verification script failed:", error);
  process.exitCode = 1;
});
