import { connection, NextResponse } from "next/server";
import { withErrorHandler } from "@/lib/errors";
import { jobsFilterSchema, queryActiveJobs } from "@/lib/jobs-query";

export const GET = withErrorHandler(async (request) => {
  await connection();

  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());
  const filters = jobsFilterSchema.parse(rawParams);
  const data = await queryActiveJobs(filters);

  return NextResponse.json(data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
