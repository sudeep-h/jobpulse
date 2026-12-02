import { connection, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors";
import { getMarketIntelligence } from "@/lib/intelligence/service";

const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
};

export const GET = withErrorHandler(async () => {
  await connection();

  const intelligence = await getMarketIntelligence();

  return NextResponse.json(intelligence, {
    status: 200,
    headers: PUBLIC_CACHE_HEADERS,
  });
});
