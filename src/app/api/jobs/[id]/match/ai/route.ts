import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  aiMatchBodySchema,
  runOrGetCachedAiMatchAnalysis,
} from "@/lib/matching/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const POST = withErrorHandler<{ id: string }>(async (request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Job ID is required");
  }

  let resumeVersionId: string | undefined;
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
      const parsed = aiMatchBodySchema.safeParse(rawBody);
      if (!parsed.success) {
        throw new BadRequestError(
          "Invalid AI match request payload",
          parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        );
      }
      resumeVersionId = parsed.data.resumeVersionId;
    }
  }

  const result = await runOrGetCachedAiMatchAnalysis({
    sessionUserId: session.user.id,
    jobId: id,
    resumeVersionId,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
