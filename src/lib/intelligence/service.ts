import type { PrismaClient } from "@prisma/client";
import { unstable_cache } from "next/cache";
import {
  buildAndPersistMarketSnapshot,
  LATEST_SNAPSHOT_KEY,
} from "@/lib/intelligence/snapshot-builder";
import type { MarketIntelligenceDto } from "@/lib/intelligence/types";
import { getPrisma } from "@/lib/prisma";

export const MARKET_INTELLIGENCE_CACHE_TAG = "market-intelligence";

async function loadOrBuildSnapshot(prisma?: PrismaClient): Promise<MarketIntelligenceDto> {
  const client = prisma ?? getPrisma();
  const existing = await client.marketSnapshot.findUnique({
    where: { snapshotKey: LATEST_SNAPSHOT_KEY },
    select: { payloadJson: true },
  });

  if (
    existing &&
    existing.payloadJson &&
    typeof existing.payloadJson === "object" &&
    !Array.isArray(existing.payloadJson) &&
    "kpis" in existing.payloadJson
  ) {
    return existing.payloadJson as unknown as MarketIntelligenceDto;
  }

  return buildAndPersistMarketSnapshot(null, client);
}

const getCachedMarketIntelligence = unstable_cache(
  async () => loadOrBuildSnapshot(),
  ["market-intelligence-latest"],
  {
    tags: [MARKET_INTELLIGENCE_CACHE_TAG],
    revalidate: 300,
  },
);

/**
 * Read the cached `MarketSnapshot` (`snapshotKey: 'latest'`), building one on demand
 * if the database has no snapshot row yet.
 */
export async function getMarketIntelligence(
  prismaOverride?: PrismaClient,
): Promise<MarketIntelligenceDto> {
  if (prismaOverride) {
    return loadOrBuildSnapshot(prismaOverride);
  }
  return getCachedMarketIntelligence();
}
