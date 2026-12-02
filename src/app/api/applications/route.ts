import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  applicationStageSchema,
  createApplicationBodySchema,
  createOrGetApplication,
  listUserApplications,
} from "@/lib/applications/service";
import type { ApplicationStage } from "@/lib/applications/types";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler(async (request) => {
  await connection();

  const session = await requireSession();
  const rawStage = request.nextUrl.searchParams.get("stage")?.trim();
  const rawSearch = request.nextUrl.searchParams.get("search")?.trim();

  let stage: ApplicationStage | undefined;
  if (rawStage) {
    const parsedStage = applicationStageSchema.safeParse(rawStage.toUpperCase());
    if (!parsedStage.success) {
      throw new BadRequestError("Invalid application stage filter", [
        { path: "stage", message: "Unsupported pipeline stage" },
      ]);
    }
    stage = parsedStage.data;
  }

  const workspace = await listUserApplications(session.user.id, {
    stage,
    search: rawSearch || undefined,
  });

  return NextResponse.json(workspace, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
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

  const parsed = createApplicationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BadRequestError(
      "Invalid application payload",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const result = await createOrGetApplication(session.user.id, parsed.data);

  return NextResponse.json(result, {
    status: result.created ? 201 : 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
