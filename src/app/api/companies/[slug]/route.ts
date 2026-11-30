import { connection, NextResponse } from "next/server";
import { queryCompanyDetailBySlug } from "@/lib/companies-query";
import { NotFoundError, withErrorHandler } from "@/lib/errors";

export const GET = withErrorHandler<{ slug: string }>(async (request, context) => {
  await connection();

  const { slug } = await context.params;
  const url = new URL(request.url);
  const rawParams = Object.fromEntries(url.searchParams.entries());

  const detail = await queryCompanyDetailBySlug(slug, rawParams);
  if (!detail) {
    throw new NotFoundError(`Company '${slug}' was not found`);
  }

  return NextResponse.json(detail, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
});
