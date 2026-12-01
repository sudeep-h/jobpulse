import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import { getOrComputeJobMatch } from "@/lib/matching/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler<{ id: string }>(async (request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Job ID is required");
  }

  const rawResumeId = request.nextUrl.searchParams.get("resumeVersionId")?.trim();
  const resumeVersionId = rawResumeId ? rawResumeId : undefined;

  const result = await getOrComputeJobMatch({
    sessionUserId: session.user.id,
    jobId: id,
    resumeVersionId,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
