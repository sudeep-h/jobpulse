import { loadEnvConfig } from "@next/env";
import { runAllIngestion } from "@/ingestion/runner";
import { getPrisma } from "@/lib/prisma";

loadEnvConfig(process.cwd());

async function main() {
  const prisma = getPrisma();
  try {
    const summary = await runAllIngestion({
      prisma,
      triggerSource: process.env.GITHUB_ACTIONS ? "github_actions" : "cli",
    });
    console.log(JSON.stringify(summary, null, 2));

    if (summary.sourcesProcessed > 0 && summary.sourcesSucceeded === 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Ingestion CLI failed:", error);
  process.exitCode = 1;
});
