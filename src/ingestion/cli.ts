import { loadEnvConfig } from "@next/env";
import { runStorageMaintenance } from "@/ingestion/maintenance";
import { recordAggregateSnapshot, runAllIngestion } from "@/ingestion/runner";
import { ATS_PROVIDERS, type SupportedAtsProvider } from "@/ingestion/types";
import { buildAndPersistMarketSnapshot } from "@/lib/intelligence/snapshot-builder";
import { getPrisma } from "@/lib/prisma";

loadEnvConfig(process.cwd());

export interface IngestionCliOptions {
  provider?: SupportedAtsProvider;
  shard?: { index: number; total: number };
  skipSnapshot: boolean;
  snapshotOnly: boolean;
  maintenanceOnly: boolean;
}

const VALID_PROVIDER_SET = new Set<string>(ATS_PROVIDERS);

export function parseIngestionCliArgs(argv: readonly string[]): IngestionCliOptions {
  let provider: SupportedAtsProvider | undefined;
  let shard: { index: number; total: number } | undefined;
  let skipSnapshot = false;
  let snapshotOnly = false;
  let maintenanceOnly = false;

  for (const arg of argv) {
    if (arg === "--skip-snapshot") {
      skipSnapshot = true;
    } else if (arg === "--snapshot-only") {
      snapshotOnly = true;
    } else if (arg === "--maintenance") {
      maintenanceOnly = true;
    } else if (arg.startsWith("--provider=")) {
      const value = arg.slice("--provider=".length).trim().toUpperCase();
      if (!VALID_PROVIDER_SET.has(value)) {
        throw new Error(
          `Invalid --provider "${value}". Expected one of: ${ATS_PROVIDERS.join(", ")}`,
        );
      }
      provider = value as SupportedAtsProvider;
    } else if (arg.startsWith("--shard=")) {
      const raw = arg.slice("--shard=".length).trim();
      const match = raw.match(/^(\d+)\/(\d+)$/);
      if (!match) {
        throw new Error(`Invalid --shard "${raw}". Expected format "<index>/<total>" (e.g. 0/3).`);
      }
      const index = Number.parseInt(match[1], 10);
      const total = Number.parseInt(match[2], 10);
      if (total < 1 || index < 0 || index >= total) {
        throw new Error(`Invalid --shard "${raw}". Require 0 <= index < total and total >= 1.`);
      }
      shard = { index, total };
    }
  }

  return { provider, shard, skipSnapshot, snapshotOnly, maintenanceOnly };
}

async function main() {
  const opts = parseIngestionCliArgs(process.argv.slice(2));
  const prisma = getPrisma();
  try {
    if (opts.maintenanceOnly) {
      const maintenance = await runStorageMaintenance(prisma);
      console.log(JSON.stringify({ event: "maintenance_completed", ...maintenance }, null, 2));
      return;
    }

    if (opts.snapshotOnly) {
      await recordAggregateSnapshot(prisma, 0);
      await buildAndPersistMarketSnapshot(null, prisma);
      const maintenance = await runStorageMaintenance(prisma);
      console.log(
        JSON.stringify({ event: "snapshot_refreshed", status: "ok", maintenance }, null, 2),
      );
      return;
    }

    const summary = await runAllIngestion({
      prisma,
      triggerSource: process.env.GITHUB_ACTIONS ? "github_actions" : "cli",
      sourceFilter: opts.provider ? { provider: opts.provider } : undefined,
      shard: opts.shard,
      skipSnapshot: opts.skipSnapshot,
    });
    console.log(JSON.stringify(summary, null, 2));

    if (summary.sourcesProcessed > 0 && summary.sourcesSucceeded === 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  process.argv[1].replace(/\\/g, "/").endsWith("/src/ingestion/cli.ts");

if (isDirectExecution) {
  main().catch((error) => {
    console.error("Ingestion CLI failed:", error);
    process.exitCode = 1;
  });
}
