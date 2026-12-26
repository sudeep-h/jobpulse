import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { VERIFIED_COMPANY_SOURCES, type VerifiedCompanySource } from "../src/ingestion/registry";

const prisma = new PrismaClient();
const DISCOVERED_CATALOG_PATH = path.join(
  process.cwd(),
  "src",
  "ingestion",
  "discovered-catalog.json",
);

function loadMergedSources(): VerifiedCompanySource[] {
  const merged: VerifiedCompanySource[] = [];
  const seenSlugs = new Set<string>();
  const seenSources = new Set<string>();

  const addEntry = (entry: VerifiedCompanySource) => {
    const sourceKey = `${entry.provider}::${entry.boardIdentifier.toLowerCase()}`;
    if (seenSlugs.has(entry.slug) || seenSources.has(sourceKey)) {
      return;
    }
    seenSlugs.add(entry.slug);
    seenSources.add(sourceKey);
    merged.push(entry);
  };

  for (const entry of VERIFIED_COMPANY_SOURCES) {
    addEntry(entry);
  }

  if (existsSync(DISCOVERED_CATALOG_PATH)) {
    try {
      const discovered = JSON.parse(
        readFileSync(DISCOVERED_CATALOG_PATH, "utf8"),
      ) as VerifiedCompanySource[];
      if (Array.isArray(discovered)) {
        for (const entry of discovered) {
          if (entry && entry.slug && entry.provider && entry.boardIdentifier && entry.feedUrl) {
            addEntry(entry);
          }
        }
      }
    } catch (error) {
      console.warn("Warning: failed to load discovered-catalog.json; continuing with verified list:", error);
    }
  }

  return merged;
}

async function seedVerifiedSources() {
  const sourcesToSeed = loadMergedSources();
  let companiesUpserted = 0;
  let sourcesUpserted = 0;

  for (const entry of sourcesToSeed) {
    const company = await prisma.company.upsert({
      where: { slug: entry.slug },
      update: {
        name: entry.companyName,
        websiteUrl: entry.websiteUrl,
        careersUrl: entry.careersUrl,
        headquartersCity: entry.headquartersCity,
        indiaHubs: entry.indiaHubs,
        industry: entry.industry,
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
    companiesUpserted += 1;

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
        verificationStatus: entry.verificationStatus,
        pollingIntervalMinutes: entry.pollingIntervalMinutes,
        complianceStatus: entry.complianceStatus,
      },
      create: {
        companyId: company.id,
        provider: entry.provider,
        boardIdentifier: entry.boardIdentifier,
        feedUrl: entry.feedUrl,
        isActive: true,
        verificationStatus: entry.verificationStatus,
        pollingIntervalMinutes: entry.pollingIntervalMinutes,
        complianceStatus: entry.complianceStatus,
      },
    });
    sourcesUpserted += 1;
  }

  console.log(
    JSON.stringify({
      event: "seed_sources_complete",
      companiesUpserted,
      sourcesUpserted,
    }),
  );
}

seedVerifiedSources()
  .catch((error) => {
    console.error("Failed to seed verified ATS sources:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
