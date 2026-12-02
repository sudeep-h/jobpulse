import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import { deleteRoadmap, getRoadmapById } from "@/lib/roadmaps/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler<{ id: string }>(async (_request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Roadmap ID is required");
  }

  const roadmap = await getRoadmapById(session.user.id, id);

  return NextResponse.json(
    { roadmap },
    {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});

export const DELETE = withErrorHandler<{ id: string }>(async (_request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Roadmap ID is required");
  }

  const result = await deleteRoadmap(session.user.id, id);

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
