import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import { enrichRoadmapWithAi } from "@/lib/roadmaps/ai-enricher";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const POST = withErrorHandler<{ id: string }>(async (_request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Roadmap ID is required");
  }

  const roadmap = await enrichRoadmapWithAi(session.user.id, id);

  return NextResponse.json(
    { roadmap },
    {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});
