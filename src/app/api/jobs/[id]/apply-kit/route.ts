import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  applyKitRequestSchema,
  generateOrGetApplyKit,
  getCachedApplyKit,
} from "@/lib/matching/apply-kit";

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

  const result = await getCachedApplyKit(session.user.id, {
    jobId: id,
    resumeVersionId,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});

export const POST = withErrorHandler<{ id: string }>(async (request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Job ID is required");
  }

  let resumeVersionId: string | undefined;
  let noticePeriod: string | undefined;
  let regenerate: boolean | undefined;

  const contentLength = request.headers.get("content-length");
  if (contentLength !== "0") {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      let rawBody: unknown;
      try {
        rawBody = JSON.parse(rawText);
      } catch {
        throw new BadRequestError("Request body must be valid JSON");
      }
      const parsed = applyKitRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        throw new BadRequestError(
          "Invalid apply-kit request payload",
          parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        );
      }
      resumeVersionId = parsed.data.resumeVersionId;
      noticePeriod = parsed.data.noticePeriod;
      regenerate = parsed.data.regenerate;
    }
  }

  const result = await generateOrGetApplyKit(session.user.id, {
    jobId: id,
    resumeVersionId,
    noticePeriod,
    regenerate,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
