import { connection, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth-guard";
import { BadRequestError, withErrorHandler } from "@/lib/errors";
import {
  getOrCreateUserProfile,
  profileUpdateSchema,
  updateUserProfile,
} from "@/lib/profile";

export const GET = withErrorHandler(async () => {
  await connection();

  const session = await requireSession();
  const data = await getOrCreateUserProfile(session.user.id);

  return NextResponse.json(data, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
});

export const PATCH = withErrorHandler(async (request) => {
  await connection();

  const session = await requireSession();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw new BadRequestError("Request body must be valid JSON");
  }

  const parsed = profileUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new BadRequestError(
      "Invalid profile update payload",
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }

  const data = await updateUserProfile(session.user.id, parsed.data);

  return NextResponse.json(data, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
});
