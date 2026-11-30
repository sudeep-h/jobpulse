import { connection, NextResponse } from "next/server";
import { NotFoundError, withErrorHandler } from "@/lib/errors";
import { getJobDetailById } from "@/lib/jobs-query";

export const GET = withErrorHandler<{ id: string }>(async (_request, context) => {
  await connection();
  const { id } = await context.params;
  const job = await getJobDetailById(id);

  if (!job) {
    throw new NotFoundError(`Job '${id}' was not found`);
  }

  return NextResponse.json(job, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
