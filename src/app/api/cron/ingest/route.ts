import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { connection, NextResponse } from "next/server";
import { runAllIngestion } from "@/ingestion/runner";
import { getCronEnv } from "@/lib/env";
import { UnauthorizedError, withErrorHandler } from "@/lib/errors";
import { MARKET_INTELLIGENCE_CACHE_TAG } from "@/lib/intelligence/service";
import { logger } from "@/lib/logger";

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

  logger.info("Starting scheduled cron ingestion run");
  const summary = await runAllIngestion({ triggerSource: "cron_api" });
  revalidateTag(MARKET_INTELLIGENCE_CACHE_TAG, "max");

  return NextResponse.json(summary, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
