import { connection, NextResponse } from "next/server";
import { companiesQuerySchema, queryCompaniesDirectory } from "@/lib/companies-query";
import { withErrorHandler } from "@/lib/errors";

export const GET = withErrorHandler(async (request) => {
  await connection();

  const url = new URL(request.url);
  const { q } = companiesQuerySchema.parse({
    q: url.searchParams.get("q") ?? undefined,
  });

  const companies = await queryCompaniesDirectory(q);

  return NextResponse.json(
    {
      companies,
      totalCount: companies.length,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
});
