import { PrismaClient } from "@prisma/client";
import { VERIFIED_COMPANY_SOURCES } from "../src/ingestion/registry";

const prisma = new PrismaClient();

async function seedVerifiedSources() {
  let companiesUpserted = 0;
  let sourcesUpserted = 0;

  for (const entry of VERIFIED_COMPANY_SOURCES) {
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
