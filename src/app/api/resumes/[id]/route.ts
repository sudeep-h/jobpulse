import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  deleteUserResume,
  resumePatchSchema,
  updateUserResume,
} from "@/lib/resumes";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const PATCH = withErrorHandler<{ id: string }>(async (request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Resume ID is required");
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }

  const parsed = resumePatchSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BadRequestError(
      "Invalid resume update payload",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const resume = await updateUserResume(session.user.id, id, parsed.data);

  return NextResponse.json(
    { resume },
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
    throw new BadRequestError("Resume ID is required");
  }

  const result = await deleteUserResume(session.user.id, id);

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
