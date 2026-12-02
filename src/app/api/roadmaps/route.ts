import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  createOrGetJobRoadmap,
  createOrGetSkillRoadmap,
  createRoadmapBodySchema,
  listUserRoadmaps,
} from "@/lib/roadmaps/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler(async () => {
  await connection();

  const session = await requireSession();
  const roadmaps = await listUserRoadmaps(session.user.id);

  return NextResponse.json(
    { roadmaps },
    {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});

export const POST = withErrorHandler(async (request) => {
  await connection();

  const session = await requireSession();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }

  const parsed = createRoadmapBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BadRequestError(
      "Invalid roadmap creation payload",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const roadmap =
    parsed.data.mode === "job"
      ? await createOrGetJobRoadmap(session.user.id, {
          jobId: parsed.data.jobId,
          resumeVersionId: parsed.data.resumeVersionId,
          regenerate: parsed.data.regenerate,
        })
      : await createOrGetSkillRoadmap(session.user.id, {
          targetSkill: parsed.data.targetSkill,
          resumeVersionId: parsed.data.resumeVersionId,
          regenerate: parsed.data.regenerate,
        });

  return NextResponse.json(
    { roadmap },
    {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});
