import { connection, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors";
import { queryDashboardStats } from "@/lib/jobs-query";

export const GET = withErrorHandler(async () => {
  await connection();
  const stats = await queryDashboardStats();

  return NextResponse.json(stats, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
