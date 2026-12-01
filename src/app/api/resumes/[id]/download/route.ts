import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import { getUserResumeDownloadUrl } from "@/lib/resumes";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler<{ id: string }>(async (_request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Resume ID is required");
  }

  const payload = await getUserResumeDownloadUrl(session.user.id, id);

  return NextResponse.json(payload, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
