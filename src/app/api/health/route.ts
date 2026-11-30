import { connection, NextResponse } from "next/server";
import { ServiceUnavailableError, withErrorHandler } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getPrisma } from "@/lib/prisma";

export const GET = withErrorHandler(async (request) => {
  await connection();

  const requestId = request.headers.get("x-request-id") ?? undefined;
  const startedAt = performance.now();

  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    throw new ServiceUnavailableError(
      "Database connectivity check failed",
      { database: "down" },
      error,
    );
  }

  const latencyMs = Math.round(performance.now() - startedAt);
  logger.debug("Health check passed", { requestId, latencyMs });

  return NextResponse.json(
    {
      status: "ok",
      service: "jobpulse",
      timestamp: new Date().toISOString(),
      latencyMs,
      checks: {
        database: "up",
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
});
