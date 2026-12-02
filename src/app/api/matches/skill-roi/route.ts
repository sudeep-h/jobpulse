import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { withErrorHandler } from "@/lib/errors";
import { computeSkillRoiReport } from "@/lib/matching/skill-roi";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler(async (request) => {
  await connection();

  const session = await requireSession();
  const rawResumeId = request.nextUrl.searchParams.get("resumeVersionId")?.trim();
  const resumeVersionId = rawResumeId ? rawResumeId : undefined;

  const report = await computeSkillRoiReport(session.user.id, resumeVersionId);

  return NextResponse.json(report, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
