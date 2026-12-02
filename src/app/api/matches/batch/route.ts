import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import { batchMatchSchema, computeBatchJobMatches } from "@/lib/matching/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const POST = withErrorHandler(async (request) => {
  await connection();

  const session = await requireSession();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }

  const parsed = batchMatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BadRequestError(
      "Invalid batch match payload",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const result = await computeBatchJobMatches({
    sessionUserId: session.user.id,
    jobIds: parsed.data.jobIds,
    resumeVersionId: parsed.data.resumeVersionId,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
