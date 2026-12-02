import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  deleteApplication,
  getApplicationById,
  updateApplication,
  updateApplicationBodySchema,
} from "@/lib/applications/service";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export const GET = withErrorHandler<{ id: string }>(async (_request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Application ID is required");
  }

  const application = await getApplicationById(session.user.id, id);

  return NextResponse.json(
    { application },
    {
      status: 200,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
});

export const PATCH = withErrorHandler<{ id: string }>(async (request, context) => {
  await connection();

  const session = await requireSession();
  const { id } = await context.params;
  if (!id?.trim()) {
    throw new BadRequestError("Application ID is required");
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }

  const parsed = updateApplicationBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BadRequestError(
      "Invalid application update payload",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const application = await updateApplication(session.user.id, id, parsed.data);

  return NextResponse.json(
    { application },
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
    throw new BadRequestError("Application ID is required");
  }

  const result = await deleteApplication(session.user.id, id);

  return NextResponse.json(result, {
    status: 200,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
});
