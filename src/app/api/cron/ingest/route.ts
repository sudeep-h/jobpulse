import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { connection, NextResponse } from "next/server";
import { runAllIngestion } from "@/ingestion/runner";
import { ATS_PROVIDERS, type SupportedAtsProvider } from "@/ingestion/types";
import { COMPANIES_CACHE_TAG } from "@/lib/companies-query";
import { getCronEnv } from "@/lib/env";
import { BadRequestError, UnauthorizedError, withErrorHandler } from "@/lib/errors";
import { MARKET_INTELLIGENCE_CACHE_TAG } from "@/lib/intelligence/service";
import { logger } from "@/lib/logger";

const SUPPORTED_PROVIDER_SET = new Set<string>(ATS_PROVIDERS);

function verifyBearerToken(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = authHeader.slice("Bearer ".length).trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expectedSecret, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export const POST = withErrorHandler(async (request) => {
  await connection();

  const { CRON_SECRET } = getCronEnv();
  const authHeader = request.headers.get("authorization");

  if (!verifyBearerToken(authHeader, CRON_SECRET)) {
    throw new UnauthorizedError("Invalid or missing cron authorization token");
  }

  const { searchParams } = new URL(request.url);
  const rawProvider = searchParams.get("provider")?.trim().toUpperCase();
  const companySlug = searchParams.get("companySlug")?.trim() || undefined;

  let provider: SupportedAtsProvider | undefined;
  if (rawProvider) {
    if (!SUPPORTED_PROVIDER_SET.has(rawProvider)) {
      throw new BadRequestError(
        `Unsupported provider "${rawProvider}". Expected one of: ${ATS_PROVIDERS.join(", ")}`,
      );
    }
    provider = rawProvider as SupportedAtsProvider;
  }

  logger.info("Starting scheduled cron ingestion run", {
    provider: provider ?? "ALL",
    companySlug: companySlug ?? null,
  });

  const summary = await runAllIngestion({
    triggerSource: "cron_api",
    sourceFilter:
      provider || companySlug
        ? {
            ...(provider ? { provider } : {}),
            ...(companySlug ? { companySlug } : {}),
          }
        : undefined,
  });
  revalidateTag(MARKET_INTELLIGENCE_CACHE_TAG, "max");
  revalidateTag(COMPANIES_CACHE_TAG, "max");

  return NextResponse.json(summary, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
