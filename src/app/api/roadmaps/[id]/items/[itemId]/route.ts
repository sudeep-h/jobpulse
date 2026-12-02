import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  updateRoadmapItemStatus,
  updateRoadmapItemStatusSchema,
} from "@/lib/roadmaps/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const PATCH = withErrorHandler<{ id: string; itemId: string }>(
  async (request, context) => {
    await connection();

    const session = await requireSession();
    const { id, itemId } = await context.params;
    if (!id?.trim() || !itemId?.trim()) {
      throw new BadRequestError("Roadmap ID and item ID are required");
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new BadRequestError("Request body must be valid JSON");
    }

    const parsed = updateRoadmapItemStatusSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestError(
        "Invalid roadmap item status payload",
        parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      );
    }

    const result = await updateRoadmapItemStatus(
      session.user.id,
      id,
      itemId,
      parsed.data.status,
    );

    return NextResponse.json(result, {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
  },
);
